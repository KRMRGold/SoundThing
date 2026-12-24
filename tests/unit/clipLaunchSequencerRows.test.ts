import { describe, expect, it } from "vitest";
import {
  clearSequencerRow, invertSequencerRow, isRackSequence, isSequencerSettings, normalizeRackSequence,
  normalizeSequencerSettings,
  resizeSequencerRow, rotateSequencerRow, sequencerRowAudible, sequencerRowStepSounds,
  setSequencerStepMeta, toggleSequencerRowSolo, updateSequencerRowControl,
  type SequencerSettings,
} from "../../src/audio/sequencer";
import { planOfflineEvents } from "../../src/audio/offlineEvents";
import type { SoundThingNode } from "../../src/cardTypes";

const buffer = { duration: 2 } as unknown as AudioBuffer;
const bufferFor = () => buffer;
function node(id: string, data: Record<string, unknown>): SoundThingNode {
  return { id, position: { x: 0, y: 0 }, data: {
    sourceId: "", sourceName: id, duration: 2, waveform: [], playing: false, paused: false,
    sampleStart: 0, sampleEnd: 2, volumeDb: 0, loop: true, playbackRate: 1, ...data,
  } } as unknown as SoundThingNode;
}
const steps = (length: number, on: number[] = []) =>
  Array.from({ length }, (_, step) => on.includes(step));

