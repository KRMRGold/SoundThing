import { expect, test } from "vitest";
import { combinedWaveformRange, waveformRange } from "../../src/audio/waveform";

test("keeps signed sample peaks inside the requested span when using cached blocks", () => {
  const samples = new Float32Array(2101).fill(0.025);
  samples[21] = -1;
  samples[96] = 0.8;
  samples[793] = -0.75;
  samples[1270] = 0.5;
  samples[2004] = -0.55;
  samples[2100] = 0.95;
  const range = { min: 0, max: 0 };
  for (const [start, end] of [[0, samples.length], [95, 1340], [97, 1290], [1004, 2100], [65, 220], [2100, 2101], [255, 767], [256, 768]]) {
    waveformRange(samples, start, end, range);
    const visible = samples.subarray(start, end);
    expect(range).toEqual({ min: Math.min(...visible), max: Math.max(...visible) });
  }
});


test("one stereo envelope preserves peaks in both channels, including opposite phase", () => {
  const left = Float32Array.of(0.75, -0.25, 0.1);
  const right = Float32Array.of(-0.75, 0.25, 0.95);
  const range = { min: 0, max: 0 };
  combinedWaveformRange([left, right], 0, 2, range);
  expect(range).toEqual({ min: -0.75, max: 0.75 });
  combinedWaveformRange([left, right], 2, 3, range);
  expect(range.max).toBeCloseTo(0.95);
  expect(range.min).toBeCloseTo(0.1);
});

test("trim silence finds audible bounds with a guard and rejects tight or silent ranges", async () => {
  const { trimSilenceRange } = await import("../../src/audio/sampleEditing");
  const rate = 1000;
  const samples = new Float32Array(rate);
  samples.fill(0.5, 200, 600);
  const trimmed = trimSilenceRange([samples], rate, 0, 1);
  expect(trimmed!.start).toBeCloseTo(0.198, 3);
  expect(trimmed!.end).toBeCloseTo(0.602, 3);
  expect(trimSilenceRange([new Float32Array(rate)], rate, 0, 1)).toBeNull();
  expect(trimSilenceRange([samples], rate, 0.198, 0.602)).toBeNull();
});

test("effective waveform gain follows fade curves and chops at gate, per slice", async () => {
  const { waveformEnvelopeGain, hasWaveformEnvelope } = await import("../../src/audio/waveform");
  const envelopes = [
    { start: 0, end: 2, fades: { fadeIn: 1, fadeOut: 1, fadeInCurve: "linear" as const, fadeOutCurve: "linear" as const }, gateLength: 75 },
    { start: 2, end: 4, fades: { fadeOut: 2, fadeOutCurve: "linear" as const }, gateLength: 50 },
  ];
  expect(hasWaveformEnvelope(envelopes)).toBe(true);
  expect(waveformEnvelopeGain(envelopes, 0)).toBe(0);
  expect(waveformEnvelopeGain(envelopes, 0.5)).toBeCloseTo(0.5);
  expect(waveformEnvelopeGain(envelopes, 1.25)).toBeCloseTo(0.75);
  expect(waveformEnvelopeGain(envelopes, 1.5)).toBe(0); // gate chop at 75% of 2s
  expect(waveformEnvelopeGain(envelopes, 2.5)).toBeCloseTo(0.75);
  expect(waveformEnvelopeGain(envelopes, 3)).toBe(0); // second slice gate at 50%
  expect(waveformEnvelopeGain(envelopes, 5)).toBe(1); // outside regions untouched
  expect(hasWaveformEnvelope([{ start: 0, end: 1 }])).toBe(false);
});
