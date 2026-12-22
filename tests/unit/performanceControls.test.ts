import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { combineNoteEcho, defaultNoteEcho, isNoteEchoSettings, noteEchoSpec } from "../../src/audio/noteEcho";
import { gestureToSteps, isMidiCcBinding, parameterPosition, softTakeover, type SoftTakeoverState } from "../../src/audio/performanceControls";
import { validateRouting, type RoutingGraph } from "../../src/audio/routing";
import { acceptsModulation } from "../../src/audio/modulation";
import { randomizeEffect } from "../../src/audio/randomize";
import { applyEffectLock, applyEffectParameter, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

test("note echo settings validate, modulate, lock and randomize", () => {
  expect(isNoteEchoSettings(defaultNoteEcho)).toBe(true);
  expect(isNoteEchoSettings({ ...defaultNoteEcho, repeats: 9 })).toBe(false);
  expect(isNoteEchoSettings({ ...defaultNoteEcho, beats: 0.3 })).toBe(false);
  for (const parameter of ["echoRepeats", "echoDecay", "echoTranspose", "outputGain"] as const) {
    expect(acceptsModulation("noteEcho", parameter)).toBe(true);
  }
  expect(defaultEffectParameter(defaultNoteEcho)).toBe("echoRepeats");
  const locked = applyEffectLock({ ...defaultNoteEcho, bypass: true }, "echoRepeats", 100);
  expect(locked.type === "noteEcho" && locked.repeats).toBe(8);
  expect(locked.bypass).toBe(false);
  // MIDI CC writes preserve bypass.
  const cc = applyEffectParameter({ ...defaultNoteEcho, bypass: true }, "echoDecay", 0);
  expect(cc.type === "noteEcho" && cc.decay).toBe(10);
  expect(cc.bypass).toBe(true);
  let seed = 11;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 50; i++) expect(isNoteEchoSettings(randomizeEffect(defaultNoteEcho, rng))).toBe(true);
});

test("note echo spec is tempo-synced, bypass passes dry, series combine", () => {
  expect(noteEchoSpec(defaultNoteEcho, 120)).toEqual(
    { delayMs: 250, repeats: 3, decay: 0.65, transpose: 0, dry: true });
  expect(noteEchoSpec({ ...defaultNoteEcho, bypass: true }, 120).repeats).toBe(0);
  const combined = combineNoteEcho(noteEchoSpec(defaultNoteEcho, 120),
    noteEchoSpec({ ...defaultNoteEcho, transpose: 12, dry: false }, 120));
  expect(combined.delayMs).toBe(500);
  expect(combined.transpose).toBe(12);
  expect(combined.dry).toBe(false);
});

test("gesture samples become one bar of automation steps", () => {
  const steps = gestureToSteps([
    { at: 50, position: 0.2 }, { at: 1000, position: 0.9 }, { at: 1900, position: 0.4 },
  ], 2000, 0.5, 16);
  expect(steps).toHaveLength(16);
  expect(steps[0]).toBe(20);
  expect(steps[8]).toBe(90);
  expect(steps[15]).toBe(40);
  // No movement holds the starting position.
  expect(gestureToSteps([], 2000, 0.3, 4)).toEqual([30, 30, 30, 30]);
  expect(parameterPosition("level", -60)).toBe(0);
  expect(parameterPosition("level", 6)).toBe(1);
  expect(parameterPosition("cutoff", 20)).toBe(0);
  expect(parameterPosition("cutoff", 20000)).toBe(1);
});

test("midi cc bindings validate", () => {
  expect(isMidiCcBinding({ targetId: "a", parameter: "level", channel: 1, number: 7 })).toBe(true);
  expect(isMidiCcBinding({ targetId: "a", parameter: "nope", channel: 1, number: 7 })).toBe(false);
  expect(isMidiCcBinding({ targetId: "a", parameter: "level", channel: 17, number: 7 })).toBe(false);
});

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source = {
  id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }),
};
const sound: StoredSoundThing = {
  id: "sound", sourceId: source.id, sourceName: "tone.wav", duration: 1, waveform: source.waveform,
  position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: true,
} as StoredSoundThing;
const routing: RoutingGraph = {
  filters: [],
  noteEchoes: [{ id: "echo1", name: "NoteEcho 1", position: { x: 600, y: 0 }, settings: defaultNoteEcho }],
  noteLinks: [{ sourceId: "sound", targetId: "echo1" }, { sourceId: "echo1", targetId: "sound" }],
  midiCcBindings: [{ targetId: "sound", parameter: "level", channel: 1, number: 7 }],
  routes: [],
};

test("note echo + midi cc round-trip at format 75, rejected below", async () => {
  const validated = validateRouting(routing, new Set(["sound"]));
  expect(validated.noteEchoes?.[0].settings).toEqual(defaultNoteEcho);
  expect(validated.midiCcBindings).toEqual(routing.midiCcBindings);
  expect(validated.noteLinks).toHaveLength(2);
  const file = await createProjectFile([sound], [source], 120, routing);
  const read = await readProjectFile(new File([file], "x.soundthing"));
  expect(read.routing?.noteEchoes?.[0].settings).toEqual(defaultNoteEcho);
  expect(read.routing?.midiCcBindings).toEqual(routing.midiCcBindings);
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(entries["manifest.json"]));
  expect(manifest.version).toBe(75);
  manifest.version = 74;
  entries["manifest.json"] = strToU8(JSON.stringify(manifest));
  const downgraded = zipSync(entries);
  await expect(readProjectFile(new File([downgraded], "x.soundthing")))
    .rejects.toThrow(/invalid effect settings|require project format 75/);
});

test("MIDI soft takeover waits for the knob to cross the value", () => {
  const state: SoftTakeoverState = { caught: false };
  expect(softTakeover(state, 10, 50)).toBe(false);
  expect(softTakeover(state, 30, 50)).toBe(false);
  expect(softTakeover(state, 55, 50)).toBe(true);
  expect(softTakeover(state, 70, 55)).toBe(true);
  // Parameter dragged elsewhere: knob must cross again, no jump.
  expect(softTakeover(state, 72, 20)).toBe(false);
  expect(softTakeover(state, 40, 20)).toBe(false);
  expect(softTakeover(state, 15, 20)).toBe(true);
});
