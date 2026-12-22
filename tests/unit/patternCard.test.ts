import { expect, test } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import {
  addPatternCell, addPatternColumn, expandPatternColumn, isPatternSettings,
  maxPatternEntries, movePatternCell, movePatternCellTo, movePatternColumn, normalizePatternSettings,
  patternBpm, patternCellAtBeat, patternEntryCount, patternSettingsForProject,
  patternStepSeconds, patternTotalBeats, removePatternCell, removePatternColumn,
  softMaxPatternColumns, togglePatternCellMuted, togglePatternColumnStopped,
  updatePatternCellBeats, updatePatternCellControl, updatePatternColumnLength, patternUsesControls, patternUsesChainV2, patternUsesLocksCue, seededChanceRoll, chainRange, type PatternSettings,
} from "../../src/audio/patternCard";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import { normalizeStoredSoundThing, type AudioSourceRecord, type StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

// Column 1 loops over 4 beats, column 2 over 3: polymeter.
const settings: PatternSettings = {
  columns: [
    { cells: [{ cardId: "a", beats: 2 }, { cardId: "b", beats: 2 }], lengthBeats: 4 },
    { cells: [{ cardId: "b", beats: 1 }, { cardId: null, beats: 1 }, { cardId: "a", beats: 1 }], lengthBeats: 3 },
  ],
};

test("columns expand independently over their own beat lengths", () => {
  expect(expandPatternColumn(settings.columns[0])).toEqual([
    { cellIndex: 0, cardId: "a", beats: 2, startBeats: 0 },
    { cellIndex: 1, cardId: "b", beats: 2, startBeats: 2 },
  ]);
  expect(expandPatternColumn(settings.columns[1])).toEqual([
    { cellIndex: 0, cardId: "b", beats: 1, startBeats: 0 },
    { cellIndex: 1, cardId: null, beats: 1, startBeats: 1 },
    { cellIndex: 2, cardId: "a", beats: 1, startBeats: 2 },
  ]);
  // Cells ending early leave a silent remainder; cells past the length clip.
  expect(expandPatternColumn({ cells: [{ cardId: "a", beats: 1 }], lengthBeats: 4 })).toEqual([
    { cellIndex: 0, cardId: "a", beats: 1, startBeats: 0 },
    { cellIndex: -1, cardId: null, beats: 3, startBeats: 1 },
  ]);
  expect(expandPatternColumn({
    cells: [{ cardId: "a", beats: 3 }, { cardId: "b", beats: 3 }], lengthBeats: 4,
  })).toEqual([
    { cellIndex: 0, cardId: "a", beats: 3, startBeats: 0 },
    { cellIndex: 1, cardId: "b", beats: 1, startBeats: 3 },
  ]);
  expect(patternTotalBeats(settings)).toBe(4);
  expect(patternEntryCount(settings)).toBe(5);
  expect(patternCellAtBeat(settings.columns[1], 3)).toBe(0); // 3-beat loop wraps
  expect(patternCellAtBeat(settings.columns[1], 4)).toBe(1); // polymeter phase
  expect(patternCellAtBeat(settings.columns[0], 4)).toBe(0);
  expect(patternCellAtBeat({ cells: [{ cardId: "a", beats: 1 }], lengthBeats: 4 }, 2)).toBe(-1);
});

test("seamless advance: same card across cells merges, Pause is explicit silence", () => {
  // a -> a flows as one segment: no stop, no retrigger between cells.
  expect(expandPatternColumn({
    cells: [{ cardId: "a", beats: 1 }, { cardId: "a", beats: 1 }, { cardId: "b", beats: 1 }],
    lengthBeats: 3,
  })).toEqual([
    { cellIndex: 0, cardId: "a", beats: 2, startBeats: 0 },
    { cellIndex: 2, cardId: "b", beats: 1, startBeats: 2 },
  ]);
  // A Pause between them is the only thing that silences the column.
  expect(expandPatternColumn({
    cells: [{ cardId: "a", beats: 1 }, { cardId: null, beats: 1 }, { cardId: "a", beats: 1 }],
    lengthBeats: 3,
  }).map((segment) => segment.cardId)).toEqual(["a", null, "a"]);
});

test("step timing follows beats at the card BPM", () => {
  expect(patternStepSeconds(4, 120)).toBe(2);
  expect(patternStepSeconds(1, 60)).toBe(1);
  expect(patternStepSeconds(0.5, 240)).toBe(0.125);
});

test("migrates legacy rows by transposing, preserving simultaneous timing", () => {
  // Rows: [a+b for 8 beats] then [b for 0.5] then [a for 6] (beats*repeats).
  expect(normalizePatternSettings({
    rows: [
      { entries: [{ cardId: "a" }, { cardId: "b" }], beats: 4, repeats: 2 },
      { entries: [{ cardId: "b" }], beats: 0.5, repeats: 1 },
      { entries: [{ cardId: "a" }], beats: 2, repeats: 3 },
    ],
  })).toEqual({
    columns: [
      {
        cells: [
          { cardId: "a", beats: 8 }, { cardId: "b", beats: 0.5 }, { cardId: "a", beats: 6 },
        ],
        lengthBeats: 14.5,
      },
      {
        cells: [
          { cardId: "b", beats: 8 }, { cardId: null, beats: 0.5 }, { cardId: null, beats: 6 },
        ],
        lengthBeats: 14.5,
      },
    ],
  });
});

test("migrates legacy flat entries to one column keeping timing", () => {
  expect(normalizePatternSettings({
    entries: [
      { cardId: "a", beats: 4, repeats: 2 },
      { cardId: "b", beats: 0.5, repeats: 1 },
      { cardId: "", beats: 4, repeats: 1 },
      "nope",
    ],
  })).toEqual({
    columns: [{
      cells: [{ cardId: "a", beats: 8 }, { cardId: "b", beats: 0.5 }],
      lengthBeats: 8.5,
    }],
  });
  expect(normalizePatternSettings(undefined)).toEqual({ columns: [] });
  expect(normalizePatternSettings({ columns: [{ cells: [], lengthBeats: 4 }] })).toEqual({ columns: [] });
  const many = {
    columns: [{
      cells: Array.from({ length: maxPatternEntries + 5 }, () => ({ cardId: "a", beats: 1 })),
      lengthBeats: 64,
    }],
  };
  expect(patternEntryCount(normalizePatternSettings(many))).toBeLessThanOrEqual(maxPatternEntries);
});

test("strict validation accepts columns and legacy shapes, rejects bad values", () => {
  expect(isPatternSettings(settings)).toBe(true);
  expect(isPatternSettings({ columns: [] })).toBe(true);
  expect(isPatternSettings({ entries: [{ cardId: "a", beats: 4, repeats: 1 }] })).toBe(true);
  expect(isPatternSettings({ rows: [{ entries: [{ cardId: "a" }], beats: 4, repeats: 1 }] })).toBe(true);
  expect(isPatternSettings({ columns: [{ cells: [{ cardId: "a", beats: 0.1 }], lengthBeats: 4 }] })).toBe(false);
  expect(isPatternSettings({ columns: [{ cells: [], lengthBeats: 4 }] })).toBe(false);
  expect(isPatternSettings({ columns: [{ cells: [{ cardId: "", beats: 1 }], lengthBeats: 4 }] })).toBe(false);
  expect(isPatternSettings(undefined)).toBe(false);
});

test("adds columns and cells, updates, moves and removes without mutating", () => {
  const added = addPatternColumn(settings, "c");
  expect(added.columns).toHaveLength(3);
  expect(added.columns[2]).toEqual({ cells: [{ cardId: "c", beats: 1 }], lengthBeats: 1 });
  expect(settings.columns).toHaveLength(2);
  expect(addPatternColumn(settings, "")).toBe(settings);

  const withCell = addPatternCell(settings, 0, "c");
  expect(withCell.columns[0].cells.map((cell) => cell.cardId)).toEqual(["a", "b", "c"]);
  expect(withCell.columns[0].lengthBeats).toBe(5); // loop grows to fit
  const clipped: PatternSettings = { columns: [{ cells: [{ cardId: "a", beats: 4 }], lengthBeats: 3 }] };
  expect(addPatternCell(clipped, 0, "b").columns[0].lengthBeats).toBe(3); // explicit short length stays
  const withPause = addPatternCell(settings, 1, null);
  expect(withPause.columns[1].cells.at(-1)).toEqual({ cardId: null, beats: 1 });

  expect(updatePatternColumnLength(settings, 1, 6).columns[1].lengthBeats).toBe(6);
  expect(updatePatternCellBeats(settings, 0, 0, 3).columns[0].cells[0].beats).toBe(3);
  expect(movePatternColumn(settings, 0, 1).columns.map((column) => column.lengthBeats)).toEqual([3, 4]);
  expect(movePatternCell(settings, 0, 0, 1).columns[0].cells.map((cell) => cell.cardId)).toEqual(["b", "a"]);
  expect(removePatternCell(settings, 0, 0).columns[0].cells.map((cell) => cell.cardId)).toEqual(["b"]);
  expect(removePatternColumn(settings, 0).columns).toHaveLength(1);
  const single: PatternSettings = { columns: [{ cells: [{ cardId: "a", beats: 1 }], lengthBeats: 1 }] };
  expect(removePatternCell(single, 0, 0).columns).toHaveLength(0);
});

test("card BPM applies only when sync is off; mutators preserve it", () => {
  expect(patternBpm({ columns: [] }, 120)).toBe(120);
  expect(patternBpm({ columns: [], bpm: 90 }, 120)).toBe(120);
  expect(patternBpm({ columns: [], bpm: 90, sync: false }, 120)).toBe(90);
  expect(normalizePatternSettings({ entries: [{ cardId: "a", beats: 4, repeats: 1 }], bpm: 90, sync: false }))
    .toEqual({ columns: [{ cells: [{ cardId: "a", beats: 4 }], lengthBeats: 4 }], bpm: 90, sync: false });
  expect(normalizePatternSettings({ columns: [], bpm: 9999 })).toEqual({ columns: [] });
  expect(addPatternColumn({ columns: [], bpm: 90, sync: false }, "a")).toMatchObject({ bpm: 90, sync: false });
  expect(isPatternSettings({ columns: [], bpm: 9999 })).toBe(false);
});

test("project shape is the columns shape", () => {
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
  pattern: {
    columns: [
      { cells: [{ cardId: "sound", beats: 4 }, { cardId: null, beats: 1 }], lengthBeats: 5 },
      { cells: [{ cardId: "deleted-card", beats: 3 }], lengthBeats: 3 },
    ],
  },
};

test("round-trips pattern columns in format 40, keeping Pause and missing cells", async () => {
  const archive = await createProjectFile([sound, pattern], [source], 120);
  const manifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await archive.arrayBuffer()))["manifest.json"]));
  expect(manifest.version).toBe(40);
  const imported = await readProjectFile(new File([archive], "pattern.soundthing"));
  expect(imported.soundThings).toEqual([sound, pattern]);
  expect(imported.audioSources.map(({ id }) => id)).toEqual([source.id]);
});

