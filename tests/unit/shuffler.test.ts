import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { defaultShuffler, isShufflerSettings, shufflePattern } from "../../src/audio/shuffler";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("shuffler pattern is deterministic per seed", () => {
  const a = shufflePattern(defaultShuffler);
  expect(shufflePattern(defaultShuffler)).toEqual(a);
  expect(a).toHaveLength(16);
  expect(shufflePattern({ ...defaultShuffler, seed: 8 })).not.toEqual(a);
  // Chance 0 = identity order; reverse 100 = every slice backwards.
  expect(shufflePattern({ division: 4, chance: 0, reverse: 0, seed: 7 }).map((e) => e.source)).toEqual([0, 1, 2, 3]);
  expect(shufflePattern({ division: 4, chance: 100, reverse: 0, seed: 7 }).map((e) => e.source)).toEqual([3, 3, 2, 3]);
  expect(shufflePattern({ division: 8, chance: 50, reverse: 100, seed: 3 }).every((e) => e.reversed)).toBe(true);
});

test("shuffler settings validate, modulate, lock and randomize", () => {
  expect(isShufflerSettings(defaultShuffler)).toBe(true);
  expect(isShufflerSettings({ ...defaultShuffler, division: 7 })).toBe(false);
  expect(isShufflerSettings({ ...defaultShuffler, seed: -1 })).toBe(false);
  expect(isShufflerSettings({ ...defaultShuffler, chance: 101 })).toBe(false);
  for (const parameter of ["shuffleChance", "shuffleReverse", "mix", "outputGain"] as const) {
    expect(acceptsModulation("shuffler", parameter)).toBe(true);
  }
  expect(defaultEffectParameter(defaultShuffler)).toBe("mix");
  const locked = applyEffectLock({ ...defaultShuffler, bypass: true }, "shuffleChance", 100);
  expect(locked.type === "shuffler" && locked.chance).toBe(100);
  expect(locked.bypass).toBe(false);
  let seed = 5;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) expect(isShufflerSettings(randomizeEffect(defaultShuffler, rng))).toBe(true);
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
  shufflers: [{ id: "shuf1", name: "Shuffler 1", position: { x: 600, y: 0 }, settings: defaultShuffler }],
  routes: [{ soundId: "sound", filterId: "shuf1" }],
};

test("shuffler routing validates and round-trips at format 71, rejected below", async () => {
  expect(validateRouting(routing, new Set(["sound"])).shufflers?.[0].settings).toEqual(defaultShuffler);
  const file = await createProjectFile([sound], [source], 120, routing);
  const read = await readProjectFile(new File([file], "x.soundthing"));
  expect(read.routing?.shufflers?.[0].settings).toEqual(defaultShuffler);
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(entries["manifest.json"]));
  expect(manifest.version).toBe(71);
  manifest.version = 70;
  entries["manifest.json"] = strToU8(JSON.stringify(manifest));
  const downgraded = zipSync(entries);
  await expect(readProjectFile(new File([downgraded], "x.soundthing")))
    .rejects.toThrow(/invalid effect settings|BufferShuffler requires/);
});
