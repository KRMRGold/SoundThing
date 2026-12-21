import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { defaultInstrument } from "../../src/audio/instrumentSettings";
import { makePad, moveRackPad, normalizeDrumRack, rackSlice } from "../../src/audio/drumRack";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import { defaultDelay, defaultDucker, defaultFilter } from "../../src/audio/routing";
import { defaultLfo, defaultPattern, resizePattern } from "../../src/audio/modulation";
import { defaultReverb } from "../../src/audio/reverb";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source: AudioSourceRecord = {
  id: "tone",
  name: "tone.wav",
  mimeType: "audio/wav",
  size: tone.length,
  duration: 1,
  waveform: [0.25],
  blob: new Blob([tone], { type: "audio/wav" }),
};
const thing: StoredSoundThing = {
  id: "thing",
  sourceId: source.id,
  sourceName: source.name,
  duration: 1,
  waveform: source.waveform,
  position: { x: -200, y: 300 },
  playbackRate: 1.25,
  volumeDb: -9,
  loop: true,
  sampleStart: 0.25,
  sampleEnd: 0.75,
  loopStart: 0.25,
  loopEnd: 0.75,
};

test("performance settings, short trims and continuous fades survive a project round trip", async () => {
  const blend = { a: ["thing"], b: ["two"], position: 28 };
  const scenes = [{ name: "Break", cards: ["thing"], color: "blue" as const, quantize: "beat" as const,
    trigger: { type: "note" as const, channel: 1, number: 72 } }];
  const blob = await createProjectFile([
    { ...thing, stretch: true, fadeIn: 0.1, fadeInCurve: -0.31 },
    { ...thing, id: "two", sampleStart: 0, sampleEnd: 1 / 48000, loopStart: 0, loopEnd: 1 / 48000 },
    { ...thing, mode: "empty", sourceId: "", sourceName: "Blend", id: "fader", crossfader: blend, loop: false },
  ], [source], 120, undefined, undefined, undefined, undefined, scenes);
  const restored = await readProjectFile(new File([blob], "performance.soundthing"));
  expect(restored.scenes).toEqual(scenes);
  expect(restored.soundThings[0]).toMatchObject({ stretch: true, fadeInCurve: -0.31 });
  expect(restored.soundThings[1].sampleEnd).toBeCloseTo(1 / 48000, 9);
  expect(restored.soundThings[2].crossfader).toEqual(blend);
});

test("round-trips sampler settings and stores shared audio only once", async () => {
  const things = [thing, { ...thing, id: "duplicate", playbackRate: 0.75 }];
  const archive = await createProjectFile(things, [source, { ...source, id: "unused" }]);
  const manifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await archive.arrayBuffer()))["manifest.json"]));
  expect(manifest.version).toBe(1);
  const imported = await readProjectFile(new File([archive], "test.soundthing"));

  expect(imported.soundThings).toEqual(things);
  expect(imported.audioSources.map(({ id }) => id)).toEqual([source.id]);
  expect(new Uint8Array(await imported.audioSources[0].blob.arrayBuffer())).toEqual(tone);
});

test("round-trips per-card sample fades with a shared source in version 10", async () => {
  const faded = { ...thing, fadeIn: 0.06, fadeOut: 0.15 };
  const dry = { ...thing, id: "dry" };
  const archive = await createProjectFile([faded, dry], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(10);
  const imported = await readProjectFile(new File([archive], "fades.soundthing"));
  expect(imported.soundThings).toEqual([faded, dry]);
  expect(imported.audioSources).toHaveLength(1);
  expect(new Uint8Array(await imported.audioSources[0].blob.arrayBuffer())).toEqual(tone);

  manifest.soundThings[0].fadeIn = -0.06;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid-fade.soundthing"))).rejects.toThrow("invalid sample fades");
});

test("round-trips instrument settings in version 2 with shared sampler audio", async () => {
  const instrument = { ...defaultInstrument, rootNote: 48, hold: "loop" as const, polyphony: 3, velocitySensitivity: 0.3 };
  const archive = await createProjectFile([thing, { ...thing, id: "instrument", mode: "instrument", instrument }], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(2);
  const imported = await readProjectFile(new File([archive], "instrument.soundthing"));
  expect(imported.soundThings).toEqual([thing, { ...thing, id: "instrument", mode: "instrument", instrument }]);
  expect(imported.audioSources).toHaveLength(1);

  delete manifest.soundThings[1].instrument.attack;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "incomplete.soundthing"))).rejects.toThrow("invalid instrument settings");
  manifest.version = 999;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "unsupported.soundthing"))).rejects.toThrow("unsupported format version (999)");
});

