import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { noteLinkTargets, validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { defaultInstrument } from "../../src/audio/instrumentSettings";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("note forwarding fans out, chains, and cycles visit once", () => {
  const links = [
    { sourceId: "a", targetId: "b" },
    { sourceId: "a", targetId: "c" },
    { sourceId: "b", targetId: "d" },
    { sourceId: "d", targetId: "a" }, // cycle back to the source
    { sourceId: "c", targetId: "b" }, // already reached
  ];
  expect(noteLinkTargets(links, "a")).toEqual(["b", "c", "d"]);
  expect(noteLinkTargets(links, "d")).toEqual(["a", "b", "c"]);
  expect(noteLinkTargets([{ sourceId: "a", targetId: "a" }], "a")).toEqual([]);
  expect(noteLinkTargets(undefined, "a")).toEqual([]);
});

const graph: RoutingGraph = {
  filters: [], routes: [],
  noteLinks: [{ sourceId: "inst-a", targetId: "inst-b" }],
};
const playable = new Set(["inst-a", "inst-b"]);

test("note links validate endpoints, duplicates and self links", () => {
  expect(validateRouting(graph, playable, playable, true, true, true, true, true, true, true, true, true, playable))
    .toMatchObject(graph);
  const bad = (noteLinks: RoutingGraph["noteLinks"]) => () =>
    validateRouting({ ...graph, noteLinks }, playable, playable, true, true, true, true, true, true, true, true, true, playable);
  expect(bad([{ sourceId: "inst-a", targetId: "missing" }])).toThrow(/invalid note connection/);
  expect(bad([{ sourceId: "inst-a", targetId: "inst-a" }])).toThrow(/invalid note connection/);
  expect(bad([...graph.noteLinks!, ...graph.noteLinks!])).toThrow(/invalid note connection/);
  // Older formats reject note links outright.
  expect(() => validateRouting(graph, playable, playable, true, true, true, true, true, true, true, true, false, playable))
    .toThrow(/invalid effect settings/);
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source: AudioSourceRecord = {
  id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }),
};
const instrument = (id: string): StoredSoundThing => ({
  id, sourceId: source.id, sourceName: `${id}.wav`, duration: 1, waveform: source.waveform,
  position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: false,
  sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1,
  mode: "instrument", instrument: defaultInstrument,
});

test("note wires round-trip at format 48 and are rejected below it", async () => {
  const archive = await createProjectFile(
    [instrument("inst-a"), instrument("inst-b")], [source], 120,
    { filters: [], routes: [], noteLinks: [{ sourceId: "inst-a", targetId: "inst-b" }] });
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(48);
  const read = await readProjectFile(archive);
  expect(read.routing?.noteLinks).toEqual([{ sourceId: "inst-a", targetId: "inst-b" }]);

  manifest.version = 47;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  const downgraded = new Blob([zipSync(files)], { type: "application/zip" });
  await expect(readProjectFile(downgraded)).rejects.toThrow(/invalid effect settings|Note wires require project format 48/);
});
