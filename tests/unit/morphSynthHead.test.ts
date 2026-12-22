import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { defaultMorph, validMorph, type MorphSettings } from "../../src/audio/morph";
import { analyzeSampleToSynth, isSynthSettings, defaultSynth } from "../../src/audio/synth";
import { normalizePlayheads, validPlayheads } from "../../src/audio/playheads";
import { noteHeadSpecs } from "../../src/audio/noteVoices";
import { morphCaptureCard } from "../../src/cardParameters";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import type { SoundThingData } from "../../src/cardTypes";

test("head pitch/hold/speedEnd normalize and reach note specs", () => {
  const heads = normalizePlayheads([
    { start: 0.5, end: 1, speed: 0.5, direction: 1, pan: 70, pitch: 12, hold: true, speedEnd: 1 },
    { start: 0, end: 0.5, speed: 1, direction: 1, pan: 0, pitch: 0, speedEnd: 1 },
  ]);
  expect(heads?.[0]).toMatchObject({ pitch: 12, hold: true, speedEnd: 1 });
  // Defaults are omitted so old projects stay byte-identical.
  expect(heads?.[1]).toEqual({ start: 0, end: 0.5, speed: 1, direction: 1, pan: 0 });
  expect(validPlayheads(heads)).toBe(true);
  const specs = noteHeadSpecs(heads, 4);
  expect(specs[0]).toMatchObject({ pitch: 12, hold: true, speedEnd: 1 });
});

test("morph captures device macros and validates auto-mutate", () => {
  const data = {
    sourceId: "", device: {
      childIds: [],
      macros: [10, 20, 30, 40].map((value, index) => ({
        name: `M${index + 1}`, value, targets: [],
      })),
    },
  } as unknown as SoundThingData;
  expect(morphCaptureCard(data)?.params).toEqual({
    macro1: 10, macro2: 20, macro3: 30, macro4: 40,
  });
  expect(validMorph({ ...defaultMorph, autoMutate: true, autoMutateBars: 4 })).toBe(true);
  expect(validMorph({ ...defaultMorph, autoMutateBars: 99 })).toBe(false);
});

test("manual root and cycle re-analysis", () => {
  const rate = 44100;
  const samples = new Float32Array(rate);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    samples[i] = 0.6 * Math.sin(2 * Math.PI * 220 * t)
      + 0.3 * Math.sin(2 * Math.PI * 440 * t);
  }
  const manual = analyzeSampleToSynth([samples], rate, 0, 1, { rootNote: 57, cycle: 0.5 });
  expect(manual.settings.rootNote).toBe(57);
  expect(manual.confident).toBe(true);
  expect(manual.settings.harmonics[0]).toBeGreaterThan(0.8);
  expect(manual.settings.harmonics[1]).toBeGreaterThan(0.3);
  expect(isSynthSettings({
    ...defaultSynth,
    origin: { sourceId: "src-1", start: 0, end: 1, cycle: 0.5 },
  })).toBe(true);
  expect(isSynthSettings({
    ...defaultSynth,
    origin: { sourceId: "", start: 0, end: 1, cycle: 0 },
  })).toBe(false);
});

test("format 92 round-trips and rejects at 91", async () => {
  const morph: MorphSettings = {
    ...defaultMorph, autoMutate: true, autoMutateBars: 2,
    states: [{ device: { params: { macro1: 25 } } }, null, null, null],
  };
  const card: StoredSoundThing = {
    id: "morph-1", sourceId: "", sourceName: "Morph 1", duration: 0, waveform: [],
    position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: false,
    sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, mode: "empty", morph,
  };
  const file = await createProjectFile([card], [], 120);
  const restored = await readProjectFile(new File([file], "m.soundthing"));
  expect(restored.soundThings[0].morph).toEqual(morph);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(92);
  manifest.version = 91;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "old.soundthing")))
    .rejects.toThrow(/format 92/);
});
