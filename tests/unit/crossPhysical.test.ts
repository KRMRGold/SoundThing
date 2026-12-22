import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  crossBandFloor, crossBandFrequencies, defaultCrossSynth, defaultPhysical,
  isCrossSynthSettings, isPhysicalSettings, physicalFeedback, physicalPartials,
} from "../../src/audio/crossPhysical";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("cross-synthesis settings, bands, and amount floor", () => {
  expect(isCrossSynthSettings(defaultCrossSynth)).toBe(true);
  expect(isCrossSynthSettings({ ...defaultCrossSynth, bands: 10 })).toBe(false);
  expect(isCrossSynthSettings({ ...defaultCrossSynth, amount: 101 })).toBe(false);
  expect(crossBandFrequencies(12)).toHaveLength(12);
  expect(crossBandFrequencies(12)[0]).toBeCloseTo(90);
  // Amount 0 leaves the full unshaped floor; 100 gates fully by shape.
  expect(crossBandFloor(0, 12)).toBeGreaterThan(0.7);
  expect(crossBandFloor(100, 12)).toBe(0);
  expect(crossBandFloor(50, 12)).toBeCloseTo(crossBandFloor(0, 12) / 2);
});

test("physical modeling settings, feedback, and partials", () => {
  expect(isPhysicalSettings(defaultPhysical)).toBe(true);
  expect(isPhysicalSettings({ ...defaultPhysical, model: "membrane" })).toBe(false);
  expect(isPhysicalSettings({ ...defaultPhysical, decay: 20 })).toBe(false);
  // Longer decay / lower pitch keeps feedback closer to unity.
  expect(physicalFeedback(110, 4)).toBeGreaterThan(physicalFeedback(110, 0.5));
  expect(physicalFeedback(440, 2)).toBeLessThan(1);
  expect(physicalFeedback(32, 12)).toBeLessThanOrEqual(0.9995);
  expect(physicalPartials("string")).toEqual([1]);
  expect(physicalPartials("tube")).toEqual([1]);
  expect(physicalPartials("plate")).toHaveLength(4);
  expect(physicalPartials("plate")[1]).not.toBeCloseTo(2); // inharmonic
});

test("modulation, locks, and randomize cover both cards", () => {
  for (const [target, parameter] of [
    ["crossSynth", "crossAmount"], ["crossSynth", "mix"],
    ["physical", "physicalPitch"], ["physical", "physicalDecay"],
    ["physical", "physicalBright"], ["physical", "mix"],
  ] as const) {
    expect(acceptsModulation(target, parameter)).toBe(true);
  }
  expect(defaultEffectParameter(defaultCrossSynth)).toBe("mix");
  expect(defaultEffectParameter(defaultPhysical)).toBe("mix");
  const lockedCross = applyEffectLock(defaultCrossSynth, "crossAmount", 100);
  expect(lockedCross.type === "crossSynth" && lockedCross.amount).toBe(100);
  const lockedPhysical = applyEffectLock({ ...defaultPhysical, bypass: true }, "physicalPitch", 100);
  expect(lockedPhysical.type === "physical" && lockedPhysical.pitch).toBe(84);
  expect(lockedPhysical.bypass).toBe(false);
  expect(isCrossSynthSettings(randomizeEffect(defaultCrossSynth, () => 0.42))).toBe(true);
  expect(isPhysicalSettings(randomizeEffect(defaultPhysical, () => 0.42))).toBe(true);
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

test("cross-synthesis + physical round-trip at format 102, rejected below", async () => {
  const routing: RoutingGraph = {
    filters: [],
    crossSynths: [{ id: "cross1", name: "Cross-synthesis 1", position: { x: 300, y: 0 },
      settings: defaultCrossSynth }],
    physicals: [{ id: "phys1", name: "Physical modeling 1", position: { x: 600, y: 0 },
      settings: { ...defaultPhysical, model: "plate" } }],
    routes: [{ soundId: "sound", filterId: "cross1" }, { soundId: "sound", filterId: "phys1" }],
    controls: [{ sourceId: "sound", targetId: "cross1" }],
  };
  expect(validateRouting(routing, new Set(["sound"])).crossSynths?.[0].settings)
    .toEqual(defaultCrossSynth);
  const archive = await createProjectFile([sound], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(102);
  const read = await readProjectFile(archive);
  expect(read.routing?.crossSynths?.[0].settings).toEqual(defaultCrossSynth);
  expect(read.routing?.physicals?.[0].settings.model).toBe("plate");
  expect(read.routing?.controls).toEqual([{ sourceId: "sound", targetId: "cross1" }]);

  manifest.version = 101;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/invalid effect settings|format 102/);
});
