import { expect, test, vi } from "vitest";
import { mixerInputs } from "../../src/mixerInputs";
import { defaultLfo } from "../../src/audio/modulation";
import { defaultInstrument } from "../../src/audio/instrumentSettings";
import type { SoundThingNode } from "../../src/cardTypes";

const cards = [
  { id: "inside", data: { sourceId: "sample", deviceParentId: "device", loop: true, stretch: true,
    sampleStart: .1, sampleEnd: .9, duration: 1, volumeDb: -5, instrument: { ...defaultInstrument, attack: .04 },
    tempo: { sync: "repitch", originalBpm: 60 }, playbackRate: 1 } },
  { id: "blend", data: { crossfader: { a: ["inside"], b: [], position: 35 } } },
] as SoundThingNode[];

test("the mixer includes hidden sounds and faders without starting the modulation clock", () => {
  const clock = vi.fn();
  const inputs = mixerInputs(cards, undefined, 120, clock);
  expect([...inputs.active]).toEqual(["inside"]);
  expect(inputs.mix.get("inside")?.stretchSemitones).toBe(-12);
  expect(inputs.faders.get("blend")?.position).toBe(35);
  expect(inputs.modulation).toBeUndefined();
  expect(clock).not.toHaveBeenCalled();
});

test("connected sync modulation gets clock and instrument units, disconnected LFOs do not", () => {
  const clock = vi.fn(() => ({ beat: 3, bpm: 90, time: 2 }));
  const routing = { filters: [], routes: [],
    modulators: [{ id: "sync", settings: defaultLfo, name: "LFO", position: { x: 0, y: 0 } }],
    modulations: [{ sourceId: "sync", targetId: "inside", parameter: "attack" as const }] };
  const plan = mixerInputs(cards, routing, 90, clock).modulation!;
  expect(plan.clock.beat).toBe(3);
  expect(plan.values.get("inside")?.get("attack")?.base).toBe(40);
  expect(plan.levels.get("inside")).toBe(-5);
  mixerInputs(cards, { ...routing, modulations: [] }, 90, clock);
  expect(clock).toHaveBeenCalledOnce();
});
