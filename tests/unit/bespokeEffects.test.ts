import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  crushSample, defaultBitcrush, defaultMultitap, defaultNoisify,
  isBitcrushSettings, isMultitapSettings, isNoisifySettings, multitapLengthSeconds,
} from "../../src/audio/bespokeEffects";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { printTailSeconds } from "../../src/audio/printToSound";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("multitap, bitcrush and noisify settings validate, modulate, lock and randomize", () => {
  expect(isMultitapSettings(defaultMultitap)).toBe(true);
  expect(isMultitapSettings({ ...defaultMultitap, taps: 9 })).toBe(false);
  expect(isBitcrushSettings(defaultBitcrush)).toBe(true);
  expect(isBitcrushSettings({ ...defaultBitcrush, bits: 0 })).toBe(false);
  expect(isNoisifySettings(defaultNoisify)).toBe(true);
  expect(isNoisifySettings({ ...defaultNoisify, amount: 101 })).toBe(false);
  for (const parameter of ["tapSpacing", "tapDecay", "feedback", "mix", "outputGain"] as const) {
    expect(acceptsModulation("multitap", parameter)).toBe(true);
  }
  for (const parameter of ["crushRate", "crushBits", "mix", "outputGain"] as const) {
    expect(acceptsModulation("bitcrush", parameter)).toBe(true);
  }
  for (const parameter of ["noiseAmount", "noiseColor", "mix", "outputGain"] as const) {
    expect(acceptsModulation("noisify", parameter)).toBe(true);
  }
  expect(defaultEffectParameter(defaultMultitap)).toBe("mix");
  expect(defaultEffectParameter(defaultBitcrush)).toBe("mix");
  expect(defaultEffectParameter(defaultNoisify)).toBe("mix");
  const lockedTap = applyEffectLock({ ...defaultMultitap, bypass: true }, "feedback", 100);
  expect(lockedTap.type === "multitap" && lockedTap.feedback).toBe(85);
  expect(lockedTap.bypass).toBe(false);
  const lockedCrush = applyEffectLock(defaultBitcrush, "crushBits", 0);
  expect(lockedCrush.type === "bitcrush" && lockedCrush.bits).toBe(1);
  const lockedNoise = applyEffectLock(defaultNoisify, "noiseAmount", 100);
  expect(lockedNoise.type === "noisify" && lockedNoise.amount).toBe(100);
  let seed = 7;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) {
    expect(isMultitapSettings(randomizeEffect(defaultMultitap, rng))).toBe(true);
    expect(isBitcrushSettings(randomizeEffect(defaultBitcrush, rng))).toBe(true);
    expect(isNoisifySettings(randomizeEffect(defaultNoisify, rng))).toBe(true);
  }
});

test("crush math and multitap length", () => {
  expect(crushSample(0.6, 1)).toBe(1);
  expect(crushSample(-0.6, 1)).toBe(-1);
  expect(crushSample(0.3, 2)).toBeCloseTo(1 / 3);
  expect(crushSample(0.1, 1)).toBe(1);
  expect(crushSample(0.123456, 16)).toBeCloseTo(0.123456, 3);
  expect(multitapLengthSeconds(defaultMultitap, 120)).toBe(1);
  expect(printTailSeconds([defaultMultitap], 120)).toBeGreaterThan(1);
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source = {
  id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }),
};
const sound: StoredSoundThing = {
  id: "sound", sourceId: source.id, sourceName: "tone.wav", duration: 1, waveform: source.waveform,
  position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: true,
} as StoredSoundThing;
const routing: RoutingGraph = {
  filters: [],
  multitaps: [{ id: "tap1", name: "Multitap 1", position: { x: 600, y: 0 }, settings: defaultMultitap }],
  bitcrushes: [{ id: "crush1", name: "Bitcrush 1", position: { x: 900, y: 0 }, settings: defaultBitcrush }],
  noisifies: [{ id: "noise1", name: "Noisify 1", position: { x: 1200, y: 0 }, settings: defaultNoisify }],
  routes: [{ soundId: "sound", filterId: "tap1" }, { soundId: "tap1", filterId: "crush1" },
    { soundId: "crush1", filterId: "noise1" }],
};

test("bespoke effects routing validates and round-trips at format 74, rejected below", async () => {
  const validated = validateRouting(routing, new Set(["sound"]));
  expect(validated.multitaps?.[0].settings).toEqual(defaultMultitap);
  expect(validated.bitcrushes?.[0].settings).toEqual(defaultBitcrush);
  expect(validated.noisifies?.[0].settings).toEqual(defaultNoisify);
  const file = await createProjectFile([sound], [source], 120, routing);
  const read = await readProjectFile(new File([file], "x.soundthing"));
  expect(read.routing?.multitaps?.[0].settings).toEqual(defaultMultitap);
  expect(read.routing?.bitcrushes?.[0].settings).toEqual(defaultBitcrush);
  expect(read.routing?.noisifies?.[0].settings).toEqual(defaultNoisify);
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(entries["manifest.json"]));
  expect(manifest.version).toBe(74);
  manifest.version = 73;
  entries["manifest.json"] = strToU8(JSON.stringify(manifest));
  const downgraded = zipSync(entries);
  await expect(readProjectFile(new File([downgraded], "x.soundthing")))
    .rejects.toThrow(/invalid effect settings|require project format 74/);
});
