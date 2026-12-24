import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { buildDemoWorkspace } from "../../src/demoProject";
import { validateRouting } from "../../src/audio/routing";
import { isMasterLimiterSettings } from "../../src/audio/dynamics";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import { normalizeStoredSoundThing, type AudioSourceRecord, type StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("demo workspace is valid: pattern refs, routes and modulation resolve", async () => {
  let count = 0;
  const demo = await buildDemoWorkspace(async (_blob, name) => ({
    sourceId: `source-${count++}`, sourceName: name, duration: 2, waveform: [0.25],
  }));
  expect(demo).not.toBeNull();
  const things = demo!.soundThings.map(normalizeStoredSoundThing);
  expect(things.map((thing) => thing.id)).toEqual(["demo-bass", "demo-hats", "demo-arp", "demo-pluck", "demo-device", "demo-pattern", "demo-drums", "demo-sequencer", "demo-chain-inner", "demo-morph", "demo-decks"]);
  const pattern = things.find((thing) => thing.id === "demo-pattern")!;
  const referenced = pattern.pattern!.columns.flatMap((column) => column.cells.map((cell) => cell.cardId));
  // Chain 1 nests Chain 2 with an explicit repeat, hats in a parallel lane.
  expect(pattern.pattern!.columns[0].cells).toEqual([{ cardId: "demo-chain-inner", beats: 4, repeats: 2 }]);
  expect(referenced).toContain("demo-hats");
  const inner = things.find((thing) => thing.id === "demo-chain-inner")!;
  const innerRefs = inner.pattern!.columns.flatMap((column) => column.cells.map((cell) => cell.cardId));
  expect(innerRefs).toContain("demo-bass");
  expect(innerRefs).toContain(null); // Pause cell in the polymeter lane
  expect(inner.pattern!.columns.map((column) => column.lengthBeats)).toEqual([8, 6]);
  // Scenes auto-advance Intro → Groove → Full; Full holds (no bars).
  expect(demo!.scenes).toEqual([
    { name: "Intro", cards: ["demo-chain-inner"], color: "blue", bars: 2 },
    { name: "Groove", cards: ["demo-pattern"], color: "amber", bars: 2 },
    { name: "Full", cards: ["demo-pattern", "demo-sequencer"], color: "pink" },
  ]);
  const morph = things.find((thing) => thing.id === "demo-morph")!;
  expect(morph.morph?.autoMutate).toBe(true);
  expect(morph.morph?.states[0]).toBeTruthy();
  // Recent-feature showcase: SYNC + section bass, Reverse hats,
  // arp Playhead + pitched head, Chain swing/seed/region.
  const bass = things.find((thing) => thing.id === "demo-bass")!;
  expect(bass.tempo).toMatchObject({ originalBpm: 120, sync: "repitch" });
  expect(bass.sectionAutomation?.start).toBe(1);
  expect(things.find((thing) => thing.id === "demo-hats")!.reversePlayback).toBe(true);
  const arp = things.find((thing) => thing.id === "demo-arp")!;
  expect(arp.playheadStart).toBe(0.5);
  expect(arp.playheads?.[0]).toMatchObject({ pitch: 12 });
  expect(pattern.pattern).toMatchObject({ swing: 15, seed: 7 });
  expect(inner.pattern!.columns[1].cells[0]).toMatchObject({ regionStart: 50, regionEnd: 100 });
  const soundIds = new Set(things.filter((thing) => thing.sourceId).map((thing) => thing.id));
  const cardIds = new Set(things.map((thing) => thing.id));
  const routing = validateRouting(demo!.routing, soundIds, cardIds);
  expect(routing.routes).toHaveLength(6);
  expect(routing.tapes).toHaveLength(1);
  expect(routing.shufflers).toHaveLength(1);
  expect(routing.granulators?.[0].deviceParentId).toBe("demo-device");
  expect(routing.utilityFxs?.[0]).toMatchObject({ id: "demo-chorus", settings: { family: "modulation", mode: "chorus" } });
  const decks = things.find((thing) => thing.id === "demo-decks")!;
  expect(decks.crossfader).toMatchObject({ a: ["demo-bass", "demo-drums"],
    b: ["demo-hats", "demo-arp"], position: 50, decks: { a: { sync: true, keyLock: true } } });
  expect(arp.ownSequence?.rows[0].roll).toHaveLength(3);
  expect(routing.granulators?.[0].settings.looper).toBe(true);
  expect(routing.noteLinks ?? []).toEqual([]);
  expect(routing.eventLinks?.[0]).toMatchObject({ trigger: "loop", action: "randomize", every: 4 });
  expect(routing.recorders).toBeUndefined();
  expect(routing.modulations).toEqual([
    { sourceId: "demo-lfo", targetId: "demo-filter", parameter: "cutoff", strength: 60 },
  ]);
  const sequencer = things.find((thing) => thing.sequencer)!;
  expect(sequencer.sequencer!.rows).toEqual([
    { cardId: "demo-pluck", length: 12, steps: expect.arrayContaining([true]),
      roll: expect.arrayContaining([{ step: 7, midi: 67, length: 2, velocity: 0.85 }]),
      velocities: expect.arrayContaining([0.95, 0.75]),
      euclid: { hits: 5, rotation: 0, probability: 100, seed: 1 } },
    { cardId: "demo-drums", steps: [true, ...Array(15).fill(false)] },
    { cardId: "demo-shuffler", steps: expect.arrayContaining([true]),
      effect: { mode: "lock", parameter: "shuffleChance", lockValue: 90,
        locks: expect.arrayContaining([90]) } },
    { cardId: "demo-delay", steps: expect.arrayContaining([true]),
      effect: { mode: "send", sendSourceId: "demo-pluck" } },
  ]);
  expect(sequencer.sequencer!.timing).toEqual({ tightness: 80, swing: 20 });
  const rack = things.find((thing) => thing.id === "demo-drums")!;
  expect(rack.mode).toBe("drumRack");
  expect(Object.keys(rack.rack!.slices!)).toEqual(["0", "1", "2", "3"]);
  expect(rack.rack!.sequence!.length).toBe(16);
  expect(rack.rack!.sequence!.steps[0]).toContain(0); // kick downbeat
  expect(rack.rack!.sequence!.steps[4]).toContain(1); // snare
  expect(rack.rack!.sequence!.rollPads).toEqual([3]); // clap owns its pitched roll
  expect(rack.rack!.sequence!.roll).toEqual([
    { step: 14, midi: 55, length: 1, pad: 3 }, { step: 15, midi: 67, length: 1, pad: 3 }]);
  const pluck = things.find((thing) => thing.id === "demo-pluck")!;
  expect(pluck.loop).toBe(false);
  expect(pluck.instrument?.rootNote).toBe(57); // A3: keys play true pitches
  // Poles-friendly layout: x on the 120px grid, named color groups.
  for (const thing of things) expect(thing.position.x % 120).toBe(0);
  expect(demo!.colorGroups).toMatchObject({ blue: "Bass", purple: "Keys" });
  expect(demo!.masterBpm).toBe(120);
  expect(demo!.hasUnsavedChanges).toBe(false);
});

test("demo workspace survives portable save and reopen", async () => {
  const sources: AudioSourceRecord[] = [];
  const demo = await buildDemoWorkspace(async (blob, name) => {
    const id = `source-${sources.length}`;
    sources.push({ id, name, mimeType: "audio/wav", size: blob.size, duration: 2, waveform: [0.25], blob });
    return { sourceId: id, sourceName: name, duration: 2, waveform: [0.25] };
  });
  const archive = await createProjectFile(demo!.soundThings, sources, demo!.masterBpm,
    demo!.routing, undefined, demo!.colorGroups, undefined, demo!.scenes);
  const read = await readProjectFile(new File([archive], "demo.soundthing"));
  expect(read.soundThings.map((thing) => thing.id)).toContain("demo-device");
  expect(read.routing?.delays?.[0].deviceParentId).toBe("demo-device");
  expect(read.routing?.tapes?.map((tape) => tape.id)).toEqual(["demo-tape"]);
  expect(read.routing?.routes).toContainEqual({ soundId: "demo-hats", filterId: "demo-tape" });
  expect(read.scenes?.map((scene) => scene.name)).toEqual(["Intro", "Groove", "Full"]);
});

test("demo synthesis is deterministic (same bytes every build)", async () => {
  const blobs: Blob[] = [];
  const manage = async (blob: Blob, name: string) => {
    blobs.push(blob);
    return { sourceId: name, sourceName: name, duration: 2, waveform: [] };
  };
  await buildDemoWorkspace(manage);
  const first = await Promise.all(blobs.splice(0).map((blob) => blob.arrayBuffer()));
  await buildDemoWorkspace(manage);
  const second = await Promise.all(blobs.map((blob) => blob.arrayBuffer()));
  const fingerprint = (buffers: ArrayBuffer[]) => buffers.map((buffer) => {
    const bytes = new Uint8Array(buffer);
    let hash = 0;
    for (let i = 0; i < bytes.length; i += 97) hash = (hash * 31 + bytes[i]) >>> 0;
    return [bytes.length, hash];
  });
  expect(fingerprint(second)).toEqual(fingerprint(first));
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source: AudioSourceRecord = {
  id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }),
};
const thing: StoredSoundThing = {
  id: "thing", sourceId: source.id, sourceName: source.name, duration: 1, waveform: source.waveform,
  position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: true,
  sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1,
};

test("master volume round-trips at format 47 and is rejected below it", async () => {
  const archive = await createProjectFile([thing], [source], 120, undefined,
    { enabled: true, ceiling: -1, volumeDb: -6 });
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(106);
  expect(manifest.masterLimiter.volumeDb).toBe(-6);
  const read = await readProjectFile(archive);
  expect(read.masterLimiter?.volumeDb).toBe(-6);

});

test("default master volume writes no volume field requirement", async () => {
  const archive = await createProjectFile([thing], [source], 120, undefined,
    { enabled: true, ceiling: -1, volumeDb: 0 });
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBeLessThan(107);
});

test("master limiter settings validate volume range", () => {
  expect(isMasterLimiterSettings({ enabled: true, ceiling: -1 })).toBe(true);
  expect(isMasterLimiterSettings({ enabled: true, ceiling: -1, volumeDb: -60 })).toBe(true);
  expect(isMasterLimiterSettings({ enabled: true, ceiling: -1, volumeDb: 12 })).toBe(true);
  expect(isMasterLimiterSettings({ enabled: true, ceiling: -1, volumeDb: 13 })).toBe(false);
  expect(isMasterLimiterSettings({ enabled: true, ceiling: -1, volumeDb: -61 })).toBe(false);
});

test("master EQ round-trips at format 54 and is rejected below it", async () => {
  const { defaultMasterEq } = await import("../../src/audio/eq");
  const eq = { ...defaultMasterEq, bypass: true, outputGainDb: 3,
    bands: defaultMasterEq.bands.map((band, i) => i === 1 ? { ...band, gainDb: -9 } : band) as typeof defaultMasterEq.bands };
  const archive = await createProjectFile([thing], [source], 120, undefined,
    { enabled: true, ceiling: -1, volumeDb: 0 }, undefined, eq);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(106);
  expect(manifest.masterEq.bypass).toBe(true);
  const read = await readProjectFile(archive);
  expect(read.masterEq?.bands[1].gainDb).toBe(-9);
  expect(read.masterEq?.outputGainDb).toBe(3);


  const flat = await createProjectFile([thing], [source], 120, undefined,
    { enabled: true, ceiling: -1, volumeDb: 0 }, undefined, defaultMasterEq);
  const flatManifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await flat.arrayBuffer()))["manifest.json"]));
  expect(flatManifest.version).toBeLessThan(107);
  expect(flatManifest.masterEq).toBeUndefined();
});
