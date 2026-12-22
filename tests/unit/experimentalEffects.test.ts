import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  defaultFreqShift, defaultGranularDelay, defaultRepeater, defaultSpectral, defaultWavefolder, foldSample,
  isFreqShiftSettings, isGranularDelaySettings, isRepeaterSettings, isSpectralSettings, isWavefolderSettings,
  spectralBandDelay, spectralBandFrequencies,
} from "../../src/audio/experimentalEffects";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("spectral band delays tilt with spread, fold reflects peaks", () => {
  expect(spectralBandFrequencies(12)).toHaveLength(12);
  expect(spectralBandFrequencies(12)[0]).toBeCloseTo(90);
  const up = { bands: 12 as const, time: 200, spread: 100 };
  expect(spectralBandDelay(up, 11)).toBeGreaterThan(spectralBandDelay(up, 0) * 10);
  const down = { ...up, spread: -100 };
  expect(spectralBandDelay(down, 0)).toBeGreaterThan(spectralBandDelay(down, 11) * 10);
  expect(spectralBandDelay({ ...up, spread: 0 }, 5)).toBeCloseTo(0.2);
  // Folding: output stays bounded and non-monotonic at high drive —
  // louder input can come back quieter (reflected), unlike clipping.
  expect(Math.abs(foldSample(1, 100, 0))).toBeLessThanOrEqual(1);
  expect(foldSample(0.4, 100, 0)).toBeLessThan(0);
  expect(foldSample(0.1, 100, 0)).toBeGreaterThan(foldSample(0.4, 100, 0));
  expect(foldSample(0.5, 0, 0)).toBeGreaterThan(0.4);
  expect(foldSample(0, 50, 100)).not.toBeCloseTo(0);
});

