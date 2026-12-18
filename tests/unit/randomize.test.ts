import { expect, test } from "vitest";
import { randomizedCard, randomizeEffect, randomizeRackKnobs, randomizeRackPads } from "../../src/audio/randomize";
import { makePad, rackSlices, type DrumRackSettings } from "../../src/audio/drumRack";
import { defaultDelay, defaultFilter, filterTypes } from "../../src/audio/routing";
import { defaultEq } from "../../src/audio/eq";
import { defaultLfo } from "../../src/audio/modulation";
import { isDynamicsSettings } from "../../src/audio/dynamics";
import { isEqSettings } from "../../src/audio/eq";
import { isStoredModulator } from "../../src/audio/modulation";

// Deterministic rng so rolls are reproducible.
function seeded(seed = 42) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const rack: DrumRackSettings = {
  mode: "manual", sensitivity: 60, bpm: 120, beatDivision: 1, regions: 4,
  pads: [0, 0.5, 1, 1.5].map(makePad),
  samples: { 5: { sourceId: "kick", name: "kick.wav", start: 0, end: 0.4, volumeDb: 0, choke: 1 } },
  sequence: { length: 16, steps: [[0], [], [5], [], [1], [], [], [], [], [], [], [], [], [], [], []] },
};

test("effect rolls stay valid and unbypass, keeping type and custom impulse", () => {
  for (const settings of [defaultFilter, defaultDelay, defaultEq,
    { type: "distortion", drive: 12, tone: 8000, output: -6, mix: 100, bypass: true } as const,
    { type: "reverb", impulse: { sourceId: "hall", name: "hall.wav", start: 0, end: 2 },
      decay: 100, preDelayMs: 0, mix: 30, bypass: true } as const]) {
    const rolled = randomizeEffect(settings, seeded());
    // Filter type rolls within the filter family; other types stay.
    if ((filterTypes as readonly string[]).includes(settings.type)) expect(filterTypes).toContain(rolled.type);
    else expect(rolled.type).toBe(settings.type);
    expect(rolled.bypass).toBe(false);
    if (rolled.type === "eq") expect(isEqSettings(rolled)).toBe(true);
    if (rolled.type === "distortion") expect(isDynamicsSettings(rolled)).toBe(true);
    if (rolled.type === "reverb") expect(rolled.impulse).toEqual(settings.type === "reverb" ? settings.impulse : undefined);
    expect(rolled).not.toEqual(settings);
  }
});

test("modulator, pattern and sequencer rolls stay in musical ranges", () => {
  const lfo = randomizedCard({ sourceId: "", duration: 0, sampleStart: 0, sampleEnd: 0,
    loopStart: 0, loopEnd: 0, playbackRate: 1, volumeDb: -6, loop: false,
    modulator: { ...defaultLfo, bypass: true } }, seeded());
  expect(isStoredModulator({ id: "lfo", name: "LFO", position: { x: 0, y: 0 },
    settings: lfo.modulator })).toBe(true);

  const sequencer = randomizedCard({ sourceId: "", duration: 0, sampleStart: 0, sampleEnd: 0,
    loopStart: 0, loopEnd: 0, playbackRate: 1, volumeDb: -6, loop: false,
    sequencer: { length: 16, rows: [{ cardId: "a", steps: Array(16).fill(false), muted: true }] } },
    seeded());
  expect(sequencer.sequencer!.rows[0].muted).toBeUndefined();
  expect(sequencer.sequencer!.rows[0].steps).toHaveLength(sequencer.sequencer!.length);
  expect(sequencer.sequencer!.rows[0].steps.some(Boolean)).toBe(true);

  const pattern = randomizedCard({ sourceId: "", duration: 0, sampleStart: 0, sampleEnd: 0,
    loopStart: 0, loopEnd: 0, playbackRate: 1, volumeDb: -6, loop: false,
    pattern: { columns: [{ lengthBeats: 8, stopped: true,
      cells: [{ cardId: "a", beats: 4 }, { cardId: null, beats: 4 }] }] } }, seeded());
  expect(pattern.pattern!.columns[0].stopped).toBeUndefined();
  expect(pattern.pattern!.columns[0].cells.map((cell) => cell.cardId)).toEqual(["a", null]);
});