test("round-trips complete banks, rack defaults, explicit Trigger and merged pitch in format 30", async () => {
  const rack = normalizeDrumRack(undefined, thing.sampleStart, thing.sampleEnd);
  rack.triggerMode = "gate";
  rack.padCount = 96;
  rack.pads[0] = { ...rack.pads[0], gate: false };
  rack.samples = { 95: { ...rack.pads[0], sourceId: source.id, name: source.name, end: 0.7 } };
  const drums = { ...thing, id: "drums", mode: "drumRack" as const, rack };
  const instrument = { ...thing, id: "instrument", mode: "instrument" as const, instrument: { ...defaultInstrument, tune: -7 } };
  const archive = await createProjectFile([drums, instrument], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(30);
  // Merged card: instrument tune folds into the one Pitch (samplePitch).
  expect((await readProjectFile(new File([archive], "rack-defaults.soundthing"))).soundThings)
    .toEqual([drums, { ...thing, id: "instrument", samplePitch: -7 }]);
  manifest.version = 12;
  manifest.soundThings[0].rack.triggerMode = "loop";
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid-trigger.soundthing"))).rejects.toThrow("invalid drum rack pads");
});

test("uses format 23 for held loops and rejects them in older drum projects", async () => {
  const rack = normalizeDrumRack(undefined, thing.sampleStart, thing.sampleEnd);
  const drums = { ...thing, mode: "drumRack" as const, rack };
  for (const kind of ["rack", "pad", "slice", "sample"]) {
    const pad = { ...rack.pads[0], gate: "loop" as const, end: thing.sampleEnd };
    const settings = kind === "rack" ? { triggerMode: "loop" as const }
      : kind === "sample" ? { samples: { 1: { ...pad, sourceId: source.id, name: source.name } } }
      : kind === "slice" ? { slices: { 0: pad } }
      : { pads: [{ ...rack.pads[0], gate: "loop" as const }] };
    const card = { ...drums, rack: { ...rack, ...settings } };
    const archive = await createProjectFile([card], [source]);
    const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
    const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
    expect(manifest.version).toBe(23);
    expect((await readProjectFile(new File([archive], "loop.soundthing"))).soundThings[0].rack).toMatchObject(settings);
    manifest.version = 22;
    contents["manifest.json"] = strToU8(JSON.stringify(manifest));
    await expect(readProjectFile(new File([zipSync(contents)], "invalid-loop.soundthing"))).rejects.toThrow(/invalid drum rack/);
  }
});

test("opens a legacy 92-pad rack in a complete last bank and keeps its loaded pad", async () => {
  const rack = normalizeDrumRack(undefined, thing.sampleStart, thing.sampleEnd);
  const loaded = { ...rack.pads[0], sourceId: source.id, name: source.name, end: 0.7 };
  rack.padCount = 92;
  rack.samples = { 91: loaded };
  const drums = { ...thing, id: "drums", mode: "drumRack" as const, rack };
  const archive = await createProjectFile([drums], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  manifest.version = 5;
  manifest.soundThings[0].rack.padCount = 92;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  const opened = await readProjectFile(new File([zipSync(contents)], "legacy-bank.soundthing"));
  expect(opened.soundThings[0].rack).toMatchObject({ padCount: 96, samples: { 91: loaded } });
});

test("round-trips instrument fades and the sound settings of slices and loaded pads in format 11", async () => {
  const instrument = { ...thing, id: "instrument", mode: "instrument" as const, fadeOut: 0.04,
    instrument: { ...defaultInstrument, hold: "gate" as const } };
  const rack = normalizeDrumRack(undefined, thing.sampleStart, thing.sampleEnd);
  const envelope = { attack: 0.03, decay: 0.12, sustain: 0.65, release: 0.25 };
  rack.pads[0] = { ...rack.pads[0], start: 0.11, fadeIn: 0.09, gate: true, tune: -3, envelope };
  rack.samples = { 1: { ...rack.pads[0], sourceId: source.id, name: source.name, end: 0.7, fadeIn: undefined, fadeOut: 0.12 } };
  const drums = { ...thing, id: "drums", mode: "drumRack" as const, rack };
  const archive = await createProjectFile([instrument, drums], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(11);
  expect((await readProjectFile(new File([archive], "note-voices.soundthing"))).soundThings).toEqual([instrument, drums]);
  manifest.soundThings[1].rack.samples[1].envelope.release = -1;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid-envelope.soundthing"))).rejects.toThrow("invalid drum rack pads");
});

test("round-trips master and original tempo plus sync behavior in format 3", async () => {
  const loop = { ...thing, tempo: { originalBpm: 120, sync: "repitch" as const, quantize: "bar" as const } };
  const archive = await createProjectFile([loop], [source], 90);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(3);
  expect(await readProjectFile(new File([archive], "tempo.soundthing"))).toMatchObject({ masterBpm: 90, soundThings: [loop] });
  manifest.masterBpm = 0;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "bad-tempo.soundthing"))).rejects.toThrow("invalid master tempo");
});

test("round-trips a beat offset separately from a loop's captured phase", async () => {
  const loop = { ...thing, loop: true,
    tempo: { originalBpm: 120, sync: "repitch" as const, quantize: "bar" as const, phaseBeat: 2, offsetBeats: -0.375 } };
  const archive = await createProjectFile([loop], [source], 90);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(13);
  expect(await readProjectFile(new File([archive], "beat-offset.soundthing"))).toMatchObject({ masterBpm: 90, soundThings: [loop] });
  manifest.soundThings[0].tempo.offsetBeats = 0.75;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "bad-offset.soundthing"))).rejects.toThrow("invalid tempo settings");
});