test("legacy format 38/39 pattern shapes still load and migrate", async () => {
  for (const [version, legacy] of [
    [38, { entries: [{ cardId: "sound", beats: 4, repeats: 2 }] }],
    [39, { rows: [{ entries: [{ cardId: "sound" }, { cardId: "deleted-card" }], beats: 4, repeats: 1 }] }],
  ] as const) {
    const archive = await createProjectFile([sound, pattern], [source], 120);
    const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files["manifest.json"]));
    manifest.version = version;
    manifest.soundThings = manifest.soundThings.map((thing: StoredSoundThing) =>
      thing.mode === "pattern" ? { ...thing, pattern: legacy } : thing);
    const { zipSync, strToU8 } = await import("fflate");
    const rebuilt = zipSync({ ...files, "manifest.json": strToU8(JSON.stringify(manifest)) });
    const imported = await readProjectFile(new File([rebuilt], "legacy.soundthing"));
    const loaded = imported.soundThings.find((thing) => thing.mode === "pattern");
    expect(loaded?.pattern?.columns.length).toBeGreaterThan(0);
    expect(loaded?.pattern?.columns[0].cells[0].cardId).toBe("sound");
  }
});

test("projects without pattern cards keep their older format version", async () => {
  const archive = await createProjectFile([sound], [source], 120);
  const manifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await archive.arrayBuffer()))["manifest.json"]));
  expect(manifest.version).toBeLessThan(38);
});

