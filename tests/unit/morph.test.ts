import { expect, test } from "vitest";
import {
  blendMorphStates, defaultMorph, morphWeights, mutateMorphState,
  remapMorph, validMorph, type MorphSettings, type MorphState,
} from "../../src/audio/morph";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";

const state = (cutoff: number, mix?: number): MorphState => ({
  filter: { params: { cutoff, ...(mix !== undefined && { mix }) } },
});

test("XY weights are bilinear and corners recall exactly", () => {
  expect(morphWeights(0, 0)).toEqual([1, 0, 0, 0]);
  expect(morphWeights(100, 100)).toEqual([0, 0, 0, 1]);
  expect(morphWeights(50, 50)).toEqual([0.25, 0.25, 0.25, 0.25]);
  const states: MorphSettings["states"] = [state(0), state(100), state(40), state(80)];
  expect(blendMorphStates(states, 0, 0).filter.params.cutoff).toBe(0);
  expect(blendMorphStates(states, 100, 0).filter.params.cutoff).toBe(100);
  expect(blendMorphStates(states, 50, 50).filter.params.cutoff).toBe(55);
});

test("missing corners renormalize instead of dragging knobs to zero", () => {
  const states: MorphSettings["states"] = [state(20, 10), state(80), null, null];
  // Center of the pad with only A+B captured is the A/B midpoint.
  const blended = blendMorphStates(states, 50, 50);
  expect(blended.filter.params.cutoff).toBe(50);
  // Mix was only captured in A, so it holds A's value everywhere.
  expect(blended.filter.params.mix).toBe(10);
  expect(blendMorphStates([null, null, null, null], 50, 50)).toEqual({});
});

test("mutation is deterministic per seed + generation and amount 0 is identity", () => {
  const original: MorphState = {
    filter: { params: { cutoff: 50, resonance: 50 } },
    seq: { params: {}, steps: [[true, false, false, false, true, false, false, false,
      true, false, false, false, true, false, false, false]] },
    rack: { params: { level: 70 }, rackSteps: [[0], [], [1], [], [0], [], [1], []] },
  };
  const first = mutateMorphState(original, 80, 42, 1);
  expect(mutateMorphState(original, 80, 42, 1)).toEqual(first);
  expect(mutateMorphState(original, 80, 43, 1)).not.toEqual(first);
  expect(mutateMorphState(original, 80, 42, 2)).not.toEqual(first);
  expect(mutateMorphState(original, 0, 42, 1)).toEqual(original);
  // Downbeats are anchored; something actually changed at amount 80.
  expect(first.seq.steps![0][0]).toBe(true);
  expect(first.rack.rackSteps![0]).toEqual([0]);
  expect(first).not.toEqual(original);
  // Knob nudges stay bounded and in range.
  for (const card of Object.values(first)) {
    for (const position of Object.values(card.params)) {
      expect(position).toBeGreaterThanOrEqual(0);
      expect(position).toBeLessThanOrEqual(100);
    }
  }
});

test("morph settings validate strictly and remap captured ids", () => {
  const morph: MorphSettings = { ...defaultMorph,
    states: [state(10), null, null, state(90)], original: state(10) };
  expect(validMorph(morph)).toBe(true);
  expect(validMorph({ ...morph, x: 101 })).toBe(false);
  expect(validMorph({ ...morph, mutationSeed: -1 })).toBe(false);
  expect(validMorph({ ...morph, states: [state(10)] })).toBe(false);
  expect(validMorph({ ...morph,
    states: [{ filter: { params: { nope: 10 } } }, null, null, null] })).toBe(false);
  expect(validMorph({ ...morph,
    states: [{ seq: { params: {}, steps: [[true, "x"]] } }, null, null, null] })).toBe(false);
  const remapped = remapMorph(morph, (id) => `${id}-copy`);
  expect(Object.keys(remapped.states[0]!)).toEqual(["filter-copy"]);
  expect(Object.keys(remapped.original!)).toEqual(["filter-copy"]);
  const pruned = remapMorph(morph, (id) => id, new Set(["other"]));
  expect(pruned.states[0]).toEqual({});
});

test("morph projects save at format 86 and reject below it", async () => {
  const morph: MorphSettings = { ...defaultMorph,
    states: [state(10), state(90), null, null], original: state(10),
    mutationSeed: 42, mutationGeneration: 2 };
  const card: StoredSoundThing = {
    id: "morph-1", sourceId: "", sourceName: "Morph 1", duration: 0, waveform: [],
    position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: false,
    sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, mode: "empty", morph,
  };
  const file = await createProjectFile([card], [], 120);
  const restored = await readProjectFile(new File([file], "morph.soundthing"));
  expect(restored.soundThings[0].morph).toEqual(morph);
  // The same manifest relabeled format 85 must refuse the morph card.
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import("fflate");
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(86);
  manifest.version = 85;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  const downgraded = new File([zipSync(archive)], "old.soundthing");
  await expect(readProjectFile(downgraded)).rejects.toThrow(/format 86/);
});