test("round-trips a Beat 1 marker and rejects a marker outside the source", async () => {
  const loop = { ...thing, sampleStart: 0, loopStart: 0,
    tempo: { originalBpm: 120, sync: "repitch" as const, quantize: "beat" as const, phaseBeat: 2, offsetBeats: -0.25, beatOrigin: 0.375 } };
  const archive = await createProjectFile([loop], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(15);
  expect((await readProjectFile(new File([archive], "beat-origin.soundthing"))).soundThings).toMatchObject([loop]);
  manifest.soundThings[0].tempo.beatOrigin = loop.duration;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid-origin.soundthing"))).rejects.toThrow("invalid tempo settings");
});

test("round-trips independent tempo pairs and rejects invalid links", async () => {
  const reference = { ...thing, id: "reference", loop: true, tempo: { originalBpm: 120, sync: "repitch" as const, quantize: "bar" as const } };
  const follower = { ...thing, id: "follower", loop: true, tempo: { originalBpm: 100, sync: "off" as const, quantize: "none" as const,
    linkReferenceId: reference.id } };
  const archive = await createProjectFile([reference, follower], [source]);
  const file = new File([archive], "linked.soundthing");
  expect((await readProjectFile(file)).soundThings).toMatchObject([reference, follower]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(14);
  manifest.soundThings[1].tempo.linkReferenceId = follower.id;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid-link.soundthing"))).rejects.toThrow("invalid loop sync link");
});

test("round-trips sync groups and rejects chains and legacy group manifests", async () => {
  const reference = { ...thing, id: "reference", tempo: { originalBpm: 120, sync: "repitch" as const, quantize: "bar" as const, beatOrigin: 0.4 } };
  const bass = { ...thing, id: "bass", tempo: { originalBpm: 100, sync: "off" as const, quantize: "none" as const, linkReferenceId: reference.id } };
  const hats = { ...bass, id: "hats", tempo: { ...bass.tempo, originalBpm: 80 } };
  const cards = [hats, reference, bass];
  const archive = await createProjectFile(cards, [source]);
  expect((await readProjectFile(new File([archive], "sync-group.soundthing"))).soundThings).toMatchObject(cards);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(16);
  manifest.version = 15;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "legacy-group.soundthing"))).rejects.toThrow("invalid loop sync link");
  await expect(createProjectFile([hats, reference, { ...bass, tempo: { ...bass.tempo, linkReferenceId: hats.id } }], [source]))
    .rejects.toThrow("invalid loop sync link");
});

test("round-trips a rack, instrument and sample with one shared source in format 4", async () => {
  const rack = normalizeDrumRack(undefined, thing.sampleStart, thing.sampleEnd);
  rack.pads.push({ start: 0.5, volumeDb: -7, choke: 2 });
  const rackCard = { ...thing, id: "rack", mode: "drumRack" as const, rack };
  const instrument = { ...thing, id: "instrument", mode: "instrument" as const, instrument: defaultInstrument };
  const archive = await createProjectFile([thing, rackCard, instrument], [source], 96);
  const data = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(data["manifest.json"]));
  expect(manifest.version).toBe(4);
  const read = await readProjectFile(new File([archive], "rack.soundthing"));
  // Default instrument settings store as a plain merged sound card.
  expect(read).toMatchObject({ masterBpm: 96, soundThings: [thing, rackCard, { ...thing, id: "instrument" }] });
  expect(read.audioSources).toHaveLength(1);
  manifest.soundThings[1].rack.pads = [{ start: "invalid", volumeDb: 0, choke: 0 }];
  data["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(data)], "bad-rack.soundthing"))).rejects.toThrow("invalid drum rack settings");
});

test("rejects exports with a missing source", async () => {
  await expect(createProjectFile([thing], [])).rejects.toThrow("missing its audio source");
});

test("format 7 includes everything needed to undo overdubs and retains filter routing", async () => {
  const base = { ...source, id: "base" };
  const region = { ...source, id: "region" };
  const mix = { ...thing, overdubs: [{ sourceId: base.id, parts: [{ sourceId: region.id, name: region.name, start: 0, end: 1 }] }] };
  const routing = {
    filters: [{ id: "filter", name: "Filter", position: { x: 150, y: 20 },
      settings: { type: "lowpass" as const, cutoff: 700, resonance: 1, bypass: false } }],
    routes: [{ soundId: thing.id, filterId: "filter" }],
  };
  await expect(createProjectFile([mix], [source, base])).rejects.toThrow("missing its audio source");
  const archive = await createProjectFile([mix], [source, base, region], 120, routing);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(7);
  const reopened = await readProjectFile(new File([archive], "overdub.soundthing"));
  expect(reopened).toMatchObject({ soundThings: [mix], routing });
  expect(reopened.audioSources.map(({ id }) => id)).toEqual([source.id, base.id, region.id]);

  manifest.soundThings[0].overdubs[0].sourceId = "";
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid-overdub.soundthing"))).rejects.toThrow("invalid overdub history");
});

test("rejects a file that is not a ZIP project archive", async () => {
  await expect(readProjectFile(new File(["invalid"], "test.soundthing"))).rejects.toThrow("not a valid soundThing project archive");
});

