import { expect, test } from "vitest";
import { alignBeatOffset, beatOffset, bpmFromLoopLength, playbackBpmsMatch, tapTempoBpm, TempoClock } from "../../src/audio/tempo";

test("derives source BPM from whole beats or 4/4 bars", () => {
  expect(bpmFromLoopLength(2.4, 4, "beats")).toBe(100);
  expect(bpmFromLoopLength(2.4, 1, "bars")).toBe(100);
  expect(bpmFromLoopLength(1.3, 3, "beats")).toBeCloseTo(180 / 1.3, 8);
  expect(bpmFromLoopLength(0.6, 4, "beats")).toBe(400);
  expect(bpmFromLoopLength(12, 1, "bars")).toBe(20);
  expect(bpmFromLoopLength(0, 4, "beats")).toBeUndefined();
  expect(bpmFromLoopLength(2.4, 1.5, "beats")).toBeUndefined();
  expect(bpmFromLoopLength(2.4, 0, "bars")).toBeUndefined();
  expect(bpmFromLoopLength(2.4, 5, "bars")).toBeUndefined();
});

test("beat alignment wraps the saved offset and leaves an already aligned beat alone", () => {
  expect(alignBeatOffset(0, 4.3, 3.1)).toBe(0.2);
  expect(alignBeatOffset(0.4, 4.3, 3.1)).toBe(-0.4);
  expect(alignBeatOffset(-0.4, 7.9, 2.2)).toBe(0.3);
  expect(alignBeatOffset(0.5, 4.125, 2.125)).toBe(0.5);
  expect(playbackBpmsMatch(120, 119.999999)).toBe(true);
  expect(playbackBpmsMatch(120, 119.99)).toBe(false);
});

test("quantizes against a shared grid and computes the source offset on the joined beat", () => {
  const clock = new TempoClock(90);
  expect(clock.launch(1, "bar")).toEqual({ time: 1, beat: 0 });
  const beat = clock.launch(1.33, "beat");
  expect(beat.beat).toBe(1);
  expect(beat.time).toBeCloseTo(1 + 2 / 3);
  expect(beatOffset(beat.beat, 120, 2)).toBe(0.5);
  expect(clock.launch(1.4, "none").beat).toBeCloseTo(0.6);
  expect(clock.launch(1.4, "bar").time).toBeCloseTo(1 + 8 / 3);
  expect(beatOffset(128, 120, 2)).toBe(0);
});

test("changing tempo preserves current beat and retimes future beat and bar starts", () => {
  const clock = new TempoClock(120);
  clock.launch(1, "none");
  const queuedBar = clock.launch(1.2, "bar");
  expect(queuedBar).toEqual({ time: 3, beat: 4 });
  clock.change(90, 1.5);
  expect(clock.beatAt(1.5)).toBe(1);
  expect(clock.beatAt(3.5)).toBe(4);
  expect(clock.timeAt(queuedBar.beat)).toBe(3.5);
});


test("one-bar count-in precedes a quantized start and manual recording remains immediate by default", async () => {
  const { TempoClock, planLoopStart } = await import("../../src/audio/tempo");
  const clock = new TempoClock(120);
  clock.anchor(0);
  const planned = planLoopStart(clock, 0.1, 1, true);
  expect(planned.countInTimes).toEqual([2, 2.5, 3, 3.5]);
  expect(planned.time).toBe(4);
  expect(planned.beat).toBe(8);
  expect(planLoopStart(clock, 0.1, 0, false)).toEqual({ time: 0.1, beat: 0.2, countInTimes: [] });
});


test("two and four bar count-ins preserve the recording grid", async () => {
  const { TempoClock, planLoopStart } = await import("../../src/audio/tempo");
  for (const bars of [2, 4]) {
    const clock = new TempoClock(120); clock.anchor(0);
    const plan = planLoopStart(clock, 0.1, 1, bars);
    expect(plan.countInTimes).toHaveLength(bars * 4);
    expect(plan.time - plan.countInTimes[0]).toBe(bars * 2);
    expect(plan.beat % 4).toBe(0);
  }
});

test("tap tempo averages recent intervals, clamps, and rejects gaps", () => {
  expect(tapTempoBpm([])).toBeUndefined();
  expect(tapTempoBpm([1000])).toBeUndefined();
  expect(tapTempoBpm([0, 500, 1000, 1500])).toBe(120);
  expect(tapTempoBpm([0, 400, 900])).toBeCloseTo(133.3, 1);
  expect(tapTempoBpm([0, 100, 200])).toBe(400);
  expect(tapTempoBpm([0, 4000])).toBeUndefined();
  // Only the last 8 intervals count: early slow taps fall off.
  const taps = [0, 1000, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000];
  expect(tapTempoBpm(taps)).toBe(120);
});
