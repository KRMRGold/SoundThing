import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { defaultResonator, isResonatorSettings, noteFrequency, resonatorFrequencies } from "../../src/audio/resonator";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";

test("resonator settings validate", () => {
  expect(isResonatorSettings(defaultResonator)).toBe(true);
  expect(isResonatorSettings({ ...defaultResonator, mode: "tape" })).toBe(false);
  expect(isResonatorSettings({ ...defaultResonator, chordNotes: [] })).toBe(false);
  expect(isResonatorSettings({ ...defaultResonator, chordNotes: [57, 57] })).toBe(false);
  expect(isResonatorSettings({ ...defaultResonator, decay: 20 })).toBe(false);
  expect(isResonatorSettings({ ...defaultResonator, outputGainDb: 30 })).toBe(false);
});

test("resonator frequencies per mode", () => {
  expect(resonatorFrequencies({ ...defaultResonator, mode: "note", rootNote: 69 })).toEqual([440]);
  expect(resonatorFrequencies(defaultResonator)).toEqual([57, 60, 64].map(noteFrequency));
  const harmonic = resonatorFrequencies({ ...defaultResonator, mode: "harmonic", rootNote: 45 });
  expect(harmonic).toHaveLength(6);
  expect(harmonic[1] / harmonic[0]).toBeCloseTo(2);
  expect(harmonic[2] / harmonic[0]).toBeCloseTo(3);
  expect(resonatorFrequencies({ ...defaultResonator, mode: "midi" }, [60, 64, 67]))
    .toEqual([60, 64, 67].map(noteFrequency));
  // No held notes yet: root fallback so the card still rings.
  expect(resonatorFrequencies({ ...defaultResonator, mode: "midi" })).toEqual([noteFrequency(57)]);
});

test("resonator modulation + randomize stay valid", () => {
  for (const parameter of ["resonatorDecay", "resonatorDamping", "resonatorBrightness", "mix", "outputGain"] as const) {
    expect(acceptsModulation("resonator", parameter)).toBe(true);
  }
  let seed = 7;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) expect(isResonatorSettings(randomizeEffect(defaultResonator, rng))).toBe(true);
});

import { makeToneWav } from "../fixtures/audio";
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
  resonators: [{ id: "res1", name: "Resonator 1", position: { x: 600, y: 0 }, settings: defaultResonator }],
  routes: [{ soundId: "sound", filterId: "res1" }],
};

test("resonator routing validates and is rejected for older formats", () => {
  expect(validateRouting(routing, new Set(["sound"])).resonators?.[0].settings).toEqual(defaultResonator);
  expect(() => validateRouting(routing, new Set(["sound"]), new Set(["sound"]),
    true, true, true, true, true, true, true, true, true, new Set(["sound"]), true, false))
    .toThrow(/invalid effect settings/);
});

test("resonator round-trips at format 62 and is rejected below it", async () => {
  const archive = await createProjectFile([sound], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(62);
  const read = await readProjectFile(archive);
  expect(read.routing?.resonators?.[0].settings).toEqual(defaultResonator);

  manifest.version = 61;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/invalid effect settings|Resonator requires/);
});