test("format 8 restores MIDI bindings and a saved overdub source, and rejects conflicting bindings", async () => {
  const loop = {
    ...thing,
    overdubSource: "card:lead" as const,
    midiBindings: { playStop: { type: "cc" as const, channel: 2, number: 42 } },
  };
  const lead = { ...thing, id: "lead" };
  const archive = await createProjectFile([loop, lead], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(8);
  expect(await readProjectFile(new File([archive], "mapped.soundthing"))).toMatchObject({ soundThings: [loop, lead] });

  manifest.soundThings[1].midiBindings = loop.midiBindings;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "conflicting.soundthing")))
    .rejects.toThrow("duplicate loop MIDI bindings");
  manifest.soundThings[1].midiBindings.playStop.channel = 0;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid.soundthing"))).rejects.toThrow("invalid loop controls");
});

test("format 9 restores blank-card recording settings and MIDI Record bindings", async () => {
  const blank = {
    ...thing, id: "blank", sourceId: "", sourceName: "Blank sound", mode: "empty" as const, loop: false,
    loopRecording: { source: "mic" as const, bars: 4 as const },
    midiBindings: { record: { type: "note" as const, channel: 3, number: 55 } },
  };
  const archive = await createProjectFile([blank, thing], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(9);
  expect(await readProjectFile(new File([archive], "record.soundthing"))).toMatchObject({ soundThings: [blank, thing] });

  manifest.soundThings[0].loopRecording.bars = 3;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid-length.soundthing")))
    .rejects.toThrow("invalid loop recording settings");
  manifest.soundThings[0].loopRecording.bars = 4;
  manifest.soundThings[1].midiBindings = blank.midiBindings;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid-record-binding.soundthing")))
    .rejects.toThrow("invalid loop controls");
});

test("format 45 round-trips New Sound creation knobs on a blank card and rejects them in older formats", async () => {
  const blank = {
    ...thing, id: "blank", sourceId: "", sourceName: "Blank sound", mode: "empty" as const, loop: false,
    samplePitch: 5, width: 140, pan: -0.5, volumeDb: -12,
  };
  const archive = await createProjectFile([blank, thing], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(45);
  expect(await readProjectFile(new File([archive], "creation.soundthing"))).toMatchObject({ soundThings: [blank, thing] });

  manifest.version = 44;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "legacy-creation.soundthing")))
    .rejects.toThrow("Invalid sample pitch settings.");
});

test("format 46 round-trips un-made creation state incl staged file and rejects it in older formats", async () => {
  const drawing = Array.from({ length: 512 }, (_, i) => Math.round(Math.sin(i / 40) * 0.5 * 10000) / 10000);
  const blank = {
    ...thing, id: "blank", sourceId: "", sourceName: "Blank sound", mode: "empty" as const, loop: false,
    creation: { tool: "file" as const, toneShape: "Square" as const, noiseShape: "Pink noise" as const,
      seconds: 2.5, frequency: 440, drawing,
      staged: { sourceId: source.id, name: source.name, duration: 1, waveform: [0.25] } },
  };
  const archive = await createProjectFile([blank], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(46);
  const imported = await readProjectFile(new File([archive], "creation-state.soundthing"));
  expect(imported.soundThings[0].creation).toEqual(blank.creation);
  expect(imported.audioSources.map(({ id }) => id)).toEqual([source.id]);

  manifest.version = 45;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "legacy-creation-state.soundthing")))
    .rejects.toThrow("invalid un-made creation state");
});

test("format 6 round-trips filter routing and rejects duplicate or missing destinations", async () => {
  const blank = { ...thing, id: "blank", sourceId: "", sourceName: "Blank sound", mode: "empty" as const };
  const combined = { ...thing, parts: [{ sourceId: source.id, name: source.name, start: 0, end: 1 }] };
  const routing = {
    filters: [{ id: "filter-id", name: "Filter 1", position: { x: 150, y: 20 },
      settings: { type: "bandpass" as const, cutoff: 700, resonance: 1, bypass: true } }],
    routes: [{ soundId: thing.id, filterId: "filter-id" }],
  };
  const archive = await createProjectFile([combined, blank], [source], 110, routing);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(6);
  expect(await readProjectFile(new File([archive], "routing.soundthing")))
    .toMatchObject({ soundThings: [combined, blank], masterBpm: 110, routing });
  manifest.routing.routes.push({ soundId: thing.id, filterId: "filter-id" });
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "duplicate-route.soundthing")))
    .rejects.toThrow("invalid audio connection");
  manifest.routing.routes = [{ soundId: thing.id, filterId: "missing" }];
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "missing-filter.soundthing")))
    .rejects.toThrow("invalid audio connection");
});

test("format 17 round-trips chained filters and rejects routing cycles and legacy chains", async () => {
  const filters = ["Low", "Band", "High"].map((name) => ({
    id: name, name, position: { x: 0, y: 0 },
    settings: { type: "bandpass" as const, cutoff: 700, resonance: 1, bypass: false },
  }));
  const routing = { filters, routes: [
    { soundId: thing.id, filterId: "Low" },
    { soundId: "Low", filterId: "Band" },
    { soundId: "Band", filterId: "High" },
  ] };
  const archive = await createProjectFile([thing], [source], 120, routing);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(17);
  expect(await readProjectFile(new File([archive], "chain.soundthing"))).toMatchObject({ routing });

  manifest.version = 16;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "old-chain.soundthing"))).rejects.toThrow("invalid audio connection");

  manifest.version = 17;
  manifest.routing.routes.push({ soundId: "High", filterId: "Low" });
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "cycle.soundthing"))).rejects.toThrow("audio routing cycle");
});

