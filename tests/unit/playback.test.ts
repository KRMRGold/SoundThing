import { expect, test } from "vitest";
import { fadeGain, fadeCurves, planPlayback, playheadAt } from "../../src/audio/playback";

const region = { sampleStart: 1.25, sampleEnd: 2.25 };

test("one-shot resume plans a duration measured in source seconds", () => {
  expect(planPlayback({ ...region, loop: false }, 1.75)).toEqual({ offset: 1.75, sourceDuration: 0.5 });
  expect(planPlayback({ ...region, loop: false }, 2.25)).toEqual({ offset: 1.25, sourceDuration: 1 });
});

test("loop resume has no fixed duration and ignores offsets outside the region", () => {
  expect(planPlayback({ ...region, loop: true }, 0.5)).toEqual({ offset: 1.25, sourceDuration: undefined });
  expect(planPlayback({ ...region, loop: true }, 2)).toEqual({ offset: 2, sourceDuration: undefined });
});

test("the playhead accounts for rate, clamps one-shots and wraps across multiple loops", () => {
  const settings = { ...region, loop: false, playbackRate: 2 };
  expect(playheadAt(settings, 1.5, -0.5)).toBe(1.5);
  expect(playheadAt(settings, 1.5, 0.25)).toBe(2);
  expect(playheadAt(settings, 1.5, 1.25)).toBe(2.25);
  expect(playheadAt({ ...settings, loop: true }, 1.5, 0.375)).toBe(1.25);
  expect(playheadAt({ ...settings, loop: true }, 1.5, 1.25)).toBe(2);
});


test("fade shapes are bounded and use their expected midpoint and endpoints", () => {
  for (const shape of fadeCurves) {
    expect(fadeGain(0, shape)).toBe(0);
    expect(fadeGain(1, shape)).toBe(1);
  }
  expect(fadeGain(0.5, "linear")).toBe(0.5);
  expect(fadeGain(0.5, "slow")).toBe(0.25);
  expect(fadeGain(0.5, "fast")).toBe(0.75);
  expect(fadeGain(0.5)).toBeCloseTo(0.5);
});

test("reverse playback starts at End, runs back to Start, wraps loops", () => {
  const reversed = { ...region, loop: false, reversePlayback: true };
  expect(planPlayback(reversed)).toEqual({ offset: 2.25, sourceDuration: 1 });
  expect(planPlayback(reversed, 1.75)).toEqual({ offset: 1.75, sourceDuration: 0.5 });
  expect(planPlayback(reversed, 1.25)).toEqual({ offset: 2.25, sourceDuration: 1 });
  const settings = { ...reversed, playbackRate: 1 };
  expect(playheadAt(settings, 2.25, 0.25)).toBe(2);
  expect(playheadAt(settings, 2.25, 2)).toBe(1.25);
  expect(playheadAt({ ...settings, loop: true }, 2.25, 1.25)).toBe(2);
});
