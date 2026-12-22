import { expect, test } from "vitest";
import {
  applySpectralEdits, freqToSpectralY, normalizeSpectralEdits,
  reverseSpectralEdits, shiftSpectralEdits, spectralYToFreq,
  validSpectralEdits, type SpectralEdit,
} from "../../src/audio/spectralEdit";

const rate = 48000;

function tone(freq: number, seconds: number, amplitude = 0.5) {
  const samples = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < samples.length; i++) {
    samples[i] = amplitude * Math.sin(2 * Math.PI * freq * i / rate);
  }
  return samples;
}

function rms(samples: Float32Array, from = 0, to = samples.length) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, to - from));
}

/** Goertzel magnitude at one frequency, as an amplitude estimate. */
function amplitudeAt(samples: Float32Array, freq: number, from = 0, to = samples.length) {
  let re = 0;
  let im = 0;
  for (let i = from; i < to; i++) {
    const angle = 2 * Math.PI * freq * i / rate;
    re += samples[i] * Math.cos(angle);
    im -= samples[i] * Math.sin(angle);
  }
  return 2 * Math.hypot(re, im) / (to - from);
}

const eraseAt = (freq: number, t: number): SpectralEdit => ({
  kind: "erase",
  points: [{ t, y: freqToSpectralY(freq, rate) }],
  radiusTime: 0.4,
  radiusOctaves: 0.5,
});

test("spectral edits validate and shift/reverse with their audio", () => {
  const edits: SpectralEdit[] = [
    eraseAt(440, 1),
    { kind: "freeze", start: 0.5, end: 1.5, y0: 0.2, y1: 0.6 },
    { kind: "split", mode: "tonal", amount: 0.8, start: 0, end: 2 },
  ];
  expect(validSpectralEdits(edits)).toBe(true);
  expect(validSpectralEdits([{ kind: "split", mode: "tonal", amount: 2, start: 0, end: 1 }])).toBe(false);
  expect(validSpectralEdits([{ kind: "freeze", start: 1, end: 0.5, y0: 0, y1: 1 }])).toBe(false);
  expect(validSpectralEdits([])).toBe(false);
  expect(normalizeSpectralEdits(edits, 2)).toEqual(edits);
  const shifted = shiftSpectralEdits(edits, -0.5, 1.5)!;
  expect(shifted[1]).toMatchObject({ start: 0, end: 1 });
  const reversed = reverseSpectralEdits(edits, 2)!;
  expect(reversed[1]).toMatchObject({ start: 0.5, end: 1.5 });
  expect(spectralYToFreq(freqToSpectralY(440, rate), rate)).toBeCloseTo(440, 0);
});

test("erase removes the brushed frequency and leaves others", () => {
  const samples = tone(440, 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] += 0.5 * Math.sin(2 * Math.PI * 1760 * i / rate);
  }
  const edited = applySpectralEdits(samples, rate, 0, [eraseAt(440, 1)]);
  const middle = [Math.round(0.8 * rate), Math.round(1.2 * rate)] as const;
  expect(amplitudeAt(edited, 440, ...middle)).toBeLessThan(0.08);
  expect(amplitudeAt(edited, 1760, ...middle)).toBeGreaterThan(0.35);
  // Outside the brush time the tone is intact.
  expect(amplitudeAt(edited, 440, Math.round(1.7 * rate), Math.round(1.95 * rate))).toBeGreaterThan(0.35);
});

test("draw adds an audible tone, even into silence", () => {
  const edited = applySpectralEdits(new Float32Array(rate * 2), rate, 0, [{
    kind: "draw",
    points: [{ t: 1, y: freqToSpectralY(880, rate) }],
    radiusTime: 0.4,
    radiusOctaves: 0.25,
  }]);
  expect(rms(edited, Math.round(0.85 * rate), Math.round(1.15 * rate))).toBeGreaterThan(0.05);
  expect(amplitudeAt(edited, 867, Math.round(0.9 * rate), Math.round(1.1 * rate))).toBeGreaterThan(0.03);
  expect(rms(edited, Math.round(1.8 * rate))).toBeLessThan(0.01);
});

test("freeze sustains a decaying tone across the frozen span", () => {
  const samples = tone(440, 2);
  for (let i = 0; i < samples.length; i++) samples[i] *= Math.exp(-i / rate * 4);
  const edited = applySpectralEdits(samples, rate, 0, [{
    kind: "freeze", start: 0.1, end: 1.6, y0: 0, y1: 1,
  }]);
  const late = rms(edited, Math.round(1.2 * rate), Math.round(1.5 * rate));
  const lateOriginal = rms(samples, Math.round(1.2 * rate), Math.round(1.5 * rate));
  expect(late).toBeGreaterThan(lateOriginal * 4);
  expect(late).toBeGreaterThan(0.05);
});

