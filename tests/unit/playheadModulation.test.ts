import { describe, expect, it } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { phaseModulationValue } from "../../src/audio/modulation";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import { defaultFilter } from "../../src/audio/routing";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

describe("playhead phase modulation value", () => {
  const route = { sourceId: "loop", targetId: "filter", parameter: "cutoff" as const };
  it("sweeps the full log range Start to End", () => {
    expect(phaseModulationValue(route, 0, 1000)).toBeCloseTo(20, 5);
    expect(phaseModulationValue(route, 1, 1000)).toBeCloseTo(20_000, 3);
    expect(phaseModulationValue(route, 0.5, 1000)).toBeCloseTo(Math.sqrt(20 * 20_000), 3);
  });
  it("strength blends from the base position and inverted runs backwards", () => {
    const base = Math.sqrt(20 * 20_000); // log midpoint
    expect(phaseModulationValue({ ...route, strength: 50 }, 1, base))
      .toBeCloseTo(20 * (20_000 / 20) ** 0.75, 3);
    expect(phaseModulationValue({ ...route, inverted: true }, 0, base)).toBeCloseTo(20_000, 3);
    expect(phaseModulationValue({ ...route, inverted: true }, 1, base)).toBeCloseTo(20, 5);
  });
  it("clamps phase and linear ranges", () => {
    const pan = { sourceId: "loop", targetId: "loop", parameter: "pan" as const };
    expect(phaseModulationValue(pan, 2, 0)).toBe(1);
    expect(phaseModulationValue(pan, -1, 0)).toBe(-1);
    expect(phaseModulationValue(pan, 0.25, 0)).toBeCloseTo(-0.5, 9);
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
  modulations: [{ sourceId: "thing", targetId: "filter", parameter: "cutoff" as const, inverted: true }],
};

describe("playhead modulation project format", () => {
  it("round-trips at format 83 and is rejected below it", async () => {
    const archive = await createProjectFile([thing], [source], 120, routing);
    const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
    const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
    expect(manifest.version).toBe(83);
    const imported = await readProjectFile(new File([archive], "phase.soundthing"));
    expect(imported.routing?.modulations).toEqual(routing.modulations);
    manifest.version = 82;
    contents["manifest.json"] = strToU8(JSON.stringify(manifest));
    await expect(readProjectFile(new File([zipSync(contents)], "old.soundthing")))
      .rejects.toThrow("incompatible modulation");
  });
});