test("explicit passes retrigger at even intervals and respect the lane end", () => {
  expect(expandPatternColumn({ cells: [{ cardId: "tone", beats: 6, repeats: 3 }], lengthBeats: 5 })
    .map(step => [step.startBeats, step.beats, step.retrigger])).toEqual([[0, 2, true], [2, 2, true], [4, 1, true]]);
});

test("round-trips nested Chains and rejects direct and indirect cycles", async () => {
  const self = { ...pattern, pattern: { columns: [{ cells: [{ cardId: "pattern", beats: 4 }], lengthBeats: 4 }] } };
  await expect(createProjectFile([sound, self], [source])).rejects.toThrow("cannot reference itself");
  const other = {
    ...pattern, id: "pattern-2",
    pattern: { columns: [{ cells: [{ cardId: "pattern", beats: 4 }], lengthBeats: 4 }] },
  };
  const scenes = [{ name: "Verse", cards: [other.id], bars: 2 }];
  const file = await createProjectFile([sound, pattern, other], [source], 120, undefined, undefined, undefined, undefined, scenes);
  const restored = await readProjectFile(new File([file], "chains.soundthing"));
  expect(restored.scenes).toEqual(scenes);
  expect(restored.soundThings[2].pattern?.columns[0].cells[0].cardId).toBe("pattern");
  const cycle = { ...pattern, pattern: { columns: [{ cells: [{ cardId: "pattern-2", beats: 1 }], lengthBeats: 1 }] } };
  await expect(createProjectFile([sound, cycle, other], [source])).rejects.toThrow("cannot reference itself");
});

