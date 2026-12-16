import { expect, test } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import {
  addPatternEntry, expandPattern, isPatternSettings, maxPatternEntries, movePatternEntry,
  normalizePatternSettings, patternStepSeconds, patternTotalBeats, removePatternEntry,
  updatePatternEntry, type PatternSettings,
} from "../../src/audio/patternCard";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import { normalizeStoredSoundThing, type AudioSourceRecord, type StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

const settings: PatternSettings = {
  entries: [
    { cardId: "a", beats: 4, repeats: 2 },
    { cardId: "b", beats: 0.5, repeats: 1 },
    { cardId: "a", beats: 2, repeats: 3 },
  ],
};

test("expands entries into ordered steps, one per repeat", () => {
  expect(expandPattern(settings)).toEqual([
    { entryIndex: 0, repeatIndex: 0, cardId: "a", beats: 4 },
    { entryIndex: 0, repeatIndex: 1, cardId: "a", beats: 4 },
    { entryIndex: 1, repeatIndex: 0, cardId: "b", beats: 0.5 },
    { entryIndex: 2, repeatIndex: 0, cardId: "a", beats: 2 },
    { entryIndex: 2, repeatIndex: 1, cardId: "a", beats: 2 },
    { entryIndex: 2, repeatIndex: 2, cardId: "a", beats: 2 },
  ]);
  expect(expandPattern({ entries: [] })).toEqual([]);
  expect(patternTotalBeats(settings)).toBe(14.5);
});

test("step timing follows beats at the master BPM", () => {
  expect(patternStepSeconds(4, 120)).toBe(2);
  expect(patternStepSeconds(1, 60)).toBe(1);
  expect(patternStepSeconds(0.5, 240)).toBe(0.125);
  const totalSeconds = expandPattern(settings)
    .reduce((total, step) => total + patternStepSeconds(step.beats, 90), 0);
  expect(totalSeconds).toBeCloseTo(patternTotalBeats(settings) * 60 / 90);
});

test("normalizes entries, clamping beats and repeats and dropping invalid rows", () => {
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
    entries: [
      { cardId: "a", beats: 64, repeats: 1 },
      { cardId: "b", beats: 0.25, repeats: 3 },
      { cardId: "c", beats: 4, repeats: 1 },
    ],
  });
  expect(normalizePatternSettings(undefined)).toEqual({ entries: [] });
  expect(normalizePatternSettings({ entries: "nope" })).toEqual({ entries: [] });
  const many = { entries: Array.from({ length: maxPatternEntries + 5 }, () => ({ cardId: "a", beats: 1, repeats: 1 })) };
  expect(normalizePatternSettings(many).entries).toHaveLength(maxPatternEntries);
});

test("strict validation accepts normalized settings and rejects out-of-range values", () => {
  expect(isPatternSettings(settings)).toBe(true);
  expect(isPatternSettings({ entries: [] })).toBe(true);
  expect(isPatternSettings({ entries: [{ cardId: "a", beats: 0.1, repeats: 1 }] })).toBe(false);
  expect(isPatternSettings({ entries: [{ cardId: "a", beats: 4, repeats: 1.5 }] })).toBe(false);
  expect(isPatternSettings({ entries: [{ cardId: "", beats: 4, repeats: 1 }] })).toBe(false);
  expect(isPatternSettings(undefined)).toBe(false);
});

test("adds, updates, moves and removes entries without mutating the original", () => {
  const added = addPatternEntry(settings, "c");
  expect(added.entries).toHaveLength(4);
  expect(added.entries[3]).toEqual({ cardId: "c", beats: 4, repeats: 1 });
  expect(settings.entries).toHaveLength(3);
  expect(addPatternEntry(settings, "")).toBe(settings);

  const updated = updatePatternEntry(settings, 1, { beats: 8, repeats: 4 });
  expect(updated.entries[1]).toEqual({ cardId: "b", beats: 8, repeats: 4 });
  expect(updatePatternEntry(settings, 9, { beats: 8 })).toBe(settings);

  expect(movePatternEntry(settings, 0, 2).entries.map((entry) => entry.cardId)).toEqual(["b", "a", "a"]);
  expect(movePatternEntry(settings, 2, 0).entries.map((entry) => entry.beats)).toEqual([2, 4, 0.5]);
  expect(movePatternEntry(settings, 0, 0)).toBe(settings);
  expect(movePatternEntry(settings, 0, 3)).toBe(settings);

  expect(removePatternEntry(settings, 1).entries.map((entry) => entry.cardId)).toEqual(["a", "a"]);
  expect(removePatternEntry(settings, 9)).toBe(settings);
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
  pattern: { entries: [
    { cardId: "sound", beats: 4, repeats: 2 },
    { cardId: "deleted-card", beats: 2, repeats: 1 },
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

test("projects without pattern cards keep their older format version", async () => {
  const archive = await createProjectFile([sound], [source], 120);
  const manifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await archive.arrayBuffer()))["manifest.json"]));
  expect(manifest.version).toBeLessThan(38);
});

test("rejects pattern cards referencing themselves or another pattern card", async () => {
  const self = { ...pattern, pattern: { entries: [{ cardId: "pattern", beats: 4, repeats: 1 }] } };
  await expect(createProjectFile([sound, self], [source])).rejects.toThrow("cannot reference itself");
  const other = { ...pattern, id: "pattern-2", pattern: { entries: [{ cardId: "pattern", beats: 4, repeats: 1 }] } };
  await expect(createProjectFile([sound, pattern, other], [source])).rejects.toThrow("another pattern card");
});

test("normalize keeps pattern settings only on pattern cards", () => {
  expect(normalizeStoredSoundThing(pattern).pattern).toEqual(pattern.pattern);
  expect(normalizeStoredSoundThing({ ...sound, pattern: pattern.pattern }).pattern).toBeUndefined();
  expect(normalizeStoredSoundThing({ ...pattern, pattern: undefined }).pattern).toEqual({ entries: [] });
  expect(normalizeStoredSoundThing(sound).mode).toBeUndefined();
});
