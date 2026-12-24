import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  addSequencerRow, isRackSequence, isSequencerSettings, normalizeRackSequence,
  normalizeSequencerSettings, rackPadLength, rackPadsAtStep, removeSequencerRow,
  resizeRackPadSequence, resizeSequencer, resizeSequencerRow, sequencerRowLength,
  setRackStep, setSequencerStep, stepSeconds, swapRackSequencePads, toggleRackStep, toggleSequencerRowMuted,
  toggleSequencerStep, updateSequencerEffectRow,
} from "../../src/audio/sequencer";
import { applyEffectLock, defaultEffectParameter, lockParameterValue } from "../../src/audio/effectSequencer";
import { defaultDelay, defaultFilter } from "../../src/audio/routing";
import { moveRackPad, normalizeDrumRack, sameRackVoiceSettings } from "../../src/audio/drumRack";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import { normalizeStoredSoundThing, type AudioSourceRecord, type StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("rack groove toggles pads per step and empties to undefined", () => {
  let groove = toggleRackStep(undefined, 0, 0);
  groove = toggleRackStep(groove, 0, 4);
  groove = toggleRackStep(groove, 8, 0);
  expect(groove?.length).toBe(16);
  expect(groove?.steps[0]).toEqual([0, 4]);
  expect(groove?.steps[8]).toEqual([0]);
  expect(isRackSequence(groove)).toBe(true);
  expect(toggleRackStep(groove, 0, 0)?.steps[0]).toEqual([4]);
  const only = toggleRackStep(undefined, 3, 2);
  expect(toggleRackStep(only, 3, 2)).toBeUndefined();
  expect(normalizeRackSequence({ length: 16, steps: Array(16).fill([]) })).toBeUndefined();
  expect(normalizeRackSequence({ length: 7, steps: [[1.5, -1, 2, 2]] })?.steps[0]).toEqual([2]);
  expect(stepSeconds(120)).toBe(0.125);
  expect(stepSeconds(165)).toBeCloseTo(60 / 165 / 4);
});

test("pad step lengths are separate: extending adds empty steps, never tiles", () => {
  let groove = toggleRackStep(undefined, 0, 0);
  groove = toggleRackStep(groove, 4, 1);
  // Pad 1 to 24: steps 17-24 start empty (no tiling of 1-8), pad 2
  // keeps its own 16 and can independently go to 24 too.
  const long = resizeRackPadSequence(groove, 0, 24)!;
  expect(rackPadLength(long, 0)).toBe(24);
  expect(rackPadLength(long, 1)).toBe(16);
  expect(long.length).toBe(24);
  expect(long.steps).toHaveLength(24);
  expect(long.steps[16]).toEqual([]);
  expect(long.steps[20]).toEqual([]);
  expect(isRackSequence(long)).toBe(true);
  expect(normalizeRackSequence(long)).toEqual(long);
  const both = resizeRackPadSequence(long, 1, 24)!;
  expect(rackPadLength(both, 1)).toBe(24);
  expect(both.steps[20]).toEqual([]); // still nothing auto-filled
  // Shorter pad loops inside the longer one (polymeter).
  expect(rackPadsAtStep(long, 4)).toEqual([1]);
  expect(rackPadsAtStep(long, 20)).toEqual([1]); // pad 2 step 5 again
  expect(rackPadsAtStep(long, 16)).toEqual([]);
  // Painting past a pad's own length is refused; inside it works.
  expect(toggleRackStep(long, 20, 1)).toBe(long);
  expect(toggleRackStep(long, 20, 0)?.steps[20]).toEqual([0]);
  // Shortening drops only that pad's tail.
  const filled = toggleRackStep(long, 20, 0);
  const short = resizeRackPadSequence(filled, 0, 16)!;
  expect(short.length).toBe(16);
  expect(short.padLengths).toBeUndefined();
  expect(short.steps[4]).toEqual([1]);
  // A chosen length survives with no steps painted.
  const bare = resizeRackPadSequence(undefined, 2, 24);
  expect(bare?.padLengths).toEqual({ 2: 24 });
  expect(normalizeRackSequence(bare)).toEqual(bare);
  expect(isRackSequence(bare)).toBe(true);
  // Legacy shared-length groove: first per-pad resize keeps the
  // other pads at the old shared length.
  const legacy = normalizeRackSequence({ length: 24,
    steps: Array.from({ length: 24 }, (_, step) => step === 0 ? [0] : step === 20 ? [1] : []) })!;
  expect(rackPadLength(legacy, 1)).toBe(24);
  const split = resizeRackPadSequence(legacy, 0, 16)!;
  expect(rackPadLength(split, 0)).toBe(16);
  expect(rackPadLength(split, 1)).toBe(24);
  expect(split.steps[20]).toEqual([1]);
  // Pad moves/inserts carry lengths with their sounds.
  expect(rackPadLength(swapRackSequencePads(long, 0, 1), 1)).toBe(24);
  expect(rackPadLength(swapRackSequencePads(long, 0, 1), 0)).toBe(16);
});

test("pad moves carry the groove; sequence edits do not choke voices", () => {
  const rack = normalizeDrumRack({
    mode: "manual", sensitivity: 60, bpm: 120, beatDivision: 1, regions: 4,
    pads: [], slices: {
      0: { start: 0, end: 0.5, volumeDb: 0, choke: 0 },
      1: { start: 0.5, end: 1, volumeDb: 0, choke: 0 },
    },
    sequence: toggleRackStep(toggleRackStep(undefined, 0, 0), 4, 1),
  }, 0, 1, 1);
  expect(rack.sequence?.steps[0]).toEqual([0]);
  const moved = moveRackPad(rack, 0, 1, 1);
  expect(moved.sequence?.steps[0]).toEqual([1]);
  expect(moved.sequence?.steps[4]).toEqual([0]);
  expect(swapRackSequencePads(rack.sequence, 0, 1)?.steps[0]).toEqual([1]);
  const edited = { ...rack, sequence: toggleRackStep(rack.sequence, 2, 0) };
  expect(sameRackVoiceSettings(rack, edited)).toBe(true);
});

test("sequencer rows add on the beat, toggle, mute, resize, remove", () => {
  let settings = addSequencerRow({ rows: [], length: 16 }, "rack-1");
  settings = addSequencerRow(settings, "inst-1");
  settings = addSequencerRow(settings, "rack-1"); // duplicates allowed
  expect(settings.rows.map((row) => row.cardId)).toEqual(["rack-1", "inst-1", "rack-1"]);
  settings = toggleSequencerStep(settings, 2, 3);
  expect(settings.rows[2].steps[3]).toBe(true);
  expect(settings.rows[0].steps[3]).toBe(false); // duplicate rows are independent
  expect(settings.rows[0].steps.filter(Boolean)).toHaveLength(4);
  settings = toggleSequencerStep(settings, 0, 3);
  expect(settings.rows[0].steps[3]).toBe(true);
  settings = toggleSequencerRowMuted(settings, 1);
  expect(settings.rows[1].muted).toBe(true);
  expect(isSequencerSettings(settings)).toBe(true);
  const short = resizeSequencer(settings, 8);
  expect(short.rows[0].steps).toHaveLength(8);
  expect(resizeSequencer(short, 16).rows[0].steps[8]).toBe(true); // tiled beat
  expect(removeSequencerRow(settings, 0).rows).toHaveLength(2);
  expect(normalizeSequencerSettings({ length: 999, rows: [{ cardId: "x", steps: [true] }] }))
    .toEqual({ length: 16, rows: [{ cardId: "x", steps: [true, ...Array(15).fill(false)] }] });
});

test("sequencer row lengths are separate: extending one row leaves the others", () => {
  let settings = addSequencerRow({ rows: [], length: 16 }, "a");
  settings = addSequencerRow(settings, "b");
  const long = resizeSequencerRow(settings, 0, 24);
  expect(sequencerRowLength(long, long.rows[0])).toBe(24);
  expect(sequencerRowLength(long, long.rows[1])).toBe(16);
  expect(long.rows[0].steps).toHaveLength(24);
  expect(long.rows[0].steps.slice(16).some(Boolean)).toBe(false); // empty, not tiled
  expect(long.rows[1].steps).toHaveLength(16);
  expect(long.length).toBe(24);
  const both = resizeSequencerRow(long, 1, 24);
  expect(both.rows.map((row) => row.steps.length)).toEqual([24, 24]);
  const short = resizeSequencerRow(both, 0, 8);
  expect(short.rows[0].steps).toHaveLength(8);
  expect(short.rows[1].steps).toHaveLength(24);
  expect(isSequencerSettings(short)).toBe(true);
  const canonical = normalizeSequencerSettings(JSON.parse(JSON.stringify(short)));
  expect(canonical.rows.map((row) => sequencerRowLength(canonical, row))).toEqual([8, 24]);
  expect(normalizeSequencerSettings(canonical)).toEqual(canonical);
  // Legacy shared-length rows normalize to that length each.
  const legacy = normalizeSequencerSettings({ length: 12,
    rows: [{ cardId: "x", steps: Array(12).fill(false) }] });
  expect(sequencerRowLength(legacy, legacy.rows[0])).toBe(12);
});

function card(overrides: Partial<StoredSoundThing>): StoredSoundThing {
  return {
    id: "card", sourceId: "src", sourceName: "tone.wav", duration: 1, waveform: [0.5],
    position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: false,
    sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1, ...overrides,
  };
}

test("sequencer card and rack groove persist at format 51 and round-trip", async () => {
  const wav = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
  const source: AudioSourceRecord = {
    id: "src", name: "tone.wav", mimeType: "audio/wav", size: wav.byteLength,
    blob: new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" }), duration: 1, waveform: [0.5],
  };
  const rack = card({
    id: "rack-1", mode: "drumRack",
    rack: normalizeDrumRack({
      mode: "manual", sensitivity: 60, bpm: 120, beatDivision: 1, regions: 4, pads: [],
      slices: { 0: { start: 0, end: 0.5, volumeDb: 0, choke: 0 } },
      sequence: toggleRackStep(undefined, 0, 0),
    }, 0, 1, 1),
  });
  const sequencer = card({
    id: "seq-1", sourceId: "", sourceName: "Sequencer 1", mode: "sequencer",
    sequencer: addSequencerRow({ rows: [], length: 16 }, "rack-1"),
  });
  const file = await createProjectFile([rack, sequencer], [source], 165);
  const manifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await file.arrayBuffer()))["manifest.json"]));
  expect(manifest.version).toBe(106);
  const imported = await readProjectFile(new File([file], "project.soundthing"));
  expect(imported.soundThings.find((thing) => thing.id === "seq-1")?.sequencer?.rows[0].cardId).toBe("rack-1");
  expect(imported.soundThings.find((thing) => thing.id === "rack-1")?.rack?.sequence?.steps[0]).toEqual([0]);
  // Autosave normalization keeps both shapes.
  expect(normalizeStoredSoundThing(sequencer).sequencer?.rows).toHaveLength(1);
  expect(normalizeStoredSoundThing(rack).rack?.sequence?.steps[0]).toEqual([0]);
  // Without sequencer features the earliest format still wins.
  const plain = await createProjectFile([card({})], [source], 120);
  const plainManifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await plain.arrayBuffer()))["manifest.json"]));
  expect(plainManifest.version).toBeLessThan(107);
});

