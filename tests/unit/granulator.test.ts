import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { defaultGranulator, grainGain, grainOverlap, isGranulatorSettings } from "../../src/audio/granulator";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("granulator settings validate, modulate, lock and randomize", () => {
  expect(isGranulatorSettings(defaultGranulator)).toBe(true);
  expect(isGranulatorSettings({ ...defaultGranulator, size: 10 })).toBe(false);
  expect(isGranulatorSettings({ ...defaultGranulator, pitch: 13 })).toBe(false);
  expect(isGranulatorSettings({ ...defaultGranulator, freeze: "yes" })).toBe(false);
  for (const parameter of ["grainSize", "grainDensity", "grainPosition", "grainPitch", "grainFeedback", "mix", "outputGain"] as const) {
    expect(acceptsModulation("granulator", parameter)).toBe(true);
  }
  expect(defaultEffectParameter(defaultGranulator)).toBe("mix");
  const locked = applyEffectLock({ ...defaultGranulator, bypass: true }, "grainPitch", 100);
  expect(locked.type === "granulator" && locked.pitch).toBe(12);
  expect(locked.bypass).toBe(false);
  let seed = 9;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) {
    const rolled = randomizeEffect(defaultGranulator, rng);
    expect(isGranulatorSettings(rolled)).toBe(true);
    expect(rolled.type === "granulator" && rolled.freeze).toBe(false);
  }
});

test("grain gain compensates overlap", () => {
  expect(grainOverlap({ size: 100, density: 10 })).toBe(1);
  expect(grainGain({ size: 100, density: 10 })).toBeCloseTo(1.4);
  expect(grainGain({ size: 500, density: 60 })).toBeLessThan(grainGain({ size: 50, density: 5 }));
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
  granulators: [{ id: "gran1", name: "Granulator 1", position: { x: 600, y: 0 }, settings: defaultGranulator }],
  routes: [{ soundId: "sound", filterId: "gran1" }],
};

test("granulator routing validates and round-trips at format 72, rejected below", async () => {
  expect(validateRouting(routing, new Set(["sound"])).granulators?.[0].settings).toEqual(defaultGranulator);
  const file = await createProjectFile([sound], [source], 120, routing);
  const read = await readProjectFile(new File([file], "x.soundthing"));
  expect(read.routing?.granulators?.[0].settings).toEqual(defaultGranulator);
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(entries["manifest.json"]));
  expect(manifest.version).toBe(72);
  manifest.version = 71;
  entries["manifest.json"] = strToU8(JSON.stringify(manifest));
  const downgraded = zipSync(entries);
  await expect(readProjectFile(new File([downgraded], "x.soundthing")))
    .rejects.toThrow(/invalid effect settings|Granulator requires/);
});

test("looper granulator round-trips at format 90, rejected below", async () => {
  const looper = { ...defaultGranulator, looper: true, feedback: 85 };
  expect(isGranulatorSettings(looper)).toBe(true);
  expect(isGranulatorSettings({ ...looper, feedback: 99 })).toBe(false);
  const locked = applyEffectLock(looper, "grainFeedback", 100);
  expect(locked.type === "granulator" && locked.feedback).toBe(95);
  const file = await createProjectFile([sound], [source], 120,
    { ...routing, granulators: [{ ...routing.granulators![0], settings: looper }] });
  const read = await readProjectFile(new File([file], "x.soundthing"));
  expect(read.routing?.granulators?.[0].settings).toEqual(looper);
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(entries["manifest.json"]));
  expect(manifest.version).toBe(90);
  manifest.version = 89;
  entries["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(entries)], "x.soundthing")))
    .rejects.toThrow(/LooperGranulator requires project format 90/);
});
