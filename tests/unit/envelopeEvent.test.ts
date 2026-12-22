import { describe, expect, it } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { defaultEnvelope, envelopeStep, isStoredModulator } from "../../src/audio/modulation";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import { defaultFilter } from "../../src/audio/routing";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

describe("envelope follower step", () => {
  it("rises with attack, falls with release, scales by gain", () => {
    const settings = { ...defaultEnvelope, attackMs: 0, releaseMs: 100, gain: 100 };
    expect(envelopeStep(0, 0.25, settings, 33)).toBeCloseTo(0.5, 9);
    expect(envelopeStep(0, 1, settings, 33)).toBe(1);
    const falling = envelopeStep(1, 0, settings, 100);
    expect(falling).toBeCloseTo(Math.exp(-1), 6);
    expect(envelopeStep(0, 0.25, { ...settings, gain: 200 }, 33)).toBe(1);
    expect(envelopeStep(0, Number.NaN, settings, 33)).toBe(0);
  });
  it("validates stored envelope settings", () => {
    const card = { id: "env", name: "Envelope 1", position: { x: 0, y: 0 }, settings: defaultEnvelope };
    expect(isStoredModulator(card)).toBe(true);
    expect(isStoredModulator({ ...card, settings: { ...defaultEnvelope, gain: 999 } })).toBe(false);
    expect(isStoredModulator({ ...card, settings: { ...defaultEnvelope, attackMs: -1 } })).toBe(false);
  });
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source: AudioSourceRecord = {
  id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }),
};
const thing: StoredSoundThing = {
  id: "thing", sourceId: source.id, sourceName: source.name, duration: 1,
  waveform: source.waveform, position: { x: 0, y: 0 }, playbackRate: 1,
  volumeDb: -6, loop: true, sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1,
};
const routing = {
  filters: [{ id: "filter", name: "Filter 1", position: { x: 700, y: 0 }, settings: defaultFilter }],
  routes: [{ soundId: "thing", filterId: "filter" }],
  controls: [{ sourceId: "thing", targetId: "env" }],
  modulators: [{ id: "env", name: "Envelope 1", position: { x: 350, y: 0 }, settings: defaultEnvelope }],
  modulations: [{ sourceId: "env", targetId: "filter", parameter: "cutoff" as const }],
  eventLinks: [{ sourceId: "thing", targetId: "filter", trigger: "loop" as const, action: "bypass" as const }],
};

describe("envelope + event wire project format", () => {
  it("round-trips at format 84 and is rejected below it", async () => {
    const archive = await createProjectFile([thing], [source], 120, routing);
    const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
    const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
    expect(manifest.version).toBe(84);
    const imported = await readProjectFile(new File([archive], "env.soundthing"));
    expect(imported.routing?.eventLinks).toEqual(routing.eventLinks);
    expect(imported.routing?.controls).toEqual(routing.controls);
    expect(imported.routing?.modulators?.[0].settings).toEqual(defaultEnvelope);
    manifest.version = 83;
    contents["manifest.json"] = strToU8(JSON.stringify(manifest));
    await expect(readProjectFile(new File([zipSync(contents)], "old.soundthing")))
      .rejects.toThrow(/format 84|invalid event/);
  });
});
