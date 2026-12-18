import { expect, test } from "vitest";
import { fixtureSampleRate, makeClickWav, makeToneWav } from "../fixtures/audio";
import { joinWithSilence, rebaseAudioParts, renderDrawnAudio, renderNormalizedAudio, splitSequenceForSilence } from "../../src/audio/sampleEditing";

test("writes deterministic mono PCM tone data with the expected length", () => {
  const options = { sampleRate: 24_000, segments: [{ freq: 440, seconds: 0.1 }, { freq: 880, seconds: 0.2 }] };
  const wav = makeToneWav(options);
  const view = new DataView(wav.buffer);

  expect(new TextDecoder().decode(wav.subarray(0, 4))).toBe("RIFF");
  expect(view.getUint16(22, true)).toBe(1);
  expect(view.getUint32(24, true)).toBe(24_000);
  expect(view.getUint32(40, true)).toBe(24_000 * 0.3 * 2);
  expect(wav).toEqual(makeToneWav(options));
});

test("writes impulses at the specified sample positions", () => {
  const wav = makeClickWav({ clicksAtSeconds: [0, 0.005, 0.01], seconds: 0.02, sampleRate: 24_000 });
  const view = new DataView(wav.buffer);
  const impulses: number[] = [];
  for (let i = 0; i < 480; i += 1) {
    if (view.getInt16(44 + i * 2, true) !== 0) impulses.push(i);
  }
  expect(impulses).toEqual([0, 120, 240]);
});

test("adds silence at either edge of a clip without shortening its audio", () => {
  const clip = { sourceId: "tone", name: "Tone", start: 1, end: 3 };
  const gap = { sourceId: "gap", name: "Gap", start: 0, end: 0.25 };
  const parts = [clip];
  const left = splitSequenceForSilence(parts, 0);
  const right = splitSequenceForSilence(parts, 2);
  expect(joinWithSilence(left.parts, left.after, gap, true)).toEqual([gap, { ...clip, fadeIn: true }]);
  expect(joinWithSilence(right.parts, right.after, gap, true)).toEqual([{ ...clip, fadeOut: true }, gap]);
});

test("keeps clip names and positions after trimming or reversing a combined sound", () => {
  const parts = [
    { sourceId: "a", name: "First", start: 1, end: 3, fadeOut: true },
    { sourceId: "b", name: "Second", start: 3, end: 4 },
  ];
  expect(rebaseAudioParts(parts, "reversed", 0, 3, true)).toEqual([
    { sourceId: "reversed", name: "Second", start: 0, end: 1 },
    { sourceId: "reversed", name: "First", start: 1, end: 3 },
  ]);
  expect(rebaseAudioParts(parts, "trimmed", 1.5, 1, false)).toEqual([
    { sourceId: "trimmed", name: "First", start: 0, end: 0.5 },
    { sourceId: "trimmed", name: "Second", start: 0.5, end: 1 },
  ]);
});

test("uses the Chromium fixture rate by default and preserves exact frame counts", () => {
  const wav = makeToneWav({ segments: [{ freq: 440, seconds: 4 }] });
  const view = new DataView(wav.buffer);
  expect(view.getUint32(24, true)).toBe(fixtureSampleRate);
  expect(view.getUint32(40, true)).toBe(fixtureSampleRate * 4 * 2);
});


test("gap edits preserve selection and loop boundaries", async () => {
  const { rangeAfterGap } = await import("../../src/audio/sampleEditing");
  const at = (position: number) => rangeAfterGap(1, 3, position, 0.25, 44100);
  expect(at(0.5)).toEqual({ start: 1.25, end: 3.25 });
  expect(at(1)).toEqual({ start: 1, end: 3.25 });
  expect(at(2)).toEqual({ start: 1, end: 3.25 });
  expect(at(3)).toEqual({ start: 1, end: 3.25 });
  expect(at(3.5)).toEqual({ start: 1, end: 3 });
});

test("peak normalization shares one stereo gain and preserves the original source and frames outside the selection", async () => {
  const channels = [new Float32Array([0.75, 0.125, -0.25, 0.375]), new Float32Array([-0.5, 0.0625, -0.125, 0.625])];
  const audio = {
    duration: 4 / 48_000, sampleRate: 48_000, length: 4, numberOfChannels: 2,
    getChannelData: (index: number) => channels[index],
  } as AudioBuffer;
  const output = renderNormalizedAudio(audio, 1 / 48_000, 3 / 48_000)!;
  const frames = new DataView(await output.arrayBuffer());
  const peak = 10 ** (-1 / 20);
  expect(frames.getUint16(22, true)).toBe(2);
  expect(frames.getUint32(40, true)).toBe(4 * 2 * 4);
  const decoded = Array.from({ length: 8 }, (_, index) => frames.getFloat32(44 + index * 4, true));
  expect(decoded).toEqual([0.75, -0.5, expect.closeTo(peak / 2, 6), expect.closeTo(peak / 4, 6),
    expect.closeTo(-peak, 6), expect.closeTo(-peak / 2, 6), 0.375, 0.625]);
  expect([...channels[0]]).toEqual([0.75, 0.125, -0.25, 0.375]);

  const pad = renderNormalizedAudio(audio, 2 / 48_000, audio.duration, 2 / 48_000, audio.duration)!;
  expect(new DataView(await pad.arrayBuffer()).getUint32(40, true)).toBe(2 * 2 * 4);
  expect(renderNormalizedAudio({ ...audio, getChannelData: () => new Float32Array(4) }, 0, audio.duration)).toBeNull();
});

test("drawn stroke replaces samples between its points and leaves the rest intact", async () => {
  const channels = [new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5]), new Float32Array([-0.1, -0.2, -0.3, -0.4, -0.5])];
  const audio = {
    duration: 5 / 48_000, sampleRate: 48_000, length: 5, numberOfChannels: 2,
    getChannelData: (index: number) => channels[index],
  } as AudioBuffer;
  const output = renderDrawnAudio(audio, [
    { time: 1 / 48_000, value: 1 }, { time: 3 / 48_000, value: -1 },
  ]);
  const frames = new DataView(await output.arrayBuffer());
  const sample = (frame: number, channel: number) => frames.getFloat32(44 + (frame * 2 + channel) * 4, true);
  expect(sample(0, 0)).toBeCloseTo(0.1);
  expect(sample(1, 0)).toBeCloseTo(1);
  expect(sample(2, 1)).toBeCloseTo(0);
  expect(sample(3, 0)).toBeCloseTo(-1);
  expect(sample(4, 1)).toBeCloseTo(-0.5);
});
