import { expect, test, vi } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  arpSequence, chordNotes, defaultNoteFx, isNoteFxSettings, noteFxPresets, noteFxSpec,
  playTransformedNote, snapToScale, stopHeldNoteFx,
} from "../../src/audio/noteFx";
import { defaultVocoder, isVocoderSettings, vocoderBandFrequencies } from "../../src/audio/vocoder";
import { defaultGranulator, isGranulatorSettings } from "../../src/audio/granulator";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("scale snap, chord tones and arp sequences", () => {
  // A minor: C# snaps down to C; F# ties F/G and snaps down.
  expect(snapToScale(61, 9, "minor")).toBe(60);
  expect(snapToScale(66, 9, "minor")).toBe(65);
  expect(snapToScale(69, 9, "minor")).toBe(69);
  expect(chordNotes(57, "minor", 1)).toEqual([57, 60, 64]);
  expect(chordNotes(57, "minor", 2)).toEqual([57, 60, 64, 69, 72, 76, 81]);
  expect(arpSequence(57, "major", 1, "up")).toEqual([57, 61, 64]);
  expect(arpSequence(57, "major", 1, "down")).toEqual([64, 61, 57]);
  expect(arpSequence(57, "major", 1, "updown")).toEqual([57, 61, 64, 61]);
});

test("playTransformedNote: legacy chord/scale load as arp, arp steps and stops", () => {
  vi.useFakeTimers();
  try {
    const fired: number[] = [];
    const released: number[] = [];
    const fire = (note: number) => { fired.push(note); return () => released.push(note); };

    // Chord/Scale cards were removed: legacy settings arpeggiate.
    expect(noteFxSpec({ ...defaultNoteFx, mode: "chord" }, 120)!.mode).toBe("arp");
    expect(noteFxSpec({ ...defaultNoteFx, mode: "scale" }, 120)!.mode).toBe("arp");
    expect(noteFxPresets.NotePlayer.note).toBe(57);

    fired.length = 0; released.length = 0;
    const arpCleanup = playTransformedNote(
      [noteFxSpec({ ...defaultNoteFx, octaves: 1, gate: 50 }, 120)!], 57, 1, fire);
    expect(fired).toEqual([57]); // first step immediate, 1/16 at 120bpm = 125ms
    vi.advanceTimersByTime(125);
    expect(fired).toEqual([57, 60]);
    vi.advanceTimersByTime(250);
    expect(fired).toEqual([57, 60, 64, 57]);
    arpCleanup();
    const count = fired.length;
    vi.advanceTimersByTime(1000);
    expect(fired.length).toBe(count);

    // One-shot arp runs exactly one sequence cycle.
    fired.length = 0;
    playTransformedNote(
      [noteFxSpec({ ...defaultNoteFx, octaves: 1 }, 120)!], 57, 1, fire, false);
    vi.advanceTimersByTime(2000);
    expect(fired).toEqual([57, 60, 64]);
  } finally {
    vi.useRealTimers();
  }
});

