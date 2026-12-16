import { expect, test } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import {
  addPatternEntryToRow, addPatternRow, expandPattern, hasSimultaneousRows, isPatternSettings,
  maxPatternEntries, movePatternEntryInRow, movePatternRow, normalizePatternSettings,
  patternBpm, patternEntryCount, patternSettingsForProject, patternStepSeconds, patternTotalBeats,
  removePatternEntry, updatePatternRow, type PatternSettings,
} from "../../src/audio/patternCard";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import { normalizeStoredSoundThing, type AudioSourceRecord, type StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

const settings: PatternSettings = {
  rows: [
    { entries: [{ cardId: "a" }, { cardId: "b" }], beats: 4, repeats: 2 },
    { entries: [{ cardId: "b" }], beats: 0.5, repeats: 1 },
    { entries: [{ cardId: "a" }], beats: 2, repeats: 3 },
  ],
};

test("expands rows into ordered steps; entries in a row trigger together", () => {
  expect(expandPattern(settings)).toEqual([
    { rowIndex: 0, repeatIndex: 0, cardIds: ["a", "b"], beats: 4 },
    { rowIndex: 0, repeatIndex: 1, cardIds: ["a", "b"], beats: 4 },
    { rowIndex: 1, repeatIndex: 0, cardIds: ["b"], beats: 0.5 },
    { rowIndex: 2, repeatIndex: 0, cardIds: ["a"], beats: 2 },
    { rowIndex: 2, repeatIndex: 1, cardIds: ["a"], beats: 2 },
    { rowIndex: 2, repeatIndex: 2, cardIds: ["a"], beats: 2 },
  ]);
  expect(expandPattern({ rows: [] })).toEqual([]);
  expect(patternTotalBeats(settings)).toBe(14.5);
  expect(patternEntryCount(settings)).toBe(4);
  expect(hasSimultaneousRows(settings)).toBe(true);
});

test("step timing follows beats at the master BPM", () => {
  expect(patternStepSeconds(4, 120)).toBe(2);
  expect(patternStepSeconds(1, 60)).toBe(1);
  expect(patternStepSeconds(0.5, 240)).toBe(0.125);
  const totalSeconds = expandPattern(settings)
    .reduce((total, step) => total + patternStepSeconds(step.beats, 90), 0);
  expect(totalSeconds).toBeCloseTo(patternTotalBeats(settings) * 60 / 90);
});

test("migrates legacy flat entries to one-entry rows keeping timing", () => {
  expect(normalizePatternSettings({
    entries: [
      { cardId: "a", beats: 100, repeats: 0 },
      { cardId: "b", beats: 0.01, repeats: 2.6 },
      { cardId: "", beats: 4, repeats: 1 },
      { beats: 4, repeats: 1 },
      "nope",
      { cardId: "c" },
    ],
  })).toEqual({
    rows: [
      { entries: [{ cardId: "a" }], beats: 64, repeats: 1 },
      { entries: [{ cardId: "b" }], beats: 0.25, repeats: 3 },
      { entries: [{ cardId: "c" }], beats: 4, repeats: 1 },
    ],
  });
  expect(normalizePatternSettings(undefined)).toEqual({ rows: [] });
  expect(normalizePatternSettings({ entries: "nope" })).toEqual({ rows: [] });
  expect(normalizePatternSettings({ rows: [{ entries: [], beats: 4, repeats: 1 }] })).toEqual({ rows: [] });
  const many = { entries: Array.from({ length: maxPatternEntries + 5 }, () => ({ cardId: "a", beats: 1, repeats: 1 })) };
  expect(patternEntryCount(normalizePatternSettings(many))).toBe(maxPatternEntries);
});

test("strict validation accepts rows and legacy entries, rejects out-of-range values", () => {
  expect(isPatternSettings(settings)).toBe(true);
  expect(isPatternSettings({ rows: [] })).toBe(true);
  expect(isPatternSettings({ entries: [{ cardId: "a", beats: 4, repeats: 1 }] })).toBe(true);
  expect(isPatternSettings({ rows: [{ entries: [{ cardId: "a" }], beats: 0.1, repeats: 1 }] })).toBe(false);
  expect(isPatternSettings({ rows: [{ entries: [], beats: 4, repeats: 1 }] })).toBe(false);
  expect(isPatternSettings({ entries: [{ cardId: "a", beats: 4, repeats: 1.5 }] })).toBe(false);
  expect(isPatternSettings(undefined)).toBe(false);
});

test("adds rows and beside entries, updates, moves and removes without mutating", () => {
  const added = addPatternRow(settings, "c");
  expect(added.rows).toHaveLength(4);
  expect(added.rows[3]).toEqual({ entries: [{ cardId: "c" }], beats: 4, repeats: 1 });
  expect(settings.rows).toHaveLength(3);
  expect(addPatternRow(settings, "")).toBe(settings);

  const beside = addPatternEntryToRow(settings, 1, "c");
  expect(beside.rows[1].entries.map((entry) => entry.cardId)).toEqual(["b", "c"]);
  expect(addPatternEntryToRow(settings, 9, "c")).toBe(settings);

  const updated = updatePatternRow(settings, 1, { beats: 8, repeats: 4 });
  expect(updated.rows[1]).toMatchObject({ beats: 8, repeats: 4 });
  expect(updatePatternRow(settings, 9, { beats: 8 })).toBe(settings);

  expect(movePatternRow(settings, 0, 2).rows.map((row) => row.beats)).toEqual([0.5, 2, 4]);
  expect(movePatternRow(settings, 0, 0)).toBe(settings);
  expect(movePatternEntryInRow(settings, 0, 0, 1).rows[0].entries.map((e) => e.cardId)).toEqual(["b", "a"]);

  // Removing the last entry of a row removes the row.
  expect(removePatternEntry(settings, 1, 0).rows).toHaveLength(2);
  expect(removePatternEntry(settings, 0, 0).rows[0].entries.map((e) => e.cardId)).toEqual(["b"]);
  expect(removePatternEntry(settings, 9, 0)).toBe(settings);
});

test("card BPM applies only when sync is off; mutators preserve it", () => {
  expect(patternBpm({ rows: [] }, 120)).toBe(120);
  expect(patternBpm({ rows: [], bpm: 90 }, 120)).toBe(120);
  expect(patternBpm({ rows: [], bpm: 90, sync: false }, 120)).toBe(90);
  expect(normalizePatternSettings({ entries: [{ cardId: "a", beats: 4, repeats: 1 }], bpm: 90, sync: false }))
    .toEqual({ rows: [{ entries: [{ cardId: "a" }], beats: 4, repeats: 1 }], bpm: 90, sync: false });
  expect(normalizePatternSettings({ rows: [], bpm: 9999 })).toEqual({ rows: [] });
  expect(addPatternRow({ rows: [], bpm: 90, sync: false }, "a")).toMatchObject({ bpm: 90, sync: false });
  expect(isPatternSettings({ rows: [], bpm: 90, sync: false })).toBe(true);
  expect(isPatternSettings({ rows: [], bpm: 9999 })).toBe(false);
});

test("project shape stays legacy unless a row is simultaneous", () => {
  expect(patternSettingsForProject({ rows: [{ entries: [{ cardId: "a" }], beats: 2, repeats: 3 }] }))
    .toEqual({ entries: [{ cardId: "a", beats: 2, repeats: 3 }] });
  expect(patternSettingsForProject(settings)).toBe(settings);
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source: AudioSourceRecord = {
  id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }),
};
const sound: StoredSoundThing = {
  id: "sound", sourceId: source.id, sourceName: source.name, duration: 1, waveform: source.waveform,
  position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: true,
  sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1,
};
const pattern: StoredSoundThing = {
  id: "pattern", sourceId: "", sourceName: "Pattern 1", duration: 0, waveform: [],
  position: { x: 600, y: 0 }, playbackRate: 1, volumeDb: -6, loop: false,
  sampleStart: 0, sampleEnd: 0.01, loopStart: 0, loopEnd: 0.01,
  mode: "pattern",
  pattern: { rows: [
    { entries: [{ cardId: "sound" }], beats: 4, repeats: 2 },
    { entries: [{ cardId: "deleted-card" }], beats: 2, repeats: 1 },
  ] },
};

test("round-trips a pattern card in format 38, keeping missing-card entries", async () => {
  const archive = await createProjectFile([sound, pattern], [source], 120);
  const manifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await archive.arrayBuffer()))["manifest.json"]));
  expect(manifest.version).toBe(38);
  const imported = await readProjectFile(new File([archive], "pattern.soundthing"));
  expect(imported.soundThings).toEqual([sound, pattern]);
  expect(imported.audioSources.map(({ id }) => id)).toEqual([source.id]);
});

