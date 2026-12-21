import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { analyzeSampleToSynth, defaultSynth, isSynthSettings, maxAttackSamples, synthHarmonics, synthUsesLayers } from "../../src/audio/synth";
import { scrubGain, scrubRate } from "../../src/audio/scrub";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

const rate = 44_100;
// A3 (220 Hz) pluck: harmonics 1, 1/2, 1/4 with a fast attack and
// exponential decay to a quiet tail.
function pluck(frequency = 220, seconds = 1.5) {
  const samples = new Float32Array(Math.floor(rate * seconds));
  for (let index = 0; index < samples.length; index++) {
    const time = index / rate;
    const envelope = Math.min(1, time / 0.005) * (0.25 + 0.75 * Math.exp(-time * 4));
    samples[index] = envelope * 0.7 * (
      Math.sin(2 * Math.PI * frequency * time)
      + 0.5 * Math.sin(2 * Math.PI * frequency * 2 * time)
      + 0.25 * Math.sin(2 * Math.PI * frequency * 3 * time));
  }
  return samples;
}

test("analysis finds root, harmonics and envelope", () => {
  const analysis = analyzeSampleToSynth([pluck()], rate, 0, 1.5);
  expect(analysis.confident).toBe(true);
  expect(analysis.frequency).toBeGreaterThan(210);
  expect(analysis.frequency).toBeLessThan(230);
  expect(analysis.settings.rootNote).toBe(57); // A3
  expect(analysis.settings.harmonics).toHaveLength(synthHarmonics);
  expect(analysis.settings.harmonics[0]).toBeCloseTo(1, 1);
  expect(analysis.settings.harmonics[1]).toBeGreaterThan(0.35);
  expect(analysis.settings.harmonics[1]).toBeLessThan(0.65);
  expect(analysis.settings.harmonics[2]).toBeGreaterThan(0.12);
  expect(analysis.settings.harmonics[2]).toBeLessThan(0.4);
  expect(analysis.settings.harmonics[7]).toBeLessThan(0.1);
  expect(analysis.settings.attack).toBeLessThan(0.05);
  expect(analysis.settings.sustain).toBeLessThan(60);
  expect(isSynthSettings(analysis.settings)).toBe(true);
  // Layers: quiet noise estimate for a clean pluck, captured attack.
  expect(analysis.settings.noise).toBeLessThan(35);
  expect(analysis.settings.transient).toBe(70);
  expect(analysis.settings.attackSamples!.length).toBeGreaterThan(100);
  expect(analysis.settings.attackSamples!.length).toBeLessThanOrEqual(maxAttackSamples);
  expect(Math.max(...analysis.settings.attackSamples!.map(Math.abs))).toBeCloseTo(0.9, 1);
  expect(analysis.settings.attackSampleRate).toBeGreaterThan(4000);
  expect(synthUsesLayers(analysis.settings)).toBe(true);
  expect(synthUsesLayers(defaultSynth)).toBe(false);
});

const analysisNoiseFloor = 20;
test("analysis respects the selection and reports uncertain pitch", () => {
  const samples = pluck(330, 2); // E4
  const analysis = analyzeSampleToSynth([samples], rate, 0.5, 1.5);
  expect(analysis.settings.rootNote).toBe(64);
  let seed = 99;
  const noise = new Float32Array(rate);
  for (let index = 0; index < noise.length; index++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    noise[index] = seed / 1073741824 - 1;
  }
  const noisy = analyzeSampleToSynth([noise], rate, 0, 1);
  expect(noisy.confident).toBe(false);
  expect(noisy.settings.noise).toBeGreaterThan(analysisNoiseFloor);
  expect(isSynthSettings(noisy.settings)).toBe(true);
});

test("synth settings validate, modulate, lock and randomize", () => {
  expect(isSynthSettings(defaultSynth)).toBe(true);
  expect(isSynthSettings({ ...defaultSynth, harmonics: [1, 0.5] })).toBe(false);
  expect(isSynthSettings({ ...defaultSynth, harmonics: Array(synthHarmonics).fill(0) })).toBe(false);
  expect(isSynthSettings({ ...defaultSynth, rootNote: 200 })).toBe(false);
  expect(isSynthSettings({ ...defaultSynth, sustain: 140 })).toBe(false);
  for (const parameter of ["synthAttack", "synthDecay", "synthSustain", "synthRelease", "synthBrightness", "synthNoise", "synthTransient", "mix", "outputGain"] as const) {
    expect(acceptsModulation("synth", parameter)).toBe(true);
  }
  expect(defaultEffectParameter(defaultSynth)).toBe("mix");
  const locked = applyEffectLock({ ...defaultSynth, bypass: true }, "synthBrightness", 100);
  expect(locked.type === "synth" && locked.brightness).toBe(100);
  const noiseLocked = applyEffectLock(defaultSynth, "synthNoise", 40);
  expect(noiseLocked.type === "synth" && noiseLocked.noise).toBe(40);
  expect(isSynthSettings({ ...defaultSynth, noise: 140 })).toBe(false);
  expect(isSynthSettings({ ...defaultSynth, attackSamples: [0.5, 0.5] })).toBe(false);
  expect(isSynthSettings({ ...defaultSynth, attackSamples: Array(100).fill(0.5), attackSampleRate: 22050 })).toBe(true);
  expect(locked.bypass).toBe(false);
  let seed = 3;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) {
    const rolled = randomizeEffect(defaultSynth, rng);
    expect(isSynthSettings(rolled)).toBe(true);
    expect(rolled.type === "synth" && rolled.rootNote).toBe(defaultSynth.rootNote);
  }
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source = {
  id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }),
};
const sound: StoredSoundThing = {
  id: "sound", sourceId: source.id, sourceName: "tone.wav", duration: 1, waveform: source.waveform,
  position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: true,
  sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1,
};
const routing: RoutingGraph = {
  filters: [],
  synths: [{ id: "syn1", name: "tone synth", position: { x: 600, y: 0 }, settings: defaultSynth }],
  routes: [],
};

test("synth routing validates and round-trips at format 68", async () => {
  expect(validateRouting(routing, new Set(["sound"])).synths?.[0].settings).toEqual(defaultSynth);
  const archive = await createProjectFile([sound], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(68);
  const read = await readProjectFile(archive);
  expect(read.routing?.synths?.[0].settings).toEqual(defaultSynth);

  manifest.version = 67;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/invalid effect settings|Synth requires/);
});

test("synth layers round-trip at format 79 and reject below", async () => {
  const layered = { ...defaultSynth, noise: 25, transient: 70,
    attackSamples: Array.from({ length: 200 }, (_, i) => Math.sin(i / 4) * (1 - i / 200)), attackSampleRate: 22050 };
  const graph: RoutingGraph = { filters: [], synths: [{ id: "syn1", name: "layered", position: { x: 600, y: 0 }, settings: layered }], routes: [] };
  const archive = await createProjectFile([sound], [source], 120, graph);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(79);
  const read = await readProjectFile(archive);
  expect(read.routing?.synths?.[0].settings).toEqual(layered);
  manifest.version = 78;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/format 79/);
});

test("scrub rate and gain follow drag velocity", () => {
  expect(scrubGain(0)).toBe(0);
  expect(scrubGain(1)).toBeCloseTo(0.9);
  expect(scrubGain(-1)).toBeCloseTo(0.9);
  expect(scrubGain(0.2)).toBeLessThan(scrubGain(0.8));
  expect(scrubRate(0.01)).toBe(0.25);
  expect(scrubRate(-1)).toBe(1);
  expect(scrubRate(9)).toBe(2.5);
});
