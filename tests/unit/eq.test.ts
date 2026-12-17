import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { defaultEq, eqResponseDb, isEqSettings, type EqSettings } from "../../src/audio/eq";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

const boosted: EqSettings = {
  type: "eq",
  bands: [
    { frequency: 100, gainDb: 6, q: 0.7 },
    { frequency: 400, gainDb: -6, q: 2 },
    { frequency: 1_600, gainDb: 9, q: 1 },
    { frequency: 6_400, gainDb: 4, q: 0.7 },
  ],
  bypass: false,
};

test("EQ settings validate bands and ranges", () => {
  expect(isEqSettings(defaultEq)).toBe(true);
  expect(isEqSettings(boosted)).toBe(true);
  expect(isEqSettings({ ...boosted, bands: boosted.bands.slice(0, 3) })).toBe(false);
  expect(isEqSettings({ ...boosted, bands: boosted.bands.map((band, i) => i ? band : { ...band, gainDb: 19 }) })).toBe(false);
  expect(isEqSettings({ ...boosted, bands: boosted.bands.map((band, i) => i ? band : { ...band, frequency: 10 }) })).toBe(false);
  expect(isEqSettings({ ...boosted, bands: boosted.bands.map((band, i) => i ? band : { ...band, q: 0 }) })).toBe(false);
  expect(isEqSettings({ ...boosted, outputGainDb: 30 })).toBe(false);
});

test("EQ response matches band gains at their frequencies", () => {
  // Flat default is 0 dB everywhere; bypass is flat too.
  for (const frequency of [20, 100, 1_000, 20_000]) {
    expect(eqResponseDb(defaultEq, frequency)).toBeCloseTo(0, 6);
    expect(eqResponseDb({ ...boosted, bypass: true }, frequency)).toBe(0);
  }
  // Peaking band reaches its full gain at its center frequency
  // (other bands contribute a little, so allow slack).
  expect(eqResponseDb(boosted, 1_600)).toBeGreaterThan(7);
  expect(eqResponseDb(boosted, 400)).toBeLessThan(-3);
  // Shelves approach full gain far from the corner, half at the corner.
  const lowOnly: EqSettings = { ...defaultEq, bands: [
    { frequency: 100, gainDb: 12, q: 0.7 }, ...defaultEq.bands.slice(1)] as EqSettings["bands"] };
  expect(eqResponseDb(lowOnly, 20)).toBeGreaterThan(11);
  expect(eqResponseDb(lowOnly, 100)).toBeCloseTo(6, 0);
  expect(eqResponseDb(lowOnly, 20_000)).toBeCloseTo(0, 1);
  const highOnly: EqSettings = { ...defaultEq, bands: [
    ...defaultEq.bands.slice(0, 3), { frequency: 6_400, gainDb: -12, q: 0.7 }] as EqSettings["bands"] };
  expect(eqResponseDb(highOnly, 20_000)).toBeLessThan(-10);
  expect(eqResponseDb(highOnly, 20)).toBeCloseTo(0, 1);
  // Narrower Q concentrates the peak.
  const narrow: EqSettings = { ...defaultEq, bands: [
    defaultEq.bands[0], { frequency: 1_000, gainDb: 12, q: 8 },
    defaultEq.bands[2], defaultEq.bands[3]] as EqSettings["bands"] };
  const wide: EqSettings = { ...narrow, bands: [
    defaultEq.bands[0], { frequency: 1_000, gainDb: 12, q: 0.5 },
    defaultEq.bands[2], defaultEq.bands[3]] as EqSettings["bands"] };
  expect(eqResponseDb(narrow, 2_000)).toBeLessThan(eqResponseDb(wide, 2_000));
});

test("EQ band frequency and gain are modulation targets", () => {
  for (const parameter of ["eqBand1Frequency", "eqBand1Gain", "eqBand4Frequency", "eqBand4Gain", "outputGain"] as const) {
    expect(acceptsModulation("eq", parameter)).toBe(true);
  }
  expect(acceptsModulation("filter", "eqBand1Gain")).toBe(false);
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source: AudioSourceRecord = {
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
  eqs: [{ id: "eq1", name: "EQ 1", position: { x: 600, y: 0 }, settings: boosted }],
  routes: [{ soundId: "sound", filterId: "eq1" }],
};

test("EQ routing validates and is rejected for older formats", () => {
  expect(validateRouting(routing, new Set(["sound"])).eqs?.[0].settings).toEqual(boosted);
  expect(() => validateRouting(routing, new Set(["sound"]), new Set(["sound"]),
    true, true, true, true, true, true, true, true, true, new Set(["sound"]), false)).toThrow(/invalid effect settings/);
});

test("EQ round-trips at format 50 and is rejected below it", async () => {
  const archive = await createProjectFile([sound], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(50);
  const read = await readProjectFile(archive);
  expect(read.routing?.eqs?.[0].settings).toEqual(boosted);

  manifest.version = 49;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/invalid effect settings|EQ requires/);

  // No EQ keeps the older format.
  const plain = await createProjectFile([sound], [source], 120);
  const plainManifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await plain.arrayBuffer()))["manifest.json"]));
  expect(plainManifest.version).toBeLessThan(50);
});
