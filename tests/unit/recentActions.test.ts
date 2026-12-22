import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { actionsToSequencer, clearRecentActions, deleteRecentAction, recentActions,
  recentActionsWindow, recordRecentAction, shiftRecentAction, type RecentAction } from "../../src/audio/recentActions";
import { convertDelayMode, degradeToCrush, degradeToNoise, delayToMultitap, driveToClip, driveToFold,
  migrateConsolidatedNames, multitapToDelay, slicerToShuffle, slicerToStutter } from "../../src/audio/effectConsolidation";
import { defaultDelay } from "../../src/audio/routing";
import { defaultBitcrush, defaultMultitap, defaultNoisify } from "../../src/audio/bespokeEffects";
import { defaultDistortion } from "../../src/audio/dynamics";
import { defaultShuffler } from "../../src/audio/shuffler";
import { defaultGranularDelay, defaultRepeater, defaultSpectral, defaultWavefolder } from "../../src/audio/experimentalEffects";
import { isSequencerSettings, normalizeSequencerSettings } from "../../src/audio/sequencer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

const event = (partial: Partial<RecentAction>): RecentAction => ({ id: "x", kind: partial.pad !== undefined ? "pad" : "note",
  cardId: "inst", note: 60, label: "inst", beat: 0, at: 0, ...partial });

test("capture quantizes the last bars to 16ths, one row per card+note/pad", () => {
  // Now mid-bar at beat 10.2: 2-bar window is beats 4..12.
  const captured = actionsToSequencer([
    event({ beat: 3.9 }), // before window
    event({ beat: 4.02 }), // step 0
    event({ beat: 4.24 }), // step 1 (rounded)
    event({ beat: 5, note: 64 }), // step 4, second row
    event({ beat: 8, cardId: "rack", note: undefined, pad: 2 }), // step 16
    event({ beat: 11.9, cardId: "rack", note: undefined, pad: 2 }), // rounds to next downbeat: step 0
    event({ beat: 12 }), // after window
  ], 10.2, 2);
  expect(captured.eventCount).toBe(5);
  expect(captured.settings.length).toBe(32);
  expect(captured.settings.rows).toHaveLength(3);
  expect(captured.settings.rows[0]).toMatchObject({ cardId: "inst", note: 60 });
  expect(captured.settings.rows[0].steps.flatMap((on, step) => on ? [step] : [])).toEqual([0, 1]);
  expect(captured.settings.rows[1].steps[4]).toBe(true);
  expect(captured.settings.rows[2]).toMatchObject({ cardId: "rack", pad: 2 });
  expect(captured.settings.rows[2].steps.flatMap((on, step) => on ? [step] : [])).toEqual([0, 16]);
  expect(isSequencerSettings(captured.settings)).toBe(true);
  // 1-bar window keeps only the current bar.
  expect(actionsToSequencer([event({ beat: 4 }), event({ beat: 8 })], 10.2, 1).eventCount).toBe(1);
  // Row cap: 20 distinct notes -> 16 rows, rowCount reports all.
  const many = actionsToSequencer(
    Array.from({ length: 20 }, (_, note) => event({ beat: 8, note: 40 + note })), 10.2, 1);
  expect(many.rowCount).toBe(20);
  expect(many.settings.rows).toHaveLength(16);
});

test("one store: notes, knobs, mutes, scenes; knob drags coalesce; clear clears all", () => {
  clearRecentActions();
  recordRecentAction({ kind: "note", cardId: "inst", note: 60, beat: 4, label: "inst · C4" });
  recordRecentAction({ kind: "pad", cardId: "rack", pad: 1, beat: 5, label: "rack · Pad 2" });
  recordRecentAction({ kind: "note", cardId: "", note: 60, beat: 5, label: "bad" });
  recordRecentAction({ kind: "note", cardId: "inst", beat: 5, label: "bad" });
  recordRecentAction({ kind: "knob", cardId: "inst", beat: 5.1, parameter: "level", position: 40, label: "inst · Level 40%" });
  recordRecentAction({ kind: "knob", cardId: "inst", beat: 5.2, parameter: "level", position: 55, label: "inst · Level 55%" });
  recordRecentAction({ kind: "mute", cardId: "inst", beat: 6, muted: true, label: "inst · Mute" });
  recordRecentAction({ kind: "scene", beat: 7, sceneName: "Groove", label: "Scene · Groove" });
  const all = recentActions();
  expect(all.map((entry) => entry.kind)).toEqual(["note", "pad", "knob", "mute", "scene"]);
  expect(all[2].position).toBe(55);
  // Sequencer capture filters note/pad kinds from the same list, and
  // shifting/deleting a note moves both views (the old split-store bug).
  expect(actionsToSequencer(all, 7, 2).eventCount).toBe(2);
  shiftRecentAction(all[0].id, 4);
  expect(recentActionsWindow(recentActions(), 7, 2).find((entry) => entry.id === all[0].id)?.beat).toBe(5);
  deleteRecentAction(all[0].id);
  expect(actionsToSequencer(recentActions(), 7, 2).eventCount).toBe(1);
  clearRecentActions();
  expect(recentActions()).toEqual([]);
});