test("tonal split keeps the tone and drops noise; noisy does the reverse", () => {
  const samples = tone(440, 2, 0.4);
  let seed = 42;
  for (let i = 0; i < samples.length; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    samples[i] += (seed / 2147483648 - 0.5) * 0.6;
  }
  const span = [Math.round(0.5 * rate), Math.round(1.5 * rate)] as const;
  const tonal = applySpectralEdits(samples, rate, 0, [
    { kind: "split", mode: "tonal", amount: 1, start: 0, end: 2 },
  ]);
  const noisy = applySpectralEdits(samples, rate, 0, [
    { kind: "split", mode: "noisy", amount: 1, start: 0, end: 2 },
  ]);
  expect(amplitudeAt(tonal, 440, ...span)).toBeGreaterThan(0.25);
  expect(rms(tonal, ...span)).toBeLessThan(rms(samples, ...span) * 0.92);
  expect(amplitudeAt(noisy, 440, ...span)).toBeLessThan(0.15);
  expect(rms(noisy, ...span)).toBeGreaterThan(0.05);
});

test("spectral edit projects save at format 94 and reject below it", async () => {
  const { createProjectFile, readProjectFile } = await import("../../src/storage/projectFile");
  const { encodeWave } = await import("../../src/audio/sampleEditing");
  const edits: SpectralEdit[] = [
    eraseAt(440, 1),
    { kind: "split", mode: "noisy", amount: 0.8, start: 0, end: 2 },
  ];
  const card = {
    id: "sound-1", sourceId: "source-1", sourceName: "tone.wav", duration: 2, waveform: [0.5],
    position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: true,
    sampleStart: 0, sampleEnd: 2, loopStart: 0, loopEnd: 2, spectralEdits: edits,
  };
  const blob = encodeWave([new Float32Array(96000)], 48000);
  const source = {
    id: "source-1", name: "tone.wav", mimeType: "audio/wav", size: blob.size,
    blob, duration: 2, waveform: [0.5],
  };
  const file = await createProjectFile([card], [source], 120);
  const restored = await readProjectFile(new File([file], "spectral.soundthing"));
  expect(restored.soundThings[0].spectralEdits).toEqual(edits);
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import("fflate");
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(94);
  manifest.version = 93;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  const downgraded = new File([zipSync(archive)], "spectral.soundthing");
  await expect(readProjectFile(downgraded)).rejects.toThrow(/format 94/);
});

test("harmonic stretch shifts tone an octave; morph blends toward end spectrum", () => {
  const samples = tone(440, 2, 0.4);
  const stretched = applySpectralEdits(samples, rate, 0, [
    { kind: "stretch", semitones: 12, start: 0, end: 2 },
  ]);
  const span = [Math.round(0.5 * rate), Math.round(1.5 * rate)] as const;
  expect(amplitudeAt(stretched, 880, ...span)).toBeGreaterThan(0.15);
  expect(amplitudeAt(stretched, 440, ...span)).toBeLessThan(amplitudeAt(samples, 440, ...span) * 0.6);
  // Morph: 440 first half, 880 second half; middle should carry both.
  const two = new Float32Array(rate * 2);
  for (let i = 0; i < two.length; i++) {
    two[i] = 0.4 * Math.sin(2 * Math.PI * (i < rate ? 440 : 880) * i / rate);
  }
  const morphed = applySpectralEdits(two, rate, 0, [
    { kind: "morph", amount: 1, start: 0, end: 2 },
  ]);
  const mid = [Math.round(0.8 * rate), Math.round(1.2 * rate)] as const;
  expect(amplitudeAt(morphed, 440, ...mid)).toBeGreaterThan(0.03);
  expect(amplitudeAt(morphed, 880, ...mid)).toBeGreaterThan(0.03);
  expect(validSpectralEdits([{ kind: "stretch", semitones: 12, start: 0, end: 2 }])).toBe(true);
  expect(validSpectralEdits([{ kind: "stretch", semitones: 0, start: 0, end: 2 }])).toBe(false);
  expect(validSpectralEdits([{ kind: "morph", amount: 0.5, start: 0, end: 2 }])).toBe(true);
});