test("DJ sync persists on groove/sequencer/pattern at format 52", async () => {
  const groove = { ...toggleRackStep(undefined, 0, 0)!, djSync: { quantize: "bar" as const } };
  expect(normalizeRackSequence(groove)?.djSync).toEqual({ quantize: "bar" });
  expect(toggleRackStep(groove, 4, 1)?.djSync).toEqual({ quantize: "bar" });
  expect(resizeRackPadSequence(groove, 0, 8)?.djSync).toEqual({ quantize: "bar" });
  expect(isRackSequence(groove)).toBe(true);
  expect(isRackSequence({ ...groove, djSync: { quantize: "nope" } })).toBe(false);
  const seq = { rows: [], length: 16, djSync: { quantize: "beat" as const } };
  expect(normalizeSequencerSettings(seq).djSync).toEqual({ quantize: "beat" });
  expect(resizeSequencer(seq, 8).djSync).toEqual({ quantize: "beat" });
  expect(isSequencerSettings(seq)).toBe(true);
  const wav = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
  const src: AudioSourceRecord = { id: "src", name: "tone.wav", mimeType: "audio/wav",
    size: wav.byteLength, blob: new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" }),
    duration: 1, waveform: [0.5] };
  const pattern = card({ id: "pat-1", sourceId: "", sourceName: "Pattern 1", mode: "pattern",
    pattern: { columns: [{ cells: [{ cardId: null, beats: 4 }], lengthBeats: 4 }], djSync: { quantize: "bar" } } });
  const file = await createProjectFile([pattern], [src], 165);
  const manifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await file.arrayBuffer()))["manifest.json"]));
  expect(manifest.version).toBe(106);
  const imported = await readProjectFile(new File([file], "project.soundthing"));
  expect(imported.soundThings[0].pattern?.djSync).toEqual({ quantize: "bar" });
});

