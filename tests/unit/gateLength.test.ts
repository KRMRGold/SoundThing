import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { gateReleaseTime } from "../../src/audio/noteVoices";
import { defaultInstrument, normalizeGateLength, normalizeInstrumentSettings, validGateLength } from "../../src/audio/instrumentSettings";
import { normalizeDrumRack, validPadVoiceSettings } from "../../src/audio/drumRack";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("gate timing is a percent of the region at playback rate", () => {
  expect(gateReleaseTime(10, 2, 1, 25)).toBe(10.5);
  expect(gateReleaseTime(10, 2, 2, 25)).toBe(10.25); // octave up: region plays twice as fast
  expect(gateReleaseTime(10, 2, 0.5, 50)).toBe(12);
  expect(gateReleaseTime(10, 2, 1, 100)).toBe(Infinity);
  expect(gateReleaseTime(10, 2, 1, 1)).toBeCloseTo(10.1); // clamped to 5%
});

test("gate length settings normalize and validate", () => {
  expect(normalizeGateLength(undefined)).toEqual({});
  expect(normalizeGateLength(100)).toEqual({});
  expect(normalizeGateLength(40)).toEqual({ gateLength: 40 });
  expect(normalizeGateLength(1)).toEqual({ gateLength: 5 });
  expect(validGateLength(5)).toBe(true);
  expect(validGateLength(4)).toBe(false);
  expect(validGateLength(101)).toBe(false);
  expect(normalizeInstrumentSettings({ gateLength: 30 }).gateLength).toBe(30);
  expect(normalizeInstrumentSettings({}).gateLength).toBeUndefined();
  const rack = normalizeDrumRack({ mode: "manual", sensitivity: 60, bpm: 120, beatDivision: 1, regions: 4,
    pads: [{ start: 0, volumeDb: 0, choke: 0, gateLength: 20 }] }, 0, 1);
  expect(rack.pads[0].gateLength).toBe(20);
  expect(validPadVoiceSettings({ gateLength: 20 }, true, true, false, false, false, true)).toBe(true);
  expect(validPadVoiceSettings({ gateLength: 20 }, true, true)).toBe(false); // older format
  expect(validPadVoiceSettings({ gateLength: 2 }, true, true, false, false, false, true)).toBe(false);
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source: AudioSourceRecord = {
  id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }),
};
const instrument = (gateLength?: number): StoredSoundThing => ({
  id: "inst", sourceId: source.id, sourceName: "inst.wav", duration: 1, waveform: source.waveform,
  position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: false,
  sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1,
  mode: "instrument", instrument: { ...defaultInstrument, gateLength },
});

test("gate length round-trips at format 49 and is rejected below it", async () => {
  const archive = await createProjectFile([instrument(25)], [source], 120);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(49);
  const read = await readProjectFile(archive);
  expect(read.soundThings[0].instrument?.gateLength).toBe(25);

  manifest.version = 48;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/invalid instrument settings/);

  // Default gate writes no gateLength and keeps the older format.
  const plain = await createProjectFile([instrument()], [source], 120);
  const plainManifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await plain.arrayBuffer()))["manifest.json"]));
  expect(plainManifest.version).toBeLessThan(49);
});