test("format 18 preserves independent slice slots and rejects out-of-source ends", async () => {
  const original = { ...normalizeDrumRack(undefined, thing.sampleStart, thing.sampleEnd),
    pads: [makePad(0.25), { ...makePad(0.5), tune: 2 }] };
  const moved = moveRackPad(original, 0, 5, thing.sampleEnd);
  expect(rackSlice(moved, 0, thing.sampleEnd)).toBeUndefined();
  expect(rackSlice(moved, 5, thing.sampleEnd)).toMatchObject({ start: 0.25, end: 0.5 });
  expect(rackSlice(moved, 1, thing.sampleEnd)).toMatchObject({ start: 0.5, end: 0.75, tune: 2 });
  const rack = moveRackPad(moved, 5, 1, thing.sampleEnd);
  const archive = await createProjectFile([{ ...thing, mode: "drumRack", rack }], [source]);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(18);
  expect((await readProjectFile(new File([archive], "pad-slots.soundthing"))).soundThings[0].rack?.slices).toEqual(rack.slices);
  manifest.soundThings[0].rack.slices[1].end = 2;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "bad-pad-end.soundthing"))).rejects.toThrow("invalid drum rack pads");
});

test("format 19 saves a Delay and validates its controls and mixed effect routes", async () => {
  const position = { x: 0, y: 0 };
  const routing = {
    filters: [{ id: "filter", name: "Filter 1", settings: defaultFilter, position }],
    delays: [{ id: "delay", name: "Delay 1", settings: { ...defaultDelay, beats: 0.75 as const, bypass: true }, position }],
    routes: [{ soundId: thing.id, filterId: "filter" }, { soundId: "filter", filterId: "delay" }],
  };
  const archive = await createProjectFile([thing], [source], 100, routing);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(19);
  expect(await readProjectFile(new File([archive], "delay.soundthing"))).toMatchObject({ masterBpm: 100, routing });
  manifest.version = 18;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "old-delay.soundthing"))).rejects.toThrow("invalid effect settings");
  manifest.version = 19;
  manifest.routing.delays[0].settings.feedback = 100;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid-delay.soundthing"))).rejects.toThrow("invalid effect settings");
  // Feedback cycles are format 43 now, not an error.
  const cyclic = await createProjectFile([thing], [source], 100, {
    ...routing, routes: [...routing.routes, { soundId: "delay", filterId: "filter" }],
  });
  const cyclicManifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await cyclic.arrayBuffer()))["manifest.json"]));
  expect(cyclicManifest.version).toBe(43);
});

test("format 20 includes audio used only by a convolution impulse and validates its settings", async () => {
  const impulse = { sourceId: "ir", name: "echo.wav", start: 0.2, end: 0.8, fadeOut: 0.04 };
  const routing = {
    filters: [],
    reverbs: [{ id: "space", name: "Reverb 1", position: { x: 0, y: 0 },
      settings: { ...defaultReverb, impulse, preDelayMs: 27 } }],
    routes: [{ soundId: thing.id, filterId: "space" }],
  };
  const ir = { ...source, id: impulse.sourceId, name: impulse.name };
  const archive = await createProjectFile([thing], [source, ir], 120, routing);
  const imported = await readProjectFile(new File([archive], "space.soundthing"));
  expect(imported.routing).toEqual(routing);
  expect(imported.audioSources.map(({ id }) => id)).toEqual([source.id, ir.id]);
  await expect(createProjectFile([thing], [source], 120, routing)).rejects.toThrow("missing its audio source");

  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(20);
  manifest.version = 19;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "old-reverb.soundthing"))).rejects.toThrow("invalid effect settings");
  manifest.version = 20;
  manifest.routing.reverbs[0].settings.impulse.sourceId = "missing";
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "missing-ir.soundthing"))).rejects.toThrow("missing audio sources");
  manifest.routing.reverbs[0].settings.impulse = { ...impulse, end: 0.1 };
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "invalid-ir.soundthing"))).rejects.toThrow("invalid effect settings");
});

test("format 21 stores a Ducker key independently of audio and rejects incompatible signals", async () => {
  const position = { x: 0, y: 0 };
  const routing = {
    filters: [{ id: "filter", name: "Filter 1", position, settings: defaultFilter }],
    duckers: [{ id: "ducker", name: "Ducker 1", position, settings: { ...defaultDucker, amount: 85, releaseMs: 240 } }],
    routes: [{ soundId: thing.id, filterId: "ducker" }, { soundId: "ducker", filterId: "filter" }],
    controls: [{ sourceId: thing.id, targetId: "ducker" }],
  };
  const archive = await createProjectFile([thing], [source], 120, routing);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(21);
  expect(await readProjectFile(new File([archive], "duck.soundthing"))).toMatchObject({ routing });

  manifest.version = 20;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "old-duck.soundthing"))).rejects.toThrow("invalid effect settings");
  // A downstream sidechain key is bounded analysis, not an audio cycle.
  await expect(createProjectFile([thing], [source], 120, {
    ...routing, controls: [{ sourceId: "filter", targetId: "ducker" }],
  })).resolves.toBeInstanceOf(Blob);
  await expect(createProjectFile([thing], [source], 120, {
    ...routing, controls: [{ sourceId: thing.id, targetId: "filter" }],
  })).rejects.toThrow("invalid control connection");
  await expect(createProjectFile([thing], [source], 120, {
    ...routing, controls: [...routing.controls, ...routing.controls],
  })).rejects.toThrow("invalid control connection");
});

