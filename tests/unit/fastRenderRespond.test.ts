import { describe, expect, it } from "vitest";
import { planOfflineEvents } from "../../src/audio/offlineEvents";
import { offlineUnsupported, type OfflineCard } from "../../src/audio/offlineExport";
import { defaultNoteFx, respondAnswer } from "../../src/audio/noteFx";
import { defaultGranulator } from "../../src/audio/granulator";
import { defaultTape } from "../../src/audio/tape";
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

describe("call-and-response answer transforms", () => {
  const phrase = [
    { note: 60, velocity: 0.9, at: 0, duration: 200 },
    { note: 64, velocity: 0.8, at: 300, duration: 200 },
    { note: 67, velocity: 0.7, at: 600, duration: 400 },
  ];
  it("same keeps the phrase", () => {
    expect(respondAnswer(phrase, "same")).toEqual(phrase);
  });
  it("invert mirrors around the first note", () => {
    expect(respondAnswer(phrase, "invert").map((entry) => entry.note)).toEqual([60, 56, 53]);
  });
  it("reverse plays the phrase backwards in time", () => {
    const answer = respondAnswer(phrase, "reverse");
    expect(answer.map((entry) => entry.note)).toEqual([67, 64, 60]);
    expect(answer.map((entry) => entry.at)).toEqual([0, 500, 800]);
  });
});

describe("wider fast render", () => {
  it("supports granulator freeze and tape cards offline", () => {
    const cards = [
      { id: "g", start: 0, end: 1, rate: 1, levelDb: 0, pan: 0, loop: false,
        playing: false, outputs: [], effect: { ...defaultGranulator, freeze: true } },
      { id: "t", start: 0, end: 1, rate: 1, levelDb: 0, pan: 0, loop: false,
        playing: false, outputs: [], effect: defaultTape },
    ] as OfflineCard[];
    expect(offlineUnsupported(cards)).toBeUndefined();
  });

  it("plans a playing Note Player arp into its wired card", () => {
    const sound = node("s1", { sourceId: "a", instrument: { rootNote: 60 } });
    const player = node("np", {
      effect: { ...defaultNoteFx, note: 60, beats: 0.5, chord: "major", octaves: 1 },
      noteOutputIds: ["s1"],
    });
    const plan = planOfflineEvents([sound, player], 1, 120, bufferFor, true, new Set(["np"]));
    expect(plan.blockers).toEqual([]);
    // 1/8 at 120bpm = 0.25s steps: C E G C in one second.
    expect(plan.events.map((event) => event.time)).toEqual([0, 0.25, 0.5, 0.75]);
    expect(plan.events[1].rate).toBeCloseTo(2 ** (4 / 12), 5);
  });

  it("blocks a playing Respond card instead of rendering silence", () => {
    const sound = node("s1", { sourceId: "a", instrument: { rootNote: 60 } });
    const player = node("np", {
      effect: { ...defaultNoteFx, mode: "respond", note: 60 },
      noteOutputIds: ["s1"],
    });
    const plan = planOfflineEvents([sound, player], 1, 120, bufferFor, true, new Set(["np"]));
    expect(plan.blockers.join(" ")).toMatch(/call-and-response/);
  });

  it("renders multisample zones for sequencer roll notes", () => {
    const zoneBuffer = { ...buffer, duration: 1 } as unknown as AudioBuffer;
    const sound = node("s1", { sourceId: "a", instrument: { rootNote: 60 },
      multisample: [{ id: "z1", name: "Piano_C3", sourceId: "zone-a", sourceName: "Piano_C3.wav",
        rootNote: 48, lowNote: 36, highNote: 59, lowVelocity: 1, highVelocity: 127,
        duration: 1, start: 0, end: 1, volumeDb: -3 }] });
    const seq = node("seq", { sequencer: { length: 16, rows: [
      { cardId: "s1", steps: Array(16).fill(false),
        roll: [{ step: 0, midi: 48, length: 2, velocity: 1 },
          { step: 4, midi: 72, length: 2, velocity: 1 }] },
    ] } });
    const plan = planOfflineEvents([sound, seq], 1, 120,
      (id) => id === "zone-a" ? zoneBuffer : buffer, false);
    expect(plan.blockers).toEqual([]);
    expect(plan.events).toHaveLength(2);
    // Zone note plays the zone buffer at its root rate, -3 dB.
    expect(plan.events[0].buffer).toBe(zoneBuffer);
    expect(plan.events[0].rate).toBeCloseTo(1, 5);
    expect(plan.events[0].levelDb).toBeCloseTo(-3, 5);
    // Outside every zone: base sample pitched from card root.
    expect(plan.events[1].buffer).toBe(buffer);
    expect(plan.events[1].rate).toBeCloseTo(2, 5);
  });
});
