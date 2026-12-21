import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { clearPlayedEvents, eventsToSequencer, playedEvents, recordPlayedEvent, type PlayedEvent } from "../../src/audio/eventHistory";
import { isSequencerSettings, normalizeSequencerSettings } from "../../src/audio/sequencer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

const event = (partial: Partial<PlayedEvent>): PlayedEvent => ({ cardId: "inst", note: 60, beat: 0, at: 0, ...partial });

test("capture quantizes the last bars to 16ths, one row per card+note/pad", () => {
  // Now mid-bar at beat 10.2: 2-bar window is beats 4..12.
  const captured = eventsToSequencer([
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
  expect(eventsToSequencer([event({ beat: 4 }), event({ beat: 8 })], 10.2, 1).eventCount).toBe(1);
  // Row cap: 20 distinct notes -> 16 rows, rowCount reports all.
  const many = eventsToSequencer(
    Array.from({ length: 20 }, (_, note) => event({ beat: 8, note: 40 + note })), 10.2, 1);
  expect(many.rowCount).toBe(20);
  expect(many.settings.rows).toHaveLength(16);
});

test("history remembers, prunes, and clears", () => {
  clearPlayedEvents();
  recordPlayedEvent("inst", { note: 60 }, 4);
  recordPlayedEvent("rack", { pad: 1 }, 5);
  recordPlayedEvent("", { note: 60 }, 5);
  recordPlayedEvent("inst", {}, 5);
  expect(playedEvents().map((entry) => [entry.cardId, entry.note, entry.pad]))
    .toEqual([["inst", 60, undefined], ["rack", undefined, 1]]);
  clearPlayedEvents();
  expect(playedEvents()).toEqual([]);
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