test("consolidated cards convert modes preserving shared fields; names migrate", () => {
  const stutter = slicerToStutter({ ...defaultShuffler, chance: 42, reverse: 9, mix: 70, bypass: true });
  expect(stutter).toMatchObject({ type: "repeater", chance: 42, reverse: 9, mix: 70, bypass: true });
  expect(slicerToShuffle({ ...defaultRepeater, chance: 33 })).toMatchObject({ type: "shuffler", chance: 33 });
  const taps = delayToMultitap({ ...defaultDelay, beats: 0.75, feedback: 50, mix: 40 }, 4);
  expect(taps).toMatchObject({ type: "multitap", taps: 4, spacing: 0.75, feedback: 50, mix: 40 });
  expect(multitapToDelay({ ...defaultMultitap, spacing: 0.8, feedback: 44 })).toMatchObject({ type: "delay", beats: 0.75, feedback: 44 });
  expect(driveToFold({ ...defaultDistortion, drive: 18, tone: 5000 })).toMatchObject({ type: "wavefolder", drive: 50, tone: 5000 });
  expect(driveToClip({ ...defaultWavefolder, drive: 50 })).toMatchObject({ type: "distortion", drive: 18 });
  // Delay family modes + Degrade modes preserve shared fields/time.
  expect(convertDelayMode({ ...defaultDelay, beats: 0.75, feedback: 50, mix: 40 }, "spectral"))
    .toMatchObject({ type: "spectral", time: 375, feedback: 50, mix: 40 });
  expect(convertDelayMode({ ...defaultSpectral, time: 375, feedback: 44 }, "granular"))
    .toMatchObject({ type: "granularDelay", time: 375, feedback: 44 });
  expect(convertDelayMode({ ...defaultGranularDelay, time: 375 }, "echo"))
    .toMatchObject({ type: "delay", beats: 0.75 });
  expect(convertDelayMode(defaultDelay, "echo")).toBe(defaultDelay);
  expect(degradeToNoise({ ...defaultBitcrush, rate: 4000, mix: 70 }))
    .toMatchObject({ type: "noisify", color: 4000, mix: 70 });
  expect(degradeToCrush({ ...defaultNoisify, color: 4000, mix: 70 }))
    .toMatchObject({ type: "bitcrush", rate: 4000, mix: 70 });
  const routing = migrateConsolidatedNames({
    filters: [], routes: [],
    shufflers: [{ id: "a", name: "Shuffler 1", position: { x: 0, y: 0 }, settings: defaultShuffler }],
    repeaters: [{ id: "b", name: "Repeater 1", position: { x: 0, y: 0 }, settings: defaultRepeater }],
    multitaps: [{ id: "c", name: "Multitap 1", position: { x: 0, y: 0 }, settings: defaultMultitap }],
    spectrals: [{ id: "f", name: "Spectral delay 1", position: { x: 0, y: 0 }, settings: defaultSpectral }],
    granularDelays: [{ id: "g", name: "Granular delay 1", position: { x: 0, y: 0 }, settings: defaultGranularDelay }],
    bitcrushes: [{ id: "h", name: "Bitcrush 1", position: { x: 0, y: 0 }, settings: defaultBitcrush }],
    noisifies: [{ id: "i", name: "Noisify 1", position: { x: 0, y: 0 }, settings: defaultNoisify }],
    noteFxs: [{ id: "d", name: "Arpeggiator 1", position: { x: 0, y: 0 },
      settings: { type: "noteFx", mode: "arp", beats: 0.25, pattern: "up", chord: "minor", scale: "minor", root: 9, octaves: 2, gate: 80, bypass: false } }],
    dynamics: [{ id: "e", name: "my crunch", position: { x: 0, y: 0 }, settings: defaultDistortion }],
  });
  expect(routing?.shufflers?.[0].name).toBe("Slicer 1");
  expect(routing?.repeaters?.[0].name).toBe("Slicer 2"); // renumbered, no collision
  expect(routing?.multitaps?.[0].name).toBe("Delay 1");
  expect(routing?.spectrals?.[0].name).toBe("Delay 2");
  expect(routing?.granularDelays?.[0].name).toBe("Delay 3");
  expect(routing?.bitcrushes?.[0].name).toBe("Degrade 1");
  expect(routing?.noisifies?.[0].name).toBe("Degrade 2");
  expect(routing?.noteFxs?.[0].name).toBe("Note Player 1");
  expect(routing?.dynamics?.[0].name).toBe("my crunch");
});

test("note/pad rows normalize, validate, and persist at format 78", async () => {
  expect(normalizeSequencerSettings({ length: 16, rows: [
    { cardId: "a", steps: [], note: 60 },
    { cardId: "b", steps: [], pad: 3 },
    { cardId: "c", steps: [], note: 999 },
    { cardId: "d", steps: [], note: 60, pad: 1 },
  ] }).rows.map((row) => [row.note, row.pad]))
    .toEqual([[60, undefined], [undefined, 3], [undefined, undefined], [undefined, 1]]);
  expect(isSequencerSettings({ length: 16, rows: [{ cardId: "a", steps: Array(16).fill(false), note: 60, pad: 1 }] })).toBe(false);

  const wav = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
  const source: AudioSourceRecord = { id: "src", name: "tone.wav", mimeType: "audio/wav",
    size: wav.byteLength, blob: new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" }),
    duration: 1, waveform: [0.5] };
  const base: StoredSoundThing = { id: "card", sourceId: "src", sourceName: "tone.wav", duration: 1,
    waveform: [0.5], position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: false,
    sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1 };
  const sequencer: StoredSoundThing = { ...base, id: "seq-1", sourceId: "", sourceName: "Captured pattern",
    mode: "sequencer", sequencer: { length: 16, rows: [
      { cardId: "card", note: 64, steps: Array.from({ length: 16 }, (_, step) => step === 4) },
    ] } };
  const file = await createProjectFile([base, sequencer], [source], 120);
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(78);
  const imported = await readProjectFile(new File([file], "project.soundthing"));
  expect(imported.soundThings.find((thing) => thing.id === "seq-1")?.sequencer?.rows[0])
    .toMatchObject({ cardId: "card", note: 64 });
  manifest.version = 77;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/format 78/);
});