test("sample roll keeps a synced loop's region and rate, rolls the rest", () => {
  const card = { sourceId: "loop", duration: 4, sampleStart: 0.5, sampleEnd: 2.5,
    loopStart: 0.5, loopEnd: 2.5, playbackRate: 1, volumeDb: -6, loop: true,
    tempo: { originalBpm: 120, sync: "repitch" as const, quantize: "bar" as const } };
  const rolled = randomizedCard(card, seeded());
  expect(rolled.sampleStart).toBe(0.5);
  expect(rolled.sampleEnd).toBe(2.5);
  expect(rolled.playbackRate).toBe(1);
  expect(rolled.volumeDb).toBeGreaterThanOrEqual(-16);
  expect(rolled.volumeDb).toBeLessThanOrEqual(-4);

  const free = randomizedCard({ ...card, tempo: undefined }, seeded());
  expect(free.sampleEnd! - free.sampleStart!).toBeGreaterThan(0);
  expect(free.sampleStart).toBeGreaterThanOrEqual(0);
  expect(free.sampleEnd).toBeLessThanOrEqual(4);
  expect(free.loopStart).toBe(free.sampleStart);
  expect(free.loopEnd).toBe(free.sampleEnd);
});

test("rack knobs roll pad voice settings without moving slices", () => {
  const rolled = randomizeRackKnobs(rack, 2, seeded());
  const before = rackSlices(rack, 2);
  const after = rackSlices(rolled, 2);
  expect(Object.keys(after)).toEqual(Object.keys(before));
  for (const slot of Object.keys(before)) {
    expect(after[Number(slot)].start).toBe(before[Number(slot)].start);
    expect(after[Number(slot)].end).toBe(before[Number(slot)].end);
    expect(after[Number(slot)].volumeDb).toBeGreaterThanOrEqual(-14);
    expect(after[Number(slot)].volumeDb).toBeLessThanOrEqual(2);
    expect(after[Number(slot)].envelope).toBeDefined();
  }
  expect(rolled.samples![5].sourceId).toBe("kick");
  expect(rolled.samples![5].choke).toBe(1);
  expect(rolled).not.toEqual(rack);
});

test("rack pads shuffle occupied slots only and the groove follows sounds", () => {
  const rolled = randomizeRackPads(rack, 2, seeded());
  const before = rackSlices(rack, 2);
  const after = rackSlices(rolled, 2);
  // Same sounds, same occupied slots (0-3 slices + sample on 5).
  const occupied = (r: DrumRackSettings) => [...new Set([...Object.keys(rackSlices(r, 2)),
    ...Object.keys(r.samples ?? {})])].sort();
  expect(occupied(rolled)).toEqual(occupied(rack));
  expect(Object.values(after).map((slice) => slice.start).sort((a, b) => a - b))
    .toEqual(Object.values(before).map((slice) => slice.start).sort((a, b) => a - b));
  // At least half the sounds moved.
  const moved = Object.keys(before).filter((slot) =>
    after[Number(slot)]?.start !== before[Number(slot)].start).length;
  expect(moved).toBeGreaterThanOrEqual(2);
  // The kick sample moved or stayed as a unit with its choke group.
  const kickSlot = Object.entries(rolled.samples!).find(([, sample]) => sample.sourceId === "kick")![0];
  expect([0, 1, 2, 3, 5]).toContain(Number(kickSlot));
  // Groove step that triggered the kick (step 2, pad 5) now triggers its new pad.
  expect(rolled.sequence!.steps[2]).toEqual([Number(kickSlot)]);
});
