import { describe, expect, it } from "vitest";
import { planOfflineEvents } from "../../src/audio/offlineEvents";
import { defaultSynth } from "../../src/audio/synth";
import type { SoundThingNode } from "../../src/cardTypes";

const buffer = { duration: 2, sampleRate: 48000, numberOfChannels: 1, length: 96000,
  getChannelData: () => new Float32Array(96000) } as unknown as AudioBuffer;
const bufferFor = () => buffer;

function node(id: string, data: Record<string, unknown>): SoundThingNode {
  return { id, position: { x: 0, y: 0 }, data: {
    sourceId: "", sourceName: id, duration: 2, waveform: [], playing: false, paused: false,
    sampleStart: 0, sampleEnd: 2, volumeDb: 0, loop: true, playbackRate: 1, ...data,
  } } as unknown as SoundThingNode;
}

describe("offline event planning", () => {
  it("schedules sequencer steps and piano-roll notes", () => {
    const sound = node("s1", { sourceId: "a", instrument: { rootNote: 60 } });
    const seq = node("seq", { sequencer: { length: 16, rows: [
      { cardId: "s1", steps: [true, false, false, false, true, false, false, false,
        false, false, false, false, false, false, false, false] },
      { cardId: "s1", steps: Array(16).fill(false),
        roll: [{ step: 2, midi: 72, length: 4, velocity: 0.5 }] },
    ] } });
    const plan = planOfflineEvents([sound, seq], 2, 120, bufferFor, false);
    expect(plan.blockers).toEqual([]);
    // 2s at 120bpm = 1 bar of 16ths: steps 0 and 4, plus the roll note.
    expect(plan.events).toHaveLength(3);
    expect(plan.events.map((event) => event.time).sort()).toEqual([0, 0.25, 0.5]);
    const roll = plan.events.find((event) => event.duration === 0.5);
    expect(roll?.rate).toBeCloseTo(2, 5);
  });

  it("schedules drum-rack piano-roll pads instead of blocking", () => {
    const rack = node("rack", { sourceId: "a",
      rack: { mode: "region", sensitivity: 60, bpm: 120, beatDivision: 1, regions: 2,
        pads: [{ start: 0, volumeDb: 0, choke: 0 }, { start: 1, volumeDb: 0, choke: 0 }] } });
    const seq = node("seq", { sequencer: { length: 16, rows: [
      { cardId: "rack", steps: Array(16).fill(false),
        roll: [{ step: 2, midi: 37, length: 2 }] },
    ] } });
    const plan = planOfflineEvents([rack, seq], 2, 120, bufferFor, false);
    expect(plan.blockers).toEqual([]);
    expect(plan.events).toHaveLength(1);
    expect(plan.events[0]).toMatchObject({ time: 0.25, duration: 0.25, start: 1 });
  });

  it("renders a roll pad's notes and a step pad's steps together", () => {
    const rack = node("rack", { sourceId: "a",
      rack: { mode: "region", sensitivity: 60, bpm: 120, beatDivision: 1, regions: 2,
        pads: [{ start: 0, volumeDb: 0, choke: 0 }, { start: 1, volumeDb: 0, choke: 0 }],
        sequence: { length: 16, rollPads: [0],
          steps: Array.from({ length: 16 }, (_, step) =>
            [...(step === 0 ? [0] : []), ...(step === 4 ? [1] : [])]),
          roll: [{ step: 0, midi: 72, pad: 0, length: 2 }] } } });
    const plan = planOfflineEvents([rack], 2, 120, bufferFor, false);
    expect(plan.blockers).toEqual([]);
    expect(plan.events).toHaveLength(2);
    expect(plan.events.map((event) => [event.time, event.start]).sort())
      .toEqual([[0, 0], [0.5, 1]]);
    // The pad roll note at C5 renders pitched up an octave.
    expect(plan.events.find((event) => event.time === 0)?.rate).toBeCloseTo(2, 5);
  });

  it("schedules chain cells with gate, region and p-locks", () => {
    const sound = node("s1", { sourceId: "a" });
    const chain = node("chain", { pattern: { columns: [{ lengthBeats: 4, cells: [
      { cardId: "s1", beats: 2, gate: 50, regionStart: 25, regionEnd: 75, lockPitch: 12 },
      { cardId: null, beats: 2 },
    ] }] } });
    const plan = planOfflineEvents([sound, chain], 4, 120, bufferFor, false);
    expect(plan.events).toHaveLength(2);
    expect(plan.events[0]).toMatchObject({ start: 0.5, end: 1.5, duration: 0.5 });
    expect(plan.events[0].rate).toBeCloseTo(2, 5);
  });

  it("holds Gate/Loop pads across tied steps, fires Trigger pads per step", () => {
    const rackWith = (gate: boolean | "loop" | undefined, sequence?: unknown) => node("rack", {
      sourceId: "a",
      rack: { mode: "region", sensitivity: 60, bpm: 120, beatDivision: 1, regions: 1,
        pads: [{ start: 0, volumeDb: 0, choke: 0, ...(gate !== undefined && { gate }) }],
        ...(sequence && { sequence }) },
    });
    const steps = [true, true, true, false, false, false, false, false,
      false, false, false, false, false, false, false, false];
    const seqFor = () => node("seq", { sequencer: { length: 16, rows: [
      { cardId: "rack", pad: 0, steps }] } });
    // Gate pad row: one held event for the 3-step run (3 x 0.125s).
    const gate = planOfflineEvents([rackWith(true), seqFor()], 2, 120, bufferFor, false);
    expect(gate.events).toHaveLength(1);
    expect(gate.events[0]).toMatchObject({ time: 0, duration: 0.375, loop: false });
    // Trigger pad row: a fire per on-step, ringing through.
    const trigger = planOfflineEvents([rackWith(undefined), seqFor()], 2, 120, bufferFor, false);
    expect(trigger.events).toHaveLength(3);
    expect(trigger.events.every((event) => event.duration === undefined)).toBe(true);
    // Loop pad in its own groove: one looping held event per run.
    const groove = { length: 16, steps: steps.map((on) => on ? [0] : []) };
    const loop = planOfflineEvents([rackWith("loop", groove)], 2, 120, bufferFor, false);
    expect(loop.events).toHaveLength(1);
    expect(loop.events[0]).toMatchObject({ time: 0, duration: 0.375, loop: true });
  });

  it("schedules Synth rows and Chain steps as synth notes", () => {
    const synth = node("synth", { effect: defaultSynth });
    const seq = node("seq", { sequencer: { length: 16, rows: [
      { cardId: "synth", steps: Array(16).fill(false),
        roll: [{ step: 2, midi: 72, length: 4, velocity: 0.5 }] }] } });
    const chain = node("chain", { pattern: { columns: [{ lengthBeats: 4, cells: [
      { cardId: "synth", beats: 1, note: 65, velocity: 80 }, { cardId: null, beats: 3 }] }] } });
    const plan = planOfflineEvents([synth, seq, chain], 2, 120, bufferFor, false);
    expect(plan.blockers).toEqual([]);
    expect(plan.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ synthNote: 72, time: 0.25, duration: 0.5, velocity: 0.5 }),
      expect.objectContaining({ synthNote: 65, time: 0, duration: 0.5, velocity: 0.8 }),
    ]));
  });

  it("reports effect rows and envelope modulation as blockers", () => {
    const seq = node("seq", { sequencer: { length: 16, rows: [
      { cardId: "fx", steps: Array(16).fill(true), effect: { mode: "gate" } }] } });
    const env = node("env", { modulator: { type: "envelope", attackMs: 1, releaseMs: 1, gain: 1, bypass: false },
      modulationTargets: [{ targetId: "s1", parameter: "level" }] });
    const plan = planOfflineEvents([seq, env], 2, 120, bufferFor, false);
    expect(plan.blockers).toContain("Sequencer effect rows");
    expect(plan.blockers).toContain("envelope-follower modulation");
  });

  it("samples LFO modulation onto supported parameters", () => {
    const filter = node("fx", { effect: { type: "lowpass", cutoff: 1000, resonance: 1, bypass: false } });
    const lfo = node("lfo", { modulator: { type: "lfo", shape: "sine", rateMode: "hz",
      hz: 1, beats: 1, depth: 100, bypass: false },
      modulationTargets: [{ targetId: "fx", parameter: "cutoff" }] });
    const plan = planOfflineEvents([filter, lfo], 2, 120, bufferFor, false);
    expect(plan.blockers).toEqual([]);
    expect(plan.automation).toHaveLength(1);
    const values = plan.automation[0].values;
    expect(Math.max(...values)).toBeGreaterThan(1000);
    expect(Math.min(...values)).toBeLessThan(1000);
  });
});
