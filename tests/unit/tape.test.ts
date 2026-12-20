import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { defaultTape, isTapeSettings } from "../../src/audio/tape";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { isLinkRatio, linkRatios, normalizeSampleTempo } from "../../src/audio/tempo";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("tape settings validate", () => {
  expect(isTapeSettings(defaultTape)).toBe(true);
  expect(isTapeSettings({ ...defaultTape, speed: -100, stopped: true, hold: true })).toBe(true);
  expect(isTapeSettings({ ...defaultTape, speed: 300 })).toBe(false);
  expect(isTapeSettings({ ...defaultTape, glide: 0 })).toBe(false);
  expect(isTapeSettings({ ...defaultTape, wow: 101 })).toBe(false);
  expect(isTapeSettings({ ...defaultTape, stopped: "yes" })).toBe(false);
});

test("tape modulation, randomize and sequencer locks stay valid", () => {
  for (const parameter of ["tapeSpeed", "tapeGlide", "tapeWow", "tapeWarmth", "mix", "outputGain"] as const) {
    expect(acceptsModulation("tape", parameter)).toBe(true);
  }
  expect(defaultEffectParameter(defaultTape)).toBe("mix");
  const locked = applyEffectLock({ ...defaultTape, stopped: true }, "tapeSpeed", 25);
  expect(locked.type === "tape" && locked.speed).toBe(-100);
  expect(locked.type === "tape" && locked.stopped).toBe(false);
  let seed = 11;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) {
    const rolled = randomizeEffect(defaultTape, rng);
    expect(isTapeSettings(rolled)).toBe(true);
    expect(rolled.type === "tape" && !rolled.stopped && !rolled.hold).toBe(true);
  }
});

test("rational link ratios normalize only on a link", () => {
  expect(linkRatios.map(({ label }) => label)).toEqual(["2/3", "3/4", "1", "4/3", "3/2", "2×"]);
  expect(isLinkRatio(2 / 3)).toBe(true);
  expect(isLinkRatio(0.7)).toBe(false);
  const base = { originalBpm: 100, sync: "off" as const, quantize: "none" as const };
  expect(normalizeSampleTempo({ ...base, linkReferenceId: "lead", linkRatio: 3 / 2 })?.linkRatio).toBe(3 / 2);
  expect(normalizeSampleTempo({ ...base, linkRatio: 3 / 2 })?.linkRatio).toBeUndefined();
  expect(normalizeSampleTempo({ ...base, linkReferenceId: "lead", linkRatio: 1 })?.linkRatio).toBeUndefined();
  expect(normalizeSampleTempo({ ...base, linkReferenceId: "lead", linkRatio: 0.7 })?.linkRatio).toBeUndefined();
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
  tempo: { originalBpm: 120, sync: "off", quantize: "none" },
};
const follower: StoredSoundThing = {
  ...sound, id: "follower", position: { x: 700, y: 0 },
  tempo: { originalBpm: 100, sync: "off", quantize: "none", linkReferenceId: "sound", linkRatio: 3 / 2 },
};
const routing: RoutingGraph = {
  filters: [],
  tapes: [{ id: "tape1", name: "Tape 1", position: { x: 1400, y: 0 }, settings: defaultTape }],
  routes: [{ soundId: "sound", filterId: "tape1" }],
};

test("tape routing validates and is rejected for older formats", () => {
  expect(validateRouting(routing, new Set(["sound"])).tapes?.[0].settings).toEqual(defaultTape);
  expect(() => validateRouting(routing, new Set(["sound"]), new Set(["sound"]),
    true, true, true, true, true, true, true, true, true, new Set(["sound"]), true, true, false))
    .toThrow(/invalid effect settings/);
});

test("tape + rational link round-trip at format 64 and are rejected below it", async () => {
  const archive = await createProjectFile([sound, follower], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(64);
  const read = await readProjectFile(archive);
  expect(read.routing?.tapes?.[0].settings).toEqual(defaultTape);
  expect(read.soundThings.find(({ id }) => id === "follower")?.tempo?.linkRatio).toBe(3 / 2);

  manifest.version = 63;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/invalid effect settings|invalid tempo|Tape requires/);
});
