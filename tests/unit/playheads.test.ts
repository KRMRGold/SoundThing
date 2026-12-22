import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  defaultPlayhead, normalizePlayheads, playheadPositionAt, validPlayheads,
} from "../../src/audio/playheads";
import { randomizedCard } from "../../src/audio/randomize";
import { noteHeadSpecs } from "../../src/audio/noteVoices";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("extra playheads normalize, clamp and cap at three", () => {
  expect(normalizePlayheads(undefined)).toBeUndefined();
  expect(normalizePlayheads([])).toBeUndefined();
  expect(normalizePlayheads([{ start: -1, end: 2, speed: 9, direction: -1, pan: 300 }]))
    .toEqual([{ start: 0, end: 1, speed: 2, direction: -1, pan: 100 }]);
  expect(normalizePlayheads(Array.from({ length: 5 }, () => defaultPlayhead()))).toHaveLength(3);
  expect(normalizePlayheads([{ start: 0.5, end: 0.5, speed: 1, direction: 1, pan: 0 }])?.[0].end)
    .toBeCloseTo(0.51);
  expect(validPlayheads([defaultPlayhead()])).toBe(true);
  expect(validPlayheads([{ start: 0.5, end: 1, speed: 3, direction: 1, pan: 0 }])).toBe(false);
  expect(validPlayheads([])).toBe(false);
});

test("head position loops its own region at its own speed/direction", () => {
  const head = { start: 0.5, end: 1, speed: 0.5, direction: 1 as const, pan: 70 };
  // 4s source: region 2-4s at half speed takes 4s per pass.
  expect(playheadPositionAt(head, 4, 0)).toBe(2);
  expect(playheadPositionAt(head, 4, 2)).toBe(3);
  expect(playheadPositionAt(head, 4, 4)).toBe(2);
  const reverse = { ...head, direction: -1 as const, speed: 1 };
  expect(playheadPositionAt(reverse, 4, 0)).toBe(4);
  expect(playheadPositionAt(reverse, 4, 1)).toBe(3);
  expect(playheadPositionAt(reverse, 4, 2)).toBe(4);
});

test("randomize rolls existing heads and keeps the count", () => {
  let seed = 7;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) {
    const rolled = randomizedCard({
      sourceId: "tone", duration: 4, sampleStart: 0, sampleEnd: 4, loopStart: 0, loopEnd: 4,
      playbackRate: 1, volumeDb: -6, loop: true,
      playheads: [defaultPlayhead(), defaultPlayhead([defaultPlayhead()])],
    }, rng);
    expect(rolled.playheads).toHaveLength(2);
    expect(validPlayheads(rolled.playheads)).toBe(true);
  }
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
  playheads: [{ start: 0.5, end: 1, speed: 0.5, direction: -1, pan: 70 }],
};

test("multi-playhead round-trips at format 65 and is rejected below it", async () => {
  const archive = await createProjectFile([sound], [source], 120);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(65);
  const imported = await readProjectFile(new File([archive], "heads.soundthing"));
  expect(imported.soundThings[0].playheads).toEqual(sound.playheads);

  manifest.version = 64;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  const downgraded = new Blob([zipSync(files)], { type: "application/zip" });
  await expect(readProjectFile(new File([downgraded], "old.soundthing")))
    .rejects.toThrow(/format 65/);
});

test("note head specs map fractions to source seconds for note triggering", () => {
  expect(noteHeadSpecs(undefined, 4)).toEqual([]);
  expect(noteHeadSpecs([{ start: 0.5, end: 1, speed: 0.5, direction: -1, pan: 70, phase: 0.25 }], 4))
    .toEqual([{ start: 2, end: 4, speed: 0.5, pan: 70, phase: 0.25, direction: -1 }]);
  expect(noteHeadSpecs([defaultPlayhead()], 0)).toEqual([]);
});