test("paint setters set steps idempotently and 64-step sequences validate", () => {
  let groove = setRackStep(undefined, 0, 0, true);
  groove = setRackStep(groove, 1, 0, true);
  expect(setRackStep(groove, 1, 0, true)).toBe(groove);
  expect(setRackStep(groove, 0, 0, false)?.steps[0]).toEqual([]);
  const long = resizeRackPadSequence(groove, 0, 64);
  expect(long?.length).toBe(64);
  expect(rackPadLength(long, 0)).toBe(64);
  expect(isRackSequence(long)).toBe(true);
  let settings = addSequencerRow({ rows: [], length: 64 }, "rack-1");
  settings = setSequencerStep(settings, 0, 63, true);
  expect(settings.rows[0].steps[63]).toBe(true);
  expect(setSequencerStep(settings, 0, 63, true)).toBe(settings);
  expect(isSequencerSettings(settings)).toBe(true);
  expect(normalizeSequencerSettings(settings).length).toBe(64);
});

test("effect rows gate/toggle/lock: paint values, resize tiles locks, normalize clamps", () => {
  let settings = addSequencerRow({ rows: [], length: 16 }, "delay-1", { mode: "gate", parameter: "mix" });
  expect(settings.rows[0].effect).toEqual({ mode: "gate", parameter: "mix" });
  settings = updateSequencerEffectRow(settings, 0, { mode: "lock", lockValue: 40 });
  settings = setSequencerStep(settings, 0, 2, true);
  expect(settings.rows[0].effect?.locks?.[2]).toBe(40);
  settings = updateSequencerEffectRow(settings, 0, { lockValue: 90 });
  settings = setSequencerStep(settings, 0, 6, true);
  expect(settings.rows[0].effect?.locks?.[6]).toBe(90);
  expect(settings.rows[0].effect?.locks?.[2]).toBe(40); // per-step values stick
  settings = setSequencerStep(settings, 0, 2, false);
  expect(settings.rows[0].effect?.locks?.[2]).toBeNull();
  expect(isSequencerSettings(settings)).toBe(true);
  const long = resizeSequencer(settings, 32);
  expect(long.rows[0].effect?.locks?.[22]).toBe(90); // tiled
  expect(normalizeSequencerSettings({ length: 16, rows: [{ cardId: "x", steps: [],
    effect: { mode: "lock", parameter: "nope", lockValue: 140, locks: [150, -5] } }] }).rows[0].effect)
    .toEqual({ mode: "lock", lockValue: 100, locks: [100, 0, ...Array(14).fill(null)] });
  expect(isSequencerSettings({ length: 16, rows: [{ cardId: "x", steps: Array(16).fill(false),
    effect: { mode: "tape" } }] })).toBe(false);
});