test("automatic totals shrink and extended repeats survive project reload", async () => {
  const base = addPatternColumn({ columns: [] }, sound.id);
  const repeated = updatePatternCellBeats(base, 0, 0, 6, 12);
  const two = addPatternCell(repeated, 0, null);
  expect(two.columns[0].lengthBeats).toBe(73);
  const trimmed = removePatternCell(two, 0, 1);
  expect(trimmed.columns[0].lengthBeats).toBe(72);
  expect(updatePatternCellBeats(trimmed, 0, 0, 2).columns[0].lengthBeats).toBe(2);
  const moved = movePatternCellTo(addPatternColumn(two, sound.id), 0, 0, 1, 0);
  expect(moved.columns.map(c => c.lengthBeats)).toEqual([1, 73]);
  const scenes = [{ name: "A", cards: [pattern.id], loopSize: 1 }];
  const file = await createProjectFile([sound, { ...pattern, pattern: trimmed }], [source], 120, undefined, undefined, undefined, undefined, scenes);
  const restored = await readProjectFile(new File([file], "range.soundthing"));
  expect(restored.scenes).toEqual(scenes);
  expect(restored.soundThings[1].pattern?.columns).toEqual(trimmed.columns);
});

test("normalize keeps pattern settings only on pattern cards", () => {
  expect(normalizeStoredSoundThing(pattern).pattern).toEqual(pattern.pattern);
  expect(normalizeStoredSoundThing({ ...sound, pattern: pattern.pattern }).pattern).toBeUndefined();
  expect(normalizeStoredSoundThing({ ...pattern, pattern: undefined }).pattern).toEqual({ columns: [] });
  expect(normalizeStoredSoundThing(sound).mode).toBeUndefined();
});

