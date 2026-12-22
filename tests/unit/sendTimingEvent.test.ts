import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { actionsToSequencer, clearRecentActions, finishRecentAction, recentActions,
  recordRecentAction, type RecentAction } from "../../src/audio/recentActions";
import { isSequencerSettings, normalizeSequencerSettings, timingStepDelayMs } from "../../src/audio/sequencer";
import { defaultDelay, eventLinkIsV2, eventTriggerLabel, normalizeEventLink,
  type RoutingGraph } from "../../src/audio/routing";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

const event = (partial: Partial<RecentAction>): RecentAction => ({ id: "x", kind: "note",
  cardId: "inst", note: 60, label: "inst", beat: 0, at: 0, ...partial });

test("capture keeps raw offset, velocity and held length beside the grid", () => {
  const captured = actionsToSequencer([
    event({ beat: 4.1, velocity: 0.5, durationBeats: 0.75 }), // step 0, played late
    event({ beat: 4.9, velocity: 1 }), // step 4, early, full velocity
  ], 7, 1);
  const row = captured.settings.rows[0];
  expect(row.steps.flatMap((on, step) => on ? [step] : [])).toEqual([0, 4]);
  expect(row.offsets?.[0]).toBeCloseTo(0.4);
  expect(row.offsets?.[4]).toBeCloseTo(-0.4);
  expect(row.velocities?.[0]).toBe(0.5);
  expect(row.velocities?.[4] ?? null).toBeNull();
  expect(row.durations?.[0]).toBe(0.75);
  expect(isSequencerSettings(captured.settings)).toBe(true);
  expect(normalizeSequencerSettings(captured.settings)).toEqual(captured.settings);
});

test("note-off stamps duration onto the open action", () => {
  clearRecentActions();
  recordRecentAction({ kind: "note", cardId: "inst", note: 60, beat: 4, velocity: 0.7, label: "inst · C4" });
  finishRecentAction("inst", { note: 60 }, 4.5);
  expect(recentActions()[0]).toMatchObject({ velocity: 0.7, durationBeats: 0.5 });
  clearRecentActions();
});

test("timing: tightness scales offsets to grid, swing delays odd 16ths", () => {
  // 120 BPM: a 16th is 125ms.
  expect(timingStepDelayMs(undefined, 0, 0.4, 120)).toBeCloseTo(50);
  expect(timingStepDelayMs({ tightness: 100, swing: 0 }, 0, 0.4, 120)).toBe(0);
  expect(timingStepDelayMs({ tightness: 50, swing: 0 }, 0, 0.4, 120)).toBeCloseTo(25);
  expect(timingStepDelayMs({ tightness: 0, swing: 50 }, 1, 0, 120)).toBeCloseTo(62.5);
  expect(timingStepDelayMs({ tightness: 0, swing: 50 }, 2, 0, 120)).toBe(0);
  expect(timingStepDelayMs({ tightness: 100, swing: 50 }, 3, -0.4, 120)).toBeCloseTo(62.5);
});

test("send rows and timing normalize; event v2 links label and clamp", () => {
  const settings = normalizeSequencerSettings({
    length: 16, timing: { tightness: 40, swing: 25 },
    rows: [{ cardId: "delay1", steps: Array.from({ length: 16 }, (_, step) => step === 14),
      effect: { mode: "send", sendSourceId: "snare" } }],
  });
  expect(settings.timing).toEqual({ tightness: 40, swing: 25 });
  expect(settings.rows[0].effect).toEqual({ mode: "send", sendSourceId: "snare" });
  expect(isSequencerSettings(settings)).toBe(true);
  expect(normalizeSequencerSettings({ length: 16, timing: { tightness: 0, swing: 0 }, rows: [] }).timing)
    .toBeUndefined();
  const marker = normalizeEventLink({ sourceId: "a", targetId: "b", trigger: "marker", action: "advance", marker: 0.25, every: 4 });
  expect(eventLinkIsV2(marker)).toBe(true);
  expect(eventTriggerLabel(marker)).toBe("marker 25%, every 4 loops");
  expect(eventLinkIsV2({ sourceId: "a", targetId: "b", trigger: "loop", action: "toggle" })).toBe(false);
  expect(normalizeEventLink({ sourceId: "a", targetId: "b", trigger: "level", action: "play", threshold: 2 }).threshold)
    .toBe(0.98);
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source = { id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }) };
const sound: StoredSoundThing = { id: "sound", sourceId: source.id, sourceName: "tone.wav",
  duration: 1, waveform: source.waveform, position: { x: 0, y: 0 },
  playbackRate: 1, volumeDb: -6, loop: true } as StoredSoundThing;

test("send row + timing + event v2 round-trip at format 91, rejected below", async () => {
  const sequencer: StoredSoundThing = { ...sound, id: "seq", sourceId: "", sourceName: "Sequencer 1",
    mode: "sequencer", loop: false,
    sequencer: { length: 16, timing: { tightness: 30, swing: 20 }, rows: [
      { cardId: "delay1", steps: Array.from({ length: 16 }, (_, step) => step === 14),
        effect: { mode: "send", sendSourceId: "sound" } },
      { cardId: "sound", note: 60, steps: Array.from({ length: 16 }, (_, step) => step === 0),
        offsets: [0.3, ...Array.from({ length: 15 }, () => null)],
        durations: [0.5, ...Array.from({ length: 15 }, () => null)] },
    ] } } as StoredSoundThing;
  const routing: RoutingGraph = { filters: [],
    delays: [{ id: "delay1", name: "Delay 1", position: { x: 600, y: 0 }, settings: defaultDelay }],
    routes: [{ soundId: "sound", filterId: "delay1" }],
    eventLinks: [{ sourceId: "sound", targetId: "seq", trigger: "marker", action: "toggle", marker: 0.25, every: 2 }] };
  const file = await createProjectFile([sound, sequencer], [source], 120, routing);
  const read = await readProjectFile(new File([file], "x.soundthing"));
  expect(read.soundThings.find((thing) => thing.id === "seq")?.sequencer).toEqual(sequencer.sequencer);
  expect(read.routing?.eventLinks).toEqual(routing.eventLinks);
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(entries["manifest.json"]));
  expect(manifest.version).toBe(91);
  manifest.version = 90;
  entries["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(entries)], "x.soundthing")))
    .rejects.toThrow(/require project format 91/);
});