describe("sequencer row solo/velocity/gate/odd lengths/chance", () => {
  it("any row length 1-256 normalizes, validates, and resizes alone", () => {
    const settings = normalizeSequencerSettings({ length: 16, rows: [
      { cardId: "a", length: 5, steps: steps(5, [0, 2]) },
      { cardId: "b", length: 7, steps: steps(7, [0]) },
    ] });
    expect(settings.length).toBe(7);
    expect(settings.rows.map((row) => row.steps.length)).toEqual([5, 7]);
    expect(isSequencerSettings(settings)).toBe(true);
    const resized = resizeSequencerRow(settings, 0, 3);
    expect(resized.rows.map((row) => row.steps.length)).toEqual([3, 7]);
    expect(resized.rows[0].steps).toEqual([true, false, true]);
    expect(isSequencerSettings(normalizeSequencerSettings(resized))).toBe(true);
    expect(isSequencerSettings({ length: 65, rows: [] })).toBe(true);
    expect(isSequencerSettings({ length: 257, rows: [] })).toBe(false);
    const long = resizeSequencerRow(settings, 0, 256);
    expect(long.rows[0].steps).toHaveLength(256);
    expect(long.rows[1].steps).toHaveLength(7);
    expect(isSequencerSettings(normalizeSequencerSettings(long))).toBe(true);
  });

  it("rack pads take long step lengths up to 256", () => {
    const groove = normalizeRackSequence({ length: 256,
      steps: Array.from({ length: 256 }, (_, step) => step === 255 ? [0] : []),
      padLengths: { 0: 256, 1: 128 } });
    expect(groove?.length).toBe(256);
    expect(groove?.steps[255]).toEqual([0]);
    expect(isRackSequence(groove)).toBe(true);
    expect(normalizeRackSequence(groove)).toEqual(groove);
  });

  it("solo silences non-solo rows; mute still wins", () => {
    let settings: SequencerSettings = { length: 16, rows: [
      { cardId: "a", steps: steps(16, [0]) },
      { cardId: "b", steps: steps(16, [0]) },
    ] };
    expect(settings.rows.map((row) => sequencerRowAudible(settings, row))).toEqual([true, true]);
    settings = toggleSequencerRowSolo(settings, 1);
    expect(settings.rows.map((row) => sequencerRowAudible(settings, row))).toEqual([false, true]);
    settings = { ...settings, rows: settings.rows.map((row, at) =>
      at === 1 ? { ...row, muted: true } : row) };
    expect(settings.rows.map((row) => sequencerRowAudible(settings, row))).toEqual([false, false]);
    expect(isSequencerSettings(normalizeSequencerSettings(settings))).toBe(true);
  });

  it("velocity/gate meta edits, clears at full, and survives resize", () => {
    let settings: SequencerSettings = { length: 16, rows: [
      { cardId: "a", steps: steps(16, [0, 4]) }] };
    settings = setSequencerStepMeta(settings, 0, 0, { velocity: 0.5, gate: 25 });
    expect(settings.rows[0].velocities?.[0]).toBe(0.5);
    expect(settings.rows[0].gates?.[0]).toBe(25);
    expect(isSequencerSettings(normalizeSequencerSettings(settings))).toBe(true);
    settings = resizeSequencerRow(settings, 0, 5);
    expect(settings.rows[0].gates).toHaveLength(5);
    settings = setSequencerStepMeta(settings, 0, 0, { velocity: 1, gate: 100 });
    expect(settings.rows[0].velocities).toBeUndefined();
    expect(settings.rows[0].gates).toBeUndefined();
  });

  it("rotate/clear/invert move steps with their feel", () => {
    let settings: SequencerSettings = { length: 4, rows: [
      { cardId: "a", length: 4, steps: steps(4, [0]),
        velocities: [0.5, null, null, null], gates: [25, null, null, null] }] };
    settings = rotateSequencerRow(settings, 0, 1);
    expect(settings.rows[0].steps).toEqual(steps(4, [1]));
    expect(settings.rows[0].velocities?.[1]).toBe(0.5);
    expect(settings.rows[0].gates?.[1]).toBe(25);
    settings = invertSequencerRow(settings, 0);
    expect(settings.rows[0].steps).toEqual(steps(4, [0, 2, 3]));
    settings = clearSequencerRow(settings, 0);
    expect(settings.rows[0].steps).toEqual(steps(4));
    expect(settings.rows[0].gates).toBeUndefined();
    expect(isSequencerSettings(normalizeSequencerSettings(settings))).toBe(true);
  });

  it("seeded Chance repeats; Every gates whole cycles", () => {
    const row = { cardId: "a", steps: steps(4, [0]), chance: 50, seed: 7 };
    const first = Array.from({ length: 16 }, (_, at) => sequencerRowStepSounds(row, at, 4));
    const again = Array.from({ length: 16 }, (_, at) => sequencerRowStepSounds(row, at, 4));
    expect(again).toEqual(first);
    expect(first.some(Boolean)).toBe(true);
    expect(first.some((sounds) => !sounds)).toBe(true);
    const every = { cardId: "a", steps: steps(4, [0]), every: 2 };
    expect([0, 4, 8, 12].map((at) => sequencerRowStepSounds(every, at, 4)))
      .toEqual([true, false, true, false]);
    let settings: SequencerSettings = { length: 16, rows: [{ cardId: "a", steps: steps(16, [0]) }] };
    settings = updateSequencerRowControl(settings, 0, "chance", 50);
    settings = updateSequencerRowControl(settings, 0, "every", 2);
    settings = updateSequencerRowControl(settings, 0, "seed", 7);
    expect(settings.rows[0]).toMatchObject({ chance: 50, every: 2, seed: 7 });
    expect(isSequencerSettings(normalizeSequencerSettings(settings))).toBe(true);
  });

  it("fast export honors solo, seeded chance/every, gate, odd length", () => {
    const sound = node("a", { sourceId: "a", instrument: { rootNote: 60 } });
    const other = node("b", { sourceId: "b", instrument: { rootNote: 60 } });
    const seq = node("seq", { sequencer: { length: 5, rows: [
      { cardId: "a", length: 5, steps: steps(5, [0]), solo: true,
        gates: [50, null, null, null, null], every: 2 },
      { cardId: "b", length: 5, steps: steps(5, [0]) },
    ] } });
    const plan = planOfflineEvents([sound, other, seq], 2, 120, bufferFor, false);
    expect(plan.blockers).toEqual([]);
    // Solo keeps b out; Every 2 sounds cycles 0 and 2 of the 5-step
    // row in 2s (steps 0 and 10); gate 50% of a 0.125s step.
    expect(plan.events).toHaveLength(2);
    expect(plan.events[1].time).toBeCloseTo(1.25);
    expect(plan.events[0].time).toBe(0);
    expect(plan.events[0].duration).toBeCloseTo(0.0625);
  });

  it("fast export falls back for unseeded Chance", () => {
    const sound = node("a", { sourceId: "a", instrument: { rootNote: 60 } });
    const seq = node("seq", { sequencer: { length: 16, rows: [
      { cardId: "a", steps: steps(16, [0]), chance: 50 }] } });
    const plan = planOfflineEvents([sound, seq], 2, 120, bufferFor, false);
    expect(plan.blockers).toContain("Sequencer unseeded Chance rows");
  });
});