test("format 67 stores a rhythm Ducker and rejects it below", async () => {
  const position = { x: 0, y: 0 };
  const routing = {
    filters: [],
    duckers: [{ id: "ducker", name: "Ducker 1", position,
      settings: { ...defaultDucker, mode: "rhythm" as const, rhythmBeats: 0.5 as const, rhythmShape: "gate" as const } }],
    routes: [{ soundId: thing.id, filterId: "ducker" }],
  };
  const archive = await createProjectFile([thing], [source], 120, routing);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(67);
  expect(await readProjectFile(new File([archive], "rhythm-duck.soundthing"))).toMatchObject({ routing });
  manifest.version = 66;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "old-rhythm-duck.soundthing")))
    .rejects.toThrow("Rhythm ducker requires project format 67.");
});

test("format 22 round-trips modulators and validates matching ports and editable pattern data", async () => {
  const position = { x: 0, y: 0 };
  const routing = {
    filters: [{ id: "filter", name: "Filter 1", position, settings: defaultFilter }],
    routes: [{ soundId: thing.id, filterId: "filter" }],
    modulators: [
      { id: "lfo", name: "LFO 1", position, settings: defaultLfo },
      { id: "pattern", name: "Automation 1", position, settings: { ...defaultPattern, steps: [0, 0, 20, 80, 80, 20, 0, 100] } },
    ],
    modulations: [
      { sourceId: "lfo", targetId: thing.id, parameter: "level" as const },
      { sourceId: "lfo", targetId: "filter", parameter: "resonance" as const },
      { sourceId: "pattern", targetId: "filter", parameter: "cutoff" as const },
    ],
  };
  const file = await createProjectFile([thing], [source], 85, routing);
  const contents = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(22);
  expect(await readProjectFile(new File([file], "patterns.soundthing"))).toMatchObject({ masterBpm: 85, routing });
  manifest.version = 21;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "old-pattern.soundthing"))).rejects.toThrow("invalid effect settings");
  await expect(createProjectFile([thing], [source], 85, {
    ...routing, modulations: [{ sourceId: "lfo", targetId: "filter", parameter: "level" }],
  })).rejects.toThrow("incompatible modulation connection");
  // A second modulator on the same knob is expanded modulation (format 44);
  // an exact duplicate route is still rejected.
  const shared = await createProjectFile([thing], [source], 85, {
    ...routing, modulations: [...routing.modulations, { sourceId: "lfo", targetId: "filter", parameter: "cutoff" as const }],
  });
  const sharedManifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await shared.arrayBuffer()))["manifest.json"]));
  expect(sharedManifest.version).toBe(44);
  await expect(createProjectFile([thing], [source], 85, {
    ...routing, modulations: [...routing.modulations, routing.modulations[0]],
  })).rejects.toThrow("maps a parameter more than once");
  await expect(createProjectFile([thing], [source], 85, {
    ...routing, modulators: [{ ...routing.modulators[1], settings: { ...defaultPattern, steps: [101] } }],
  })).rejects.toThrow("invalid effect settings");
});


test("format 24 preserves variable pattern resolution and rejects it in legacy archives", async () => {
  const pattern = resizePattern({ ...defaultPattern, steps: [0, 100, 0, 100, 0, 100, 0, 100] }, 16);
  expect(pattern.steps).toEqual([0, 0, 100, 100, 0, 0, 100, 100, 0, 0, 100, 100, 0, 0, 100, 100]);
  expect(resizePattern({ ...defaultPattern, curve: "ramp", steps: [0, 100, 0, 100, 0, 100, 0, 100] }, 16).steps.slice(0, 4)).toEqual([0, 50, 100, 50]);
  const routing = { filters: [], routes: [], modulators: [{ id: "pattern", name: "Automation 1", position: { x: 0, y: 0 }, settings: pattern }] };
  const file = await createProjectFile([thing], [source], 120, routing);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(24);
  expect(await readProjectFile(new File([file], "variable.soundthing"))).toMatchObject({ routing });
  manifest.version = 23;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "legacy.soundthing"))).rejects.toThrow("requires project format 24");
});


test("format 25 persists card color and sound mix while retaining old default formats", async () => {
  const card = { ...thing, sourceName: "Lead", color: "blue" as const, pan: -0.5, muted: true, solo: true };
  const routing = { filters: [{ id: "filter", name: "Filter", color: "green" as const, position: { x: 0, y: 0 }, settings: defaultFilter }], routes: [] };
  const file = await createProjectFile([card], [source], 120, routing);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(25);
  expect(await readProjectFile(new File([file], "mix.soundthing"))).toMatchObject({ soundThings: [card], routing });
  manifest.version = 24;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "legacy.soundthing"))).rejects.toThrow("invalid card mix or color");
});


