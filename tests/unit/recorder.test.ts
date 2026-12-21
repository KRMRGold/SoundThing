import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  defaultRecorder, isRecorderSettings, recorderPeaks, wrapTapePosition, writeTapeChunk,
} from "../../src/audio/recorder";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { referencedSourceIds, remapRoutingSources } from "../../src/storage/sourceReferences";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("live meter invalidates both sides of a reverse tape wrap", () => {
  const dirty = new Uint8Array(4);
  writeTapeChunk([new Float32Array(12)], 0, [new Float32Array(3)], -1, 0, 1, 0, 12, true, dirty);
  expect([...dirty]).toEqual([1, 0, 0, 1]);
});

test("recorder settings validate", () => {
  expect(isRecorderSettings(defaultRecorder)).toBe(true);
  expect(isRecorderSettings({ ...defaultRecorder, speed: -50, feedback: 0 })).toBe(true);
  expect(isRecorderSettings({ ...defaultRecorder, feedback: 100 })).toBe(false);
  expect(isRecorderSettings({ ...defaultRecorder, loopStart: 8, loopEnd: 8 })).toBe(false);
  expect(isRecorderSettings({ ...defaultRecorder, tracks: defaultRecorder.tracks.slice(0, 3) })).toBe(false);
  expect(isRecorderSettings({
    ...defaultRecorder,
    tracks: defaultRecorder.tracks.map((track, index) => index === 0
      ? { ...track, sourceId: "tape-1", peaks: [0.5, 1] } : track),
  })).toBe(true);
  expect(isRecorderSettings({
    ...defaultRecorder,
    tracks: defaultRecorder.tracks.map((track, index) => index === 0
      ? { ...track, peaks: [2] } : track),
  })).toBe(false);
});

test("tape writes at speed with feedback overdub and loop wrap", () => {
  const track = [new Float32Array(16), new Float32Array(16)];
  const input = [new Float32Array(8).fill(0.5), new Float32Array(8).fill(0.25)];
  // Half speed: 8 input frames occupy 4 tape frames.
  let next = writeTapeChunk(track, 0, input, 0.5, 0, 1, 0, 16, true);
  expect(next).toBe(4);
  expect([...track[0].slice(0, 5)]).toEqual([0.5, 0.5, 0.5, 0.5, 0]);
  // Feedback 50%: old tape decays under the new pass.
  next = writeTapeChunk(track, 0, input, 0.5, 0.5, 1, 0, 16, true);
  expect(track[0][0]).toBeCloseTo(0.75);
  // Reverse writes backwards from the start frame.
  const reversed = [new Float32Array(16), new Float32Array(16)];
  next = writeTapeChunk(reversed, 8, input, -1, 0, 1, 0, 16, true);
  expect(next).toBe(0);
  expect(reversed[0][8]).toBe(0.5);
  expect(reversed[0][1]).toBe(0.5);
  // Loop region wraps the write head.
  const wrapped = [new Float32Array(16), new Float32Array(16)];
  next = writeTapeChunk(wrapped, 14, input, 1, 0, 1, 0, 16, true);
  expect(next).toBe(22);
  expect(wrapped[0][14]).toBe(0.5);
  expect(wrapped[0][5]).toBe(0.5);
  expect(wrapTapePosition(9, 0, 8, true)).toBe(1);
  expect(wrapTapePosition(-1, 0, 8, true)).toBe(7);
  expect(wrapTapePosition(99, 0, 8, false)).toBe(30);
  expect(recorderPeaks(track, 4)).toHaveLength(4);
});

test("recorder modulation, randomize and sequencer locks stay valid and keep tape", () => {
  for (const parameter of ["recorderSpeed", "recorderFeedback", "recorderInput", "mix", "outputGain"] as const) {
    expect(acceptsModulation("recorder", parameter)).toBe(true);
  }
  expect(defaultEffectParameter(defaultRecorder)).toBe("mix");
  const locked = applyEffectLock(defaultRecorder, "recorderSpeed", 25);
  expect(locked.type === "recorder" && locked.speed).toBe(-100);
  const withTape = {
    ...defaultRecorder,
    tracks: defaultRecorder.tracks.map((track, index) => index === 0
      ? { ...track, sourceId: "tape-1", peaks: [0.5], muted: true } : track),
  };
  let seed = 7;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) {
    const rolled = randomizeEffect(withTape, rng);
    expect(isRecorderSettings(rolled)).toBe(true);
    expect(rolled.type === "recorder" && rolled.tracks[0].sourceId).toBe("tape-1");
    expect(rolled.type === "recorder" && rolled.tracks[0].muted).toBe(true);
  }
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source = {
  id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }),
};
const tapeSource = {
  id: "tape-1", name: "Recorder 1 track 1.wav", mimeType: "audio/wav", size: tone.length,
  duration: 30, waveform: [0.5], blob: new Blob([tone], { type: "audio/wav" }),
};
const sound: StoredSoundThing = {
  id: "sound", sourceId: source.id, sourceName: "tone.wav", duration: 1, waveform: source.waveform,
  position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: true,
  sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1,
};
const recorderSettings = {
  ...defaultRecorder, loopEnd: 4,
  tracks: defaultRecorder.tracks.map((track, index) => index === 0
    ? { ...track, sourceId: "tape-1", peaks: [0.1, 0.9, 0.2] } : track),
};
const routing: RoutingGraph = {
  filters: [],
  recorders: [{ id: "rec1", name: "Recorder 1", position: { x: 700, y: 0 }, settings: recorderSettings }],
  routes: [{ soundId: "sound", filterId: "rec1" }],
};

test("recorder routing validates, track sources are referenced and remapped", () => {
  expect(validateRouting(routing, new Set(["sound"])).recorders?.[0].settings).toEqual(recorderSettings);
  expect(() => validateRouting(routing, new Set(["sound"]), new Set(["sound"]),
    true, true, true, true, true, true, true, true, true, new Set(["sound"]), true, true, true, false))
    .toThrow(/invalid effect settings/);
  expect(referencedSourceIds([], routing).has("tape-1")).toBe(true);
  const remapped = remapRoutingSources(routing, new Map([["tape-1", "tape-2"]]));
  expect(remapped?.recorders?.[0].settings.tracks[0].sourceId).toBe("tape-2");
});

test("recorder round-trips at format 66 with its tape audio and is rejected below it", async () => {
  const archive = await createProjectFile([sound], [source, tapeSource], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(66);
  expect(manifest.audioSources.map((entry: { id: string }) => entry.id).sort()).toEqual(["tape-1", "tone"]);
  const read = await readProjectFile(archive);
  expect(read.routing?.recorders?.[0].settings).toEqual(recorderSettings);

  manifest.version = 65;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/invalid effect settings|Recorder requires/);
});