test("applyEffectLock maps normalized positions and un-bypasses", () => {
  expect(defaultEffectParameter(defaultDelay)).toBe("mix");
  expect(defaultEffectParameter(defaultFilter)).toBe("cutoff");
  expect(lockParameterValue("mix", 25)).toBe(25);
  expect(lockParameterValue("cutoff", 50)).toBeCloseTo(Math.sqrt(20 * 20_000));
  const locked = applyEffectLock({ ...defaultDelay, bypass: true }, "mix", 80);
  expect(locked).toMatchObject({ type: "delay", mix: 80, bypass: false });
  const filtered = applyEffectLock(defaultFilter, "cutoff", 0);
  expect(filtered).toMatchObject({ cutoff: 20, bypass: false });
  // Saved settings are never mutated by a lock.
  expect(defaultDelay.mix).toBe(30);
});

test("effect sequencer rows persist at format 63 and are rejected below it", async () => {
  const wav = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
  const source: AudioSourceRecord = { id: "src", name: "tone.wav", mimeType: "audio/wav",
    size: wav.byteLength, blob: new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" }),
    duration: 1, waveform: [0.5] };
  const sequencer = card({ id: "seq-1", sourceId: "", sourceName: "Sequencer 1", mode: "sequencer",
    sequencer: { length: 16, rows: [{ cardId: "delay-1",
      steps: Array.from({ length: 16 }, (_, step) => step % 4 === 2),
      effect: { mode: "lock", parameter: "mix", lockValue: 90,
        locks: Array.from({ length: 16 }, (_, step) => step % 4 === 2 ? 90 : null) } }] } });
  const routing = { filters: [], delays: [{ id: "delay-1", name: "Delay 1",
    position: { x: 0, y: 0 }, settings: defaultDelay }],
    routes: [{ soundId: "card", filterId: "delay-1" }] };
  const file = await createProjectFile([card({}), sequencer], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(106);
  const imported = await readProjectFile(new File([file], "project.soundthing"));
  expect(imported.soundThings.find((thing) => thing.id === "seq-1")?.sequencer?.rows[0].effect)
    .toMatchObject({ mode: "lock", parameter: "mix" });
});
