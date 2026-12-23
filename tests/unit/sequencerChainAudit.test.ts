import { describe, expect, it } from "vitest";
import { advanceSequencerStep, isSequencerSettings } from "../../src/audio/sequencer";
import { expandPatternColumn, isPatternSettings, normalizePatternSettings } from "../../src/audio/patternCard";
import { randomizePattern, randomizeSequencer } from "../../src/audio/randomize";
import { applyMorphCardState } from "../../src/cardParameters";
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

describe("sequencer/chain audit fixes", () => {
  it("polymeter rows keep phase past the longest row's wrap", () => {
    let step = 0;
    const row16: number[] = [];
    for (let tick = 0; tick < 48; tick++) {
      row16.push(step % 16);
      step = advanceSequencerStep(step);
    }
    // 24-row wraps at tick 24; the 16-row must continue 8,9,... not jump.
    expect(row16.slice(22, 30)).toEqual([6, 7, 8, 9, 10, 11, 12, 13]);
    expect(row16[32]).toBe(0);
  });

  it("randomize keeps polymeter row lengths and stays valid", () => {
    const settings = { length: 24, rows: [
      { cardId: "a", length: 24, steps: steps(24, [0]),
        velocities: Array(24).fill(0.5), roll: [{ step: 0, midi: 60, length: 2 }] },
      { cardId: "b", length: 12, steps: steps(12, [0]),
        effect: { mode: "lock" as const, lockValue: 50, locks: Array(12).fill(null) } },
    ] };
    const rolled = randomizeSequencer(settings, () => 0.42);
    expect(rolled.rows.map((row) => row.steps.length)).toEqual([24, 12]);
    expect(rolled.rows[0].roll).toBeUndefined();
    expect(rolled.rows[0].velocities).toBeUndefined();
    expect(isSequencerSettings(rolled)).toBe(true);
  });

  it("morph steps keep per-row lengths and stay valid", () => {
    const data = { sequencer: { length: 24, rows: [
      { cardId: "a", length: 24, steps: steps(24, [0]), roll: [{ step: 0, midi: 60, length: 2 }] },
      { cardId: "b", length: 12, steps: steps(12, [0]),
        effect: { mode: "lock", lockValue: 50, locks: Array(12).fill(null) } },
    ] } } as never;
    const next = applyMorphCardState(data,
      { params: {}, steps: [steps(24, [1]), steps(12, [2])] }, true) as never as
      { sequencer: { rows: { steps: boolean[]; roll?: unknown;
        effect?: { locks?: (number | null)[] } }[] } };
    expect(next.sequencer.rows.map((row) => row.steps.length)).toEqual([24, 12]);
    expect(next.sequencer.rows[0].roll).toBeUndefined();
    expect(next.sequencer.rows[1].effect?.locks?.[2]).toBe(50);
    expect(isSequencerSettings(next.sequencer)).toBe(true);
  });

  it("chain randomize never leaves invalid repeats", () => {
    const rolled = randomizePattern({ columns: [{ lengthBeats: 8,
      cells: [{ cardId: "a", beats: 8, repeats: 16 }] }] }, () => 0);
    expect(isPatternSettings(rolled)).toBe(true);
  });

  it("full lane honors Total; clip selection loops its own sum", () => {
    const column = { lengthBeats: 8,
      cells: [{ cardId: "a", beats: 4 }, { cardId: "b", beats: 4 }] };
    expect(expandPatternColumn(column).reduce((sum, seg) => sum + seg.beats, 0)).toBe(8);
    expect(expandPatternColumn({ ...column, lengthBeats: 2 })[0].beats).toBe(2);
    expect(expandPatternColumn(column, false, false, { start: 0, end: 0 }))
      .toEqual([{ cellIndex: 0, cardId: "a", beats: 4, startBeats: 0 }]);
  });

  it("stale chain range clamps to the steps that exist", () => {
    const normalized = normalizePatternSettings({ rangeStart: 1, rangeEnd: 2,
      playheadStep: 2, columns: [{ lengthBeats: 2,
        cells: [{ cardId: "a", beats: 1 }, { cardId: "b", beats: 1 }] }] });
    expect(normalized.rangeEnd).toBeLessThanOrEqual(1);
    expect(normalized.playheadStep ?? 0).toBeLessThanOrEqual(1);
  });

  it("fast export honors chain Total, playhead, swing and one-shots", () => {
    const sound = node("s1", { sourceId: "a", loop: false });
    const total = node("chain", { pattern: { columns: [{ lengthBeats: 8,
      cells: [{ cardId: "s1", beats: 1 }] }] } });
    const plan = planOfflineEvents([sound, total], 4, 120, bufferFor, false);
    expect(plan.events).toHaveLength(1); // 8-beat lane: once + silence
    expect(plan.events[0].loop).toBe(false);

    const other = node("s2", { sourceId: "a" });
    const playhead = node("chain2", { pattern: { playheadStep: 1, columns: [
      { lengthBeats: 2, cells: [{ cardId: "s1", beats: 1 }, { cardId: "s2", beats: 1 }] }] } });
    const started = planOfflineEvents([sound, other, playhead], 1, 120, bufferFor, false);
    expect(started.events.map((event) => event.cardId)).toEqual(["s2", "s1"]);

    const swing = node("chain3", { pattern: { swing: 50, columns: [
      { lengthBeats: 8, cells: [{ cardId: "s1", beats: 4 }, { cardId: "s2", beats: 4 }] }] } });
    const swung = planOfflineEvents([sound, other, swing], 4, 120, bufferFor, false);
    // Live: first 4-beat segment stretches by 50% -> second at 3s.
    expect(swung.events[1].time).toBeCloseTo(3, 5);
  });

  it("fast export blocks rack chain steps and sequencer groove rows", () => {
    const rack = node("rack", { sourceId: "a", rack: { mode: "region", sensitivity: 60,
      bpm: 120, beatDivision: 1, regions: 1, pads: [{ start: 0, volumeDb: 0, choke: 0 }],
      sequence: { length: 16, steps: Array.from({ length: 16 }, (_, i) => i === 0 ? [0] : []) } } });
    const chain = node("chain", { pattern: { columns: [{ lengthBeats: 4,
      cells: [{ cardId: "rack", beats: 4 }] }] } });
    expect(planOfflineEvents([rack, chain], 2, 120, bufferFor, false).blockers)
      .toContain("Chain steps into Chain/Sequencer/Device/Synth/rack");
    const seq = node("seq", { sequencer: { length: 16,
      rows: [{ cardId: "rack", steps: steps(16, [0]) }] } });
    expect(planOfflineEvents([rack, seq], 2, 120, bufferFor, false).blockers)
      .toContain("Sequencer rack-groove rows");
  });

  it("fast export groove+tightness matches live, roll swings", () => {
    const sound = node("s1", { sourceId: "a", instrument: { rootNote: 60 } });
    const seq = node("seq", { sequencer: { length: 16,
      timing: { tightness: 100, swing: 75 },
      groove: { amount: 1, offsets: Array(16).fill(0.4) },
      rows: [{ cardId: "s1", steps: steps(16, [0]) },
        { cardId: "s1", steps: steps(16), roll: [{ step: 1, midi: 60, length: 1 }] }] } });
    const plan = planOfflineEvents([sound, seq], 2, 120, bufferFor, false);
    const times = plan.events.map((event) => event.time).sort((a, b) => a - b);
    expect(times[0]).toBeCloseTo(0, 5); // tightness removes groove
    expect(times[1]).toBeCloseTo(0.125 * 1.75, 5); // roll note swung
    // Sound rows release at the next tick like live.
    expect(plan.events.find((event) => event.time === 0)?.duration).toBeCloseTo(0.125, 5);
  });
});