test("noteFx/vocoder/sea settings validate, modulate, lock, randomize", () => {
  expect(isNoteFxSettings(defaultNoteFx)).toBe(true);
  expect(isNoteFxSettings({ ...defaultNoteFx, mode: "strum" })).toBe(false);
  expect(isNoteFxSettings({ ...defaultNoteFx, root: 12 })).toBe(false);
  expect(isNoteFxSettings({ ...defaultNoteFx, note: 57 })).toBe(true);
  expect(isNoteFxSettings({ ...defaultNoteFx, note: 128 })).toBe(false);
  expect(isVocoderSettings(defaultVocoder)).toBe(true);
  expect(isVocoderSettings({ ...defaultVocoder, bands: 10 })).toBe(false);
  expect(isGranulatorSettings({ ...defaultGranulator, sea: true, swell: 60 })).toBe(true);
  expect(isGranulatorSettings({ ...defaultGranulator, swell: 101 })).toBe(false);
  expect(vocoderBandFrequencies(12)).toHaveLength(12);
  expect(vocoderBandFrequencies(12)[0]).toBeCloseTo(120);
  for (const [target, parameter] of [
    ["noteFx", "noteFxOctaves"], ["noteFx", "noteFxGate"],
    ["vocoder", "vocoderPitch"], ["vocoder", "vocoderFormant"], ["vocoder", "mix"],
    ["granulator", "grainSwell"],
  ] as const) expect(acceptsModulation(target, parameter)).toBe(true);
  expect(defaultEffectParameter(defaultVocoder)).toBe("mix");
  expect(defaultEffectParameter(defaultNoteFx)).toBe("noteFxOctaves");
  const locked = applyEffectLock({ ...defaultVocoder, bypass: true }, "vocoderPitch", 100);
  expect(locked.type === "vocoder" && locked.pitch).toBe(84);
  let seed = 7;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) {
    expect(isNoteFxSettings(randomizeEffect(defaultNoteFx, rng))).toBe(true);
    expect(isVocoderSettings(randomizeEffect(defaultVocoder, rng))).toBe(true);
    expect(isGranulatorSettings(randomizeEffect(defaultGranulator, rng))).toBe(true);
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
};

test("noteFx + vocoder + sea round-trip at format 80, rejected below", async () => {
  const routing: RoutingGraph = {
    filters: [],
    noteFxs: [{ id: "fx1", name: "Arpeggiator 1", position: { x: 300, y: 0 }, settings: defaultNoteFx }],
    vocoders: [{ id: "voc1", name: "Vocoder 1", position: { x: 600, y: 0 }, settings: defaultVocoder }],
    granulators: [{ id: "gran1", name: "Granulator 1", position: { x: 900, y: 0 },
      settings: { ...defaultGranulator, sea: true, swell: 70 } }],
    routes: [{ soundId: "sound", filterId: "voc1" }, { soundId: "sound", filterId: "gran1" }],
    noteLinks: [{ sourceId: "sound", targetId: "fx1" }],
  };
  expect(validateRouting(routing, new Set(["sound"])).noteFxs?.[0].settings).toEqual(defaultNoteFx);
  const archive = await createProjectFile([sound], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(80);
  const read = await readProjectFile(archive);
  expect(read.routing?.noteFxs?.[0].settings).toEqual(defaultNoteFx);
  expect(read.routing?.vocoders?.[0].settings).toEqual(defaultVocoder);
  expect(read.routing?.granulators?.[0].settings.sea).toBe(true);

  manifest.version = 79;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/invalid effect settings|format 80/);
});

test("Note Player Hold latches after release, new note replaces, stop ends it", async () => {
  vi.useFakeTimers();
  try {
    const fired: number[] = [];
    const fire = (note: number) => { fired.push(note); return () => {}; };
    const spec = noteFxSpec({ ...defaultNoteFx, octaves: 1, hold: true }, 120, "player1")!;
    const release = playTransformedNote([spec], 57, 1, fire);
    vi.advanceTimersByTime(250);
    release(); // letting go does not stop a held arp
    vi.advanceTimersByTime(250);
    expect(fired.length).toBeGreaterThan(3);
    // A new note on the same card replaces the latch.
    fired.length = 0;
    playTransformedNote([spec], 60, 1, fire);
    vi.advanceTimersByTime(500);
    expect(fired).toEqual([60, 63, 67, 60, 63]);
    stopHeldNoteFx("player1");
    const count = fired.length;
    vi.advanceTimersByTime(1000);
    expect(fired.length).toBe(count);
  } finally { vi.useRealTimers(); }

  // Format 99 only when Hold is on, rejected below.
  const routing: RoutingGraph = { filters: [], routes: [],
    noteFxs: [{ id: "fx1", name: "Note Player 1", position: { x: 300, y: 0 },
      settings: { ...defaultNoteFx, note: 57, hold: true } }] };
  const archive = await createProjectFile([sound], [source], 120, routing);
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.version).toBe(99);
  expect((await readProjectFile(archive)).routing?.noteFxs?.[0].settings.hold).toBe(true);
  manifest.version = 98;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
    .rejects.toThrow(/format 99/);
});
