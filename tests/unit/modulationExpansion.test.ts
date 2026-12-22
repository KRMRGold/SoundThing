import { expect, test } from "vitest";
import {
  acceptsModulation, defaultLfo, effectiveModulators, modulationValueAt,
  type ModulationRoute,
} from "../../src/audio/modulation";
import { defaultFilter, usesExpandedModulation, validateRouting } from "../../src/audio/routing";
import { defaultLimiter } from "../../src/audio/dynamics";

const clock = { time: 0, beat: 0, bpm: 120 };
const lfo = (id: string, settings = defaultLfo) => ({ id, name: id, position: { x: 0, y: 0 }, settings });

const graph = {
  filters: [{ id: "f1", name: "Filter 1", position: { x: 0, y: 0 }, settings: defaultFilter }],
  dynamics: [{ id: "lim1", name: "Limiter 1", position: { x: 0, y: 0 }, settings: defaultLimiter }],
  routes: [],
  modulators: [lfo("lfo1"), lfo("lfo2")],
  modulations: [
    { sourceId: "lfo1", targetId: "s1", parameter: "attack" },
    { sourceId: "lfo1", targetId: "s1", parameter: "sampleStart" },
    { sourceId: "lfo1", targetId: "lfo1", parameter: "lfoDepth" },
    { sourceId: "lfo2", targetId: "s1", parameter: "attack" },
    { sourceId: "lfo1", targetId: "lim1", parameter: "ceiling" },
    { sourceId: "lfo1", targetId: "f1", parameter: "outputGain" },
  ] as ModulationRoute[],
};

test("multi-target, multi-source, self and dynamics modulation validate", () => {
  expect(validateRouting(graph, new Set(["s1"]))).toMatchObject(graph);
  expect(usesExpandedModulation(graph)).toBe(true);
  expect(acceptsModulation("modulator", "lfoRate")).toBe(true);
  expect(acceptsModulation("sound", "envRelease")).toBe(true);
  expect(acceptsModulation("limiter", "ceiling")).toBe(true);
  expect(acceptsModulation("filter", "combFrequency")).toBe(true);
});

test("exact duplicate routes and legacy expanded modulation are rejected", () => {
  const dup = { ...graph, modulations: [...graph.modulations, graph.modulations[0]] };
  expect(() => validateRouting(dup, new Set(["s1"]))).toThrow(/more than once/);
  expect(() => validateRouting(graph, new Set(["s1"]), new Set(["s1"]),
    true, true, true, true, true, true, true, false)).toThrow();
  const legacy = {
    filters: graph.filters, routes: [], modulators: [lfo("lfo1")],
    modulations: [{ sourceId: "lfo1", targetId: "f1", parameter: "cutoff" }] as ModulationRoute[],
  };
  expect(validateRouting(legacy, new Set(["s1"]), new Set(["s1"]),
    true, true, true, true, true, true, true, false)).toMatchObject(legacy);
  expect(usesExpandedModulation(legacy)).toBe(false);
});

test("JS modulation values clamp to ADSR and sample-duration ranges", () => {
  const square = { ...defaultLfo, shape: "square" as const, rateMode: "hz" as const, hz: 1, depth: 100 };
  const attack: ModulationRoute = { sourceId: "lfo1", targetId: "s1", parameter: "attack" };
  expect(modulationValueAt(attack, square, 100, clock, 0.1)).toBeGreaterThan(100);
  expect(modulationValueAt(attack, square, 100, clock, 0.6)).toBe(0);
  const start: ModulationRoute = { sourceId: "lfo1", targetId: "s1", parameter: "sampleStart" };
  const value = modulationValueAt(start, square, 1, clock, 0.1, { min: 0, max: 4 });
  expect(value).toBeGreaterThan(1);
  expect(value).toBeLessThanOrEqual(4);
  expect(modulationValueAt(start, { ...square, bypass: true }, 1, clock, 0.1, { min: 0, max: 4 })).toBe(1);
});

test("self-modulation stays bounded and finite", () => {
  const settings = { ...defaultLfo, shape: "square" as const, rateMode: "hz" as const, hz: 20, depth: 100 };
  const sources = new Map([["lfo1", settings], ["lfo2", settings]]);
  const links: ModulationRoute[] = [
    { sourceId: "lfo1", targetId: "lfo1", parameter: "lfoRate" },
    { sourceId: "lfo1", targetId: "lfo1", parameter: "lfoDepth" },
    { sourceId: "lfo2", targetId: "lfo1", parameter: "lfoRate" },
    { sourceId: "lfo1", targetId: "lfo2", parameter: "lfoDepth" },
  ];
  for (const time of [0, 0.13, 0.57, 2.9, 100]) {
    for (const effective of effectiveModulators(sources, links, clock, time).values()) {
      if (effective.type !== "lfo") continue;
      expect(Number.isFinite(effective.hz)).toBe(true);
      expect(effective.hz).toBeGreaterThanOrEqual(0.05);
      expect(effective.hz).toBeLessThanOrEqual(20);
      expect(effective.depth).toBeGreaterThanOrEqual(0);
      expect(effective.depth).toBeLessThanOrEqual(100);
    }
  }
});

test("envelope follower drives LFO rate and depth from loudness", async () => {
  const { defaultEnvelope } = await import("../../src/audio/modulation");
  const sources = new Map<string, never>([
    ["env1", { ...defaultEnvelope } as never],
    ["lfo1", { ...defaultLfo, rateMode: "hz", hz: 1, depth: 10 } as never],
  ]);
  const links: ModulationRoute[] = [
    { sourceId: "env1", targetId: "lfo1", parameter: "lfoRate" },
    { sourceId: "env1", targetId: "lfo1", parameter: "lfoDepth" },
  ];
  const quiet = effectiveModulators(sources, links, clock, 0, new Map([["env1", 0]])).get("lfo1");
  const loud = effectiveModulators(sources, links, clock, 0, new Map([["env1", 1]])).get("lfo1");
  if (quiet?.type !== "lfo" || loud?.type !== "lfo") throw new Error("expected LFO");
  expect(loud.hz).toBeGreaterThan(quiet.hz);
  expect(loud.depth).toBeGreaterThan(quiet.depth);
  expect(loud.depth).toBeLessThanOrEqual(100);
  // Bypassed envelope leaves the LFO at its saved values.
  const bypassed = new Map(sources);
  bypassed.set("env1", { ...defaultEnvelope, bypass: true } as never);
  const held = effectiveModulators(bypassed, links, clock, 0, new Map([["env1", 1]])).get("lfo1");
  if (held?.type !== "lfo") throw new Error("expected LFO");
  expect(held.depth).toBe(10);
});