test("simultaneous rows round-trip in format 39; legacy format 38 still loads", async () => {
  const simultaneous: StoredSoundThing = {
    ...pattern,
    pattern: { rows: [{ entries: [{ cardId: "sound" }, { cardId: "deleted-card" }], beats: 4, repeats: 1 }] },
  };
  const archive = await createProjectFile([sound, simultaneous], [source], 120);
  const manifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await archive.arrayBuffer()))["manifest.json"]));
  expect(manifest.version).toBe(39);
  const imported = await readProjectFile(new File([archive], "rows.soundthing"));
  expect(imported.soundThings).toEqual([sound, simultaneous]);
});

test("projects without pattern cards keep their older format version", async () => {
  const archive = await createProjectFile([sound], [source], 120);
  const manifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await archive.arrayBuffer()))["manifest.json"]));
  expect(manifest.version).toBeLessThan(38);
});

test("rejects pattern cards referencing themselves or another pattern card", async () => {
  const self = { ...pattern, pattern: { rows: [{ entries: [{ cardId: "pattern" }], beats: 4, repeats: 1 }] } };
  await expect(createProjectFile([sound, self], [source])).rejects.toThrow("cannot reference itself");
  const other = { ...pattern, id: "pattern-2", pattern: { rows: [{ entries: [{ cardId: "pattern" }], beats: 4, repeats: 1 }] } };
  await expect(createProjectFile([sound, pattern, other], [source])).rejects.toThrow("another pattern card");
});

test("normalize keeps pattern settings only on pattern cards", () => {
  expect(normalizeStoredSoundThing(pattern).pattern).toEqual(pattern.pattern);
  expect(normalizeStoredSoundThing({ ...sound, pattern: pattern.pattern }).pattern).toBeUndefined();
  expect(normalizeStoredSoundThing({ ...pattern, pattern: undefined }).pattern).toEqual({ rows: [] });
  expect(normalizeStoredSoundThing(sound).mode).toBeUndefined();
});