test("independent reverb gains use archive 26 and round-trip", async () => {
  const routing = { filters: [], routes: [], reverbs: [{ id: "reverb", name: "Reverb", position: { x: 0, y: 0 }, settings: { ...defaultReverb, mix: 65, dry: 80 } }] };
  const file = await createProjectFile([thing], [source], 120, routing);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(26);
  expect(await readProjectFile(new File([file], "reverb.soundthing"))).toMatchObject({ routing });
  manifest.version = 25;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "old.soundthing"))).rejects.toThrow("Independent reverb gains");
});


test("format 27 preserves knob bookmarks and rejects them in older archives", async () => {
  const card = { ...thing, bookmarks: { level: [-12, -3] } };
  const file = await createProjectFile([card], [source]);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(27);
  expect(await readProjectFile(new File([file], "bookmarks.soundthing"))).toMatchObject({ soundThings: [card] });
  manifest.version = 26;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "old.soundthing"))).rejects.toThrow("Invalid knob bookmarks");
});


test("format 28 retains per-target modulation strength and inversion", async () => {
  const routing = { filters: [], routes: [], modulators: [{ id: "lfo", name: "LFO", position: { x: 0, y: 0 }, settings: defaultLfo }],
    modulations: [{ sourceId: "lfo", targetId: thing.id, parameter: "level" as const, strength: 25, inverted: true }] };
  const file = await createProjectFile([thing], [source], 120, routing);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(28);
  expect(await readProjectFile(new File([file], "amount.soundthing"))).toMatchObject({ routing });
  manifest.version = 27;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "old.soundthing"))).rejects.toThrow("Modulation strength and direction");
});


test("format 29 preserves editable fade curves", async () => {
  const card = { ...thing, fadeIn: 0.1, fadeOut: 0.15, fadeInCurve: "fast" as const, fadeOutCurve: "slow" as const };
  const file = await createProjectFile([card], [source]);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(29);
  expect(await readProjectFile(new File([file], "curves.soundthing"))).toMatchObject({ soundThings: [card] });
  manifest.version = 28;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "old.soundthing"))).rejects.toThrow("Fade curves require project format 29");
});

test("format 30 preserves independent sample pitch and rejects it in older archives", async () => {
  const card = { ...thing, samplePitch: 7, playbackRate: 1.2 };
  const file = await createProjectFile([card], [source]);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(30);
  expect(await readProjectFile(new File([file], "pitch.soundthing"))).toMatchObject({ soundThings: [card] });
  manifest.version = 29;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "old.soundthing"))).rejects.toThrow("Invalid sample pitch settings");
});


test("format 34 preserves stereo modulation and rejects it in older archives", async () => {
  const routing = { filters: [], routes: [], modulators: [{ id: "lfo", name: "LFO", position: { x: 0, y: 0 }, settings: defaultLfo }],
    modulations: [{ sourceId: "lfo", targetId: thing.id, parameter: "pan" as const },
      { sourceId: "lfo", targetId: thing.id, parameter: "width" as const }] };
  const file = await createProjectFile([thing], [source], 120, routing);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(34);
  expect((await readProjectFile(file)).routing?.modulations).toEqual(routing.modulations);
  manifest.version = 33;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "old.soundthing"))).rejects.toThrow("Stereo modulation");
});


test("format 35 preserves pad mute and solo and rejects flags in older archives", async () => {
  const rack = normalizeDrumRack({ ...normalizeDrumRack(undefined, 0.25, 0.75), pads: [{ ...makePad(0.25), muted: true }, { ...makePad(0.5), solo: true }] }, 0.25, 0.75);
  const file = await createProjectFile([{ ...thing, mode: "drumRack", rack }], [source]);
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(35);
  expect((await readProjectFile(file)).soundThings[0].rack?.pads.map(p => [p.muted, p.solo])).toEqual([[true, undefined], [undefined, true]]);
  manifest.version = 34;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "old.soundthing"))).rejects.toThrow("invalid drum rack settings");
});


test("format 36 round trips additional filter types and random LFO shapes", async () => {
  const filters = (["notch", "allpass", "lowshelf", "highshelf", "peaking"] as const).map((type, i) => ({ id: "filter" + i, name: type, position: { x: i * 200, y: 0 }, settings: { ...defaultFilter, type, gainDb: -6 } }));
  const modulators = (["random", "sampleHold"] as const).map((shape, i) => ({ id: "lfo" + i, name: shape, position: { x: 0, y: i * 100 }, settings: { ...defaultLfo, shape } }));
  const file = await createProjectFile([thing], [source], 120, { filters, routes: [], modulators });
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(36);
  const restored = await readProjectFile(file);
  expect(restored.routing?.filters).toEqual(filters);
  expect(restored.routing?.modulators).toEqual(modulators);
  manifest.version = 35;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)], "old.soundthing"))).rejects.toThrow("format 36");
});