test("cell mute and column stop silence only themselves; soft column limit is six", () => {
  const muted = togglePatternCellMuted(settings, 0, 0);
  expect(expandPatternColumn(muted.columns[0])).toEqual([
    { cellIndex: 0, cardId: null, beats: 2, startBeats: 0 },
    { cellIndex: 1, cardId: "b", beats: 2, startBeats: 2 },
  ]);
  expect(togglePatternCellMuted(muted, 0, 0)).toEqual(settings);
  const stopped = togglePatternColumnStopped(settings, 1);
  expect(expandPatternColumn(stopped.columns[1])).toEqual([
    { cellIndex: -1, cardId: null, beats: 3, startBeats: 0 },
  ]);
  expect(expandPatternColumn(stopped.columns[0])).toEqual(expandPatternColumn(settings.columns[0]));
  expect(normalizePatternSettings(stopped)).toEqual(stopped);
  expect(isPatternSettings(stopped)).toBe(true);
  let many: PatternSettings = { columns: [] };
  for (let index = 0; index < softMaxPatternColumns + 2; index += 1) many = addPatternColumn(many, "a");
  expect(many.columns).toHaveLength(softMaxPatternColumns);
  // Editing a cell's beats grows Length to fit so the cell cannot clip silently.
  const grown = updatePatternCellBeats(
    { columns: [{ cells: [{ cardId: "a", beats: 1 }, { cardId: "b", beats: 1 }], lengthBeats: 2 }] }, 0, 0, 4);
  expect(grown.columns[0].lengthBeats).toBe(5); // four beats plus the following beat
});

test("drag move reorders within and across columns, keeping beats and mute", () => {
  const ids = (value: PatternSettings) => value.columns.map((c) => c.cells.map((cell) => cell.cardId));
  expect(ids(movePatternCellTo(settings, 0, 0, 0, 2))).toEqual([["b", "a"], ["b", null, "a"]]);
  expect(movePatternCellTo(settings, 0, 0, 0, 1)).toBe(settings); // no-op drop
  const muted: PatternSettings = { columns: [
    { cells: [{ cardId: "a", beats: 2, muted: true }, { cardId: "b", beats: 1 }], lengthBeats: 3 },
    { cells: [{ cardId: "c", beats: 1 }], lengthBeats: 1 },
  ] };
  const across = movePatternCellTo(muted, 0, 0, 1, 1);
  expect(ids(across)).toEqual([["b"], ["c", "a"]]);
  expect(across.columns[1].cells[1]).toEqual({ cardId: "a", beats: 2, muted: true });
  expect(across.columns[1].lengthBeats).toBe(3); // target loop grows to fit
  // Moving a column's only cell into a later column removes the empty column.
  const emptied = movePatternCellTo(muted, 1, 0, 0, 0);
  expect(ids(emptied)).toEqual([["c", "a", "b"]]);
  expect(movePatternCellTo(settings, 0, 0, 9, 0)).toBe(settings);
  expect(movePatternCellTo(settings, 0, 0, 1, 99)).toBe(settings);
});

test("chain controls: reverse order, chance/every/gate segments, format 95 gate", () => {
  const column = { cells: [
    { cardId: "a", beats: 1, chance: 50, every: 2, gate: 40 },
    { cardId: "b", beats: 2 },
  ], lengthBeats: 3 };
  expect(expandPatternColumn(column, false, true).map((seg) => seg.cellIndex)).toEqual([1, 0]);
  expect(expandPatternColumn(column, false)[0]).toMatchObject({ chance: 50, every: 2, gate: 40 });
  const controlled: PatternSettings = { columns: [column], speed: 150, swing: 25, reverse: true, loop: false };
  expect(patternUsesControls(controlled)).toBe(true);
  expect(normalizePatternSettings(controlled)).toEqual(controlled);
  expect(isPatternSettings(controlled)).toBe(true);
  expect(patternUsesControls(settings)).toBe(false);
  const edited = updatePatternCellControl(controlled, 0, 0, "chance", 100);
  expect(edited.columns[0].cells[0].chance).toBeUndefined();
  expect(updatePatternCellControl(controlled, 0, 1, "every", 4).columns[0].cells[1].every).toBe(4);
});