test("experimental settings validate, modulate, lock, randomize", () => {
  expect(isSpectralSettings(defaultSpectral)).toBe(true);
  expect(isSpectralSettings({ ...defaultSpectral, bands: 10 })).toBe(false);
  expect(isSpectralSettings({ ...defaultSpectral, spread: 101 })).toBe(false);
  expect(isWavefolderSettings(defaultWavefolder)).toBe(true);
  expect(isWavefolderSettings({ ...defaultWavefolder, drive: 101 })).toBe(false);
  expect(isRepeaterSettings(defaultRepeater)).toBe(true);
  expect(isRepeaterSettings({ ...defaultRepeater, beats: 3 })).toBe(false);
  for (const [target, parameter] of [
    ["spectral", "spectralTime"], ["spectral", "spectralSpread"], ["spectral", "feedback"], ["spectral", "mix"],
    ["wavefolder", "foldDrive"], ["wavefolder", "foldSymmetry"], ["wavefolder", "mix"],
    ["repeater", "repeatChance"], ["repeater", "repeatCount"], ["repeater", "mix"],
  ] as const) expect(acceptsModulation(target, parameter)).toBe(true);
  expect(defaultEffectParameter(defaultSpectral)).toBe("mix");
  const locked = applyEffectLock({ ...defaultWavefolder, bypass: true }, "foldDrive", 100);
  expect(locked.type === "wavefolder" && locked.drive).toBe(100);
  expect(locked.bypass).toBe(false);
  let seed = 11;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) {
    expect(isSpectralSettings(randomizeEffect(defaultSpectral, rng))).toBe(true);
    expect(isWavefolderSettings(randomizeEffect(defaultWavefolder, rng))).toBe(true);
    expect(isRepeaterSettings(randomizeEffect(defaultRepeater, rng))).toBe(true);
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

test("spectral + wavefolder + repeater round-trip at format 85, rejected below", async () => {
  const routing: RoutingGraph = {
    filters: [],
    spectrals: [{ id: "spec1", name: "Spectral 1", position: { x: 300, y: 0 }, settings: defaultSpectral }],
    wavefolders: [{ id: "fold1", name: "Wavefolder 1", position: { x: 600, y: 0 }, settings: defaultWavefolder }],
    repeaters: [{ id: "rep1", name: "Repeater 1", position: { x: 900, y: 0 }, settings: defaultRepeater }],
    routes: [
      { soundId: "sound", filterId: "spec1" },
      { soundId: "spec1", filterId: "fold1" },
      { soundId: "fold1", filterId: "rep1" },
    ],
  };
  expect(validateRouting(routing, new Set(["sound"])).spectrals?.[0].settings).toEqual(defaultSpectral);
  const archive = await createProjectFile([sound], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(85);
  const read = await readProjectFile(archive);
  expect(read.routing?.spectrals?.[0].settings).toEqual(defaultSpectral);
  expect(read.routing?.wavefolders?.[0].settings).toEqual(defaultWavefolder);
  expect(read.routing?.repeaters?.[0].settings).toEqual(defaultRepeater);

  manifest.version = 84;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/invalid effect settings|format 85/);
});

test("freq shift + granular delay validate, modulate, lock, randomize, round-trip format 93", async () => {
  expect(isFreqShiftSettings(defaultFreqShift)).toBe(true);
  expect(isFreqShiftSettings({ ...defaultFreqShift, shiftHz: 2001 })).toBe(false);
  expect(isGranularDelaySettings(defaultGranularDelay)).toBe(true);
  expect(isGranularDelaySettings({ ...defaultGranularDelay, pitch: 25 })).toBe(false);
  for (const [target, parameter] of [
    ["freqShift", "shiftHz"], ["freqShift", "feedback"], ["freqShift", "mix"],
    ["granularDelay", "grainDelayTime"], ["granularDelay", "grainDelayPitch"],
    ["granularDelay", "grainDelaySpray"], ["granularDelay", "feedback"], ["granularDelay", "mix"],
  ] as const) expect(acceptsModulation(target, parameter)).toBe(true);
  const locked = applyEffectLock({ ...defaultFreqShift, bypass: true }, "shiftHz", 100);
  expect(locked.type === "freqShift" && locked.shiftHz).toBe(2000);
  let seed = 7;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) {
    expect(isFreqShiftSettings(randomizeEffect(defaultFreqShift, rng))).toBe(true);
    expect(isGranularDelaySettings(randomizeEffect(defaultGranularDelay, rng))).toBe(true);
  }
  const routing: RoutingGraph = {
    filters: [],
    freqShifters: [{ id: "fs1", name: "Frequency shifter 1", position: { x: 300, y: 0 }, settings: defaultFreqShift }],
    granularDelays: [{ id: "gd1", name: "Granular delay 1", position: { x: 600, y: 0 }, settings: defaultGranularDelay }],
    routes: [{ soundId: "sound", filterId: "fs1" }, { soundId: "fs1", filterId: "gd1" }],
  };
  const reversed = { ...sound, reversePlayback: true };
  const archive = await createProjectFile([reversed], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(93);
  const read = await readProjectFile(archive);
  expect(read.routing?.freqShifters?.[0].settings).toEqual(defaultFreqShift);
  expect(read.routing?.granularDelays?.[0].settings).toEqual(defaultGranularDelay);
  expect(read.soundThings[0].reversePlayback).toBe(true);
  manifest.version = 92;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/format 93/);
  // Hold saves at format 97 only, rejected below.
  expect(isFreqShiftSettings({ ...defaultFreqShift, hold: true })).toBe(true);
  expect(isFreqShiftSettings({ ...defaultFreqShift, hold: false })).toBe(false);
  const heldRouting: RoutingGraph = { ...routing,
    freqShifters: [{ id: "fs1", name: "Frequency shifter 1", position: { x: 300, y: 0 },
      settings: { ...defaultFreqShift, hold: true } }] };
  const heldArchive = await createProjectFile([sound], [source], 120, heldRouting);
  const heldFiles = unzipSync(new Uint8Array(await heldArchive.arrayBuffer()));
  const heldManifest = JSON.parse(strFromU8(heldFiles["manifest.json"]));
  expect(heldManifest.version).toBe(97);
  expect((await readProjectFile(heldArchive)).routing?.freqShifters?.[0].settings.hold).toBe(true);
  heldManifest.version = 96;
  heldFiles["manifest.json"] = strToU8(JSON.stringify(heldManifest));
  await expect(readProjectFile(new Blob([zipSync(heldFiles)], { type: "application/zip" })))
    .rejects.toThrow(/format 97/);
});

test("bypassed wires save at format 98 only and new sound parameters accept modulation", async () => {
  const { acceptsModulation } = await import("../../src/audio/modulation");
  for (const parameter of ["playheadStart", "cardBpm", "beatOffset", "gateLength",
    "head2Start", "head3Speed", "head5SpeedEnd"] as const) {
    expect(acceptsModulation("sound", parameter)).toBe(true);
  }
  expect(acceptsModulation("delay", "cardBpm")).toBe(false);
  const routing: RoutingGraph = { filters: [], routes: [], bypassedWires: ["audio:sound->fx1", "note:sound->synth1"] };
  const archive = await createProjectFile([sound], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(98);
  expect((await readProjectFile(archive)).routing?.bypassedWires).toEqual(routing.bypassedWires);
  manifest.version = 97;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/format 98/);
});