test("format 37 preserves creative filter settings and rejects old archives", async () => {
  const filters = [
    { id: "comb", name: "Comb", position: {x:0,y:0}, settings: {...defaultFilter,type:"comb" as const,comb:{frequency:220,feedback:90,damping:20,polarity:-1 as const,mode:"feedback" as const,mix:75}}},
    { id: "formant", name: "Formant", position: {x:200,y:0}, settings: {...defaultFilter,type:"formant" as const,formant:{vowel:2.5,shift:3,focus:8,mix:100}}}
  ];
  const file = await createProjectFile([thing],[source],120,{filters,routes:[]});
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
  expect(manifest.version).toBe(37);
  expect((await readProjectFile(file)).routing?.filters).toEqual(filters);
  manifest.version = 36;
  archive["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(archive)],"old.soundthing"))).rejects.toThrow("format 37");
  filters[0].settings.comb!.feedback = 100;
  await expect(createProjectFile([thing],[source],120,{filters,routes:[]})).rejects.toThrow("invalid effect settings");
});

test("format 43 round-trips fan-out, self-feedback and master sends; older formats reject them", async () => {
  const position = { x: 0, y: 0 };
  const routing = {
    filters: [{ id: "filter", name: "Filter 1", position, settings: defaultFilter }],
    delays: [{ id: "delay", name: "Delay 1", position, settings: defaultDelay }],
    routes: [
      { soundId: thing.id, filterId: "filter" },
      { soundId: thing.id, filterId: "delay" },
      { soundId: "delay", filterId: "delay" },
    ],
    masterSends: ["delay"],
  };
  const archive = await createProjectFile([thing], [source], 120, routing);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(43);
  expect(await readProjectFile(new File([archive], "multi.soundthing"))).toMatchObject({ routing });
  manifest.version = 42;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "old-multi.soundthing"))).rejects.toThrow();
});

test("round-trips named color groups in format 53", async () => {
  const archive = await createProjectFile([{ ...thing, color: "blue" }], [source], 120, undefined, undefined,
    { blue: "Drums", pink: "  Pads  " });
  const imported = await readProjectFile(new File([archive], "groups.soundthing"));
  expect(imported.colorGroups).toEqual({ blue: "Drums", pink: "Pads" });
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  expect(JSON.parse(strFromU8(contents["manifest.json"])).version).toBe(53);
});

test("merged sound card with tempo and instrument settings round-trips at format 57; older formats reject it", async () => {
  const merged: StoredSoundThing = { ...thing, id: "merged", mode: "sound",
    instrument: { ...defaultInstrument, rootNote: 48, attack: 0.2, gateLength: 50 },
    tempo: { originalBpm: 140, sync: "repitch", quantize: "bar", offsetBeats: 0.1 },
    samplePitch: 3, loopCrossfadeMs: 40 };
  const archive = await createProjectFile([merged], [source], 140);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(57);
  expect((await readProjectFile(new File([archive], "merged.soundthing"))).soundThings).toEqual([merged]);
  manifest.version = 56;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "old.soundthing"))).rejects.toThrow(/unsupported mode/);
});

test("legacy sample and instrument cards load with both sides preserved for merging", async () => {
  const sample = { ...thing, id: "legacy-sample", tempo: { originalBpm: 90, sync: "off" as const, quantize: "none" as const }, samplePitch: -2 };
  const instrument = { ...thing, id: "legacy-instrument", mode: "instrument" as const,
    instrument: { ...defaultInstrument, rootNote: 55, attack: 0.3 } };
  const archive = await createProjectFile([sample, instrument], [source], 90);
  const read = await readProjectFile(new File([archive], "legacy.soundthing"));
  expect(read.soundThings[0]).toMatchObject({ tempo: sample.tempo, samplePitch: -2 });
  expect(read.soundThings[1]).toMatchObject({ mode: "instrument", instrument: instrument.instrument });
});

import { normalizeTheme, portableTheme } from "../../src/themes";

test("embedded theme snapshot round-trips without a format bump; invalid snapshots are dropped", async () => {
  const theme = portableTheme("Sunset", { ...normalizeTheme(undefined), canvas: "#123456" });
  const archive = await createProjectFile([thing], [source], 120, undefined, undefined, undefined, undefined, undefined, theme);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  // Advisory metadata only: a plain sampler project stays format 1, so
  // older builds open it and ignore the theme.
  expect(manifest.version).toBe(1);
  expect(manifest.theme).toEqual(theme);
  const imported = await readProjectFile(new File([archive], "themed.soundthing"));
  expect(imported.theme).toEqual(theme);
  // Re-save preserves the snapshot exactly (no local theme needed).
  const resaved = await createProjectFile(imported.soundThings, imported.audioSources, 120, undefined, undefined, undefined, undefined, undefined, imported.theme);
  expect((await readProjectFile(new File([resaved], "themed2.soundthing"))).theme).toEqual(theme);
  // A malformed snapshot never bricks the project.
  manifest.theme = { format: "soundthing-theme", version: 99, name: "Broken", colors: {} };
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  const dropped = await readProjectFile(new File([zipSync(contents)], "broken-theme.soundthing"));
  expect(dropped.theme).toBeUndefined();
  expect(dropped.soundThings).toHaveLength(1);
  // No theme embedded: older-style projects open with no snapshot.
  const plain = await createProjectFile([thing], [source]);
  expect((await readProjectFile(new File([plain], "plain.soundthing"))).theme).toBeUndefined();
});