test("chain region/range/playhead/seed: segments, seeded rolls, format 96", async () => {
  const v2: PatternSettings = { rangeStart: 1, rangeEnd: 2, playheadStep: 2, seed: 42, columns: [
    { cells: [{ cardId: "a", beats: 1 }, { cardId: "b", beats: 2, regionStart: 50, regionEnd: 100 },
      { cardId: "a", beats: 1, regionStart: 0, regionEnd: 25 }], lengthBeats: 4 }] };
  expect(normalizePatternSettings(v2)).toEqual(v2);
  expect(isPatternSettings(v2)).toBe(true);
  expect(patternUsesChainV2(v2)).toBe(true);
  expect(patternUsesChainV2(settings)).toBe(false);
  const segments = expandPatternColumn(v2.columns[0], false, false, chainRange(v2, v2.columns[0]));
  expect(segments.map((seg) => [seg.cellIndex, seg.regionStart, seg.regionEnd]))
    .toEqual([[1, 50, 100], [2, 0, 25]]);
  expect(segments.reduce((sum, seg) => sum + seg.beats, 0)).toBe(3);
  // Whole region clears; partial keeps both ends.
  const whole = updatePatternCellControl(v2, 0, 1, "regionStart", 0);
  expect(whole.columns[0].cells[1].regionStart).toBeUndefined();
  expect(updatePatternCellControl(v2, 0, 0, "regionEnd", 50).columns[0].cells[0])
    .toMatchObject({ regionStart: 0, regionEnd: 50 });
  // Seeded rolls repeat exactly and vary by cycle.
  expect(seededChanceRoll(42, 0, 1, 3)).toBe(seededChanceRoll(42, 0, 1, 3));
  expect(new Set([1, 2, 3, 4, 5].map((cycle) => seededChanceRoll(42, 0, 1, cycle))).size).toBeGreaterThan(1);
  const archive = await createProjectFile([sound, { ...pattern, pattern: { ...v2, columns: [
    { cells: [{ cardId: "sound", beats: 1 }, { cardId: "sound", beats: 1, regionStart: 50, regionEnd: 100 },
      { cardId: null, beats: 1 }], lengthBeats: 3 }] } }], [source], 120);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(96);
  const imported = await readProjectFile(new File([archive], "chain.soundthing"));
  expect(imported.soundThings[1].pattern).toMatchObject({ rangeStart: 1, playheadStep: 2, seed: 42 });
  manifest.version = 95;
  const { zipSync, strToU8 } = await import("fflate");
  const rebuilt = zipSync({ ...files, "manifest.json": strToU8(JSON.stringify(manifest)) });
  await expect(readProjectFile(new File([rebuilt], "old.soundthing"))).rejects.toThrow("format 96");
});

test("chain p-locks and wait cue: segments, normalize, format 101", async () => {
  const locked: PatternSettings = { cue: true, rangeStart: 0, rangeEnd: 0, columns: [
    { cells: [{ cardId: "a", beats: 1, lockPitch: 12, lockLevel: -6, lockPan: 50 },
      { cardId: "b", beats: 1 }], lengthBeats: 2 }] };
  expect(normalizePatternSettings(locked)).toEqual(locked);
  expect(isPatternSettings(locked)).toBe(true);
  expect(patternUsesLocksCue(locked)).toBe(true);
  expect(patternUsesLocksCue(settings)).toBe(false);
  expect(expandPatternColumn(locked.columns[0], false)[0])
    .toMatchObject({ lockPitch: 12, lockLevel: -6, lockPan: 50 });
  // Zero clears a lock; out-of-range clamps.
  expect(updatePatternCellControl(locked, 0, 0, "lockPitch", 0).columns[0].cells[0].lockPitch).toBeUndefined();
  expect(updatePatternCellControl(locked, 0, 0, "lockPan", 500).columns[0].cells[0].lockPan).toBe(100);
  const archive = await createProjectFile([sound, { ...pattern, pattern: { ...locked, columns: [
    { cells: [{ cardId: "sound", beats: 1, lockPitch: 7 }, { cardId: null, beats: 1 }], lengthBeats: 2 }] } }],
    [source], 120);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(101);
  const imported = await readProjectFile(new File([archive], "locks.soundthing"));
  expect(imported.soundThings[1].pattern).toMatchObject({ cue: true });
  expect(imported.soundThings[1].pattern?.columns[0].cells[0].lockPitch).toBe(7);
  manifest.version = 100;
  const { zipSync, strToU8 } = await import("fflate");
  const rebuilt = zipSync({ ...files, "manifest.json": strToU8(JSON.stringify(manifest)) });
  await expect(readProjectFile(new File([rebuilt], "old.soundthing"))).rejects.toThrow("format 101");
});
