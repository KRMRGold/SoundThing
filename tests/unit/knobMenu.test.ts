import { expect, test } from "vitest";
import {
  acceptsModulation, defaultEnvelope, defaultLfo, effectiveModulators,
  type ModulationRoute,
} from "../../src/audio/modulation";
import { validateRouting } from "../../src/audio/routing";
import {
  applyParameterPositionToData, currentParameterPosition, parameterTarget,
} from "../../src/cardParameters";
import type { SoundThingData } from "../../src/cardTypes";

const data = (partial: Partial<SoundThingData>) => partial as SoundThingData;

test("chain, envelope, and previously missing knobs are modulation targets", () => {
  for (const parameter of ["chainSpeed", "chainChance", "chainSwing", "chainGate"]) {
    expect(acceptsModulation("chain", parameter)).toBe(true);
  }
  expect(acceptsModulation("envelope", "envFollowerAttack")).toBe(true);
  expect(acceptsModulation("envelope", "envFollowerRelease")).toBe(true);
  expect(acceptsModulation("envelope", "envFollowerGain")).toBe(true);
  expect(acceptsModulation("modulator", "lfoSmooth")).toBe(true);
  expect(acceptsModulation("sound", "samplePitch")).toBe(true);
  expect(acceptsModulation("multitap", "tapCount")).toBe(true);
  expect(acceptsModulation("granulator", "grainVariation")).toBe(true);
  expect(acceptsModulation("vocoder", "vocoderDrive")).toBe(true);
  expect(acceptsModulation("wavefolder", "tone")).toBe(true);
  expect(acceptsModulation("noteFx", "noteFxStrum")).toBe(true);
  expect(acceptsModulation("eq", "eqBand2Q")).toBe(true);
  expect(parameterTarget(data({ pattern: { columns: [] } }))).toBe("chain");
  expect(parameterTarget(data({ modulator: defaultEnvelope }))).toBe("envelope");
});

test("chain positions apply and read back (MIDI/macro/record paths)", () => {
  const chain = data({ pattern: { columns: [] } });
  const sped = applyParameterPositionToData(chain, "chainSpeed", 100);
  expect(sped.pattern?.speed).toBe(200);
  expect(currentParameterPosition(sped, "chainSpeed")).toBeCloseTo(100);
  const swung = applyParameterPositionToData(chain, "chainSwing", 50);
  expect(swung.pattern?.swing).toBe(25);
  expect(currentParameterPosition(swung, "chainSwing")).toBeCloseTo(50);
  const gated = applyParameterPositionToData(chain, "chainGate", 0);
  expect(gated.pattern?.gate).toBe(5);
  const chance = applyParameterPositionToData(chain, "chainChance", 100);
  expect(chance.pattern?.chance).toBeUndefined();
});

test("envelope and LFO smooth positions apply and read back", () => {
  const envelope = data({ modulator: { ...defaultEnvelope } });
  const gained = applyParameterPositionToData(envelope, "envFollowerGain", 50);
  expect(gained.modulator?.type === "envelope" && gained.modulator.gain).toBe(200);
  expect(currentParameterPosition(gained, "envFollowerGain")).toBeCloseTo(50);
  const lfo = data({ modulator: { ...defaultLfo } });
  const smoothed = applyParameterPositionToData(lfo, "lfoSmooth", 40);
  expect(smoothed.modulator?.type === "lfo" && smoothed.modulator.smooth).toBe(40);
  expect(currentParameterPosition(smoothed, "lfoSmooth")).toBeCloseTo(40);
});

test("chain and envelope modulation links validate in a project graph", () => {
  const graph = {
    filters: [], routes: [],
    modulators: [
      { id: "lfo1", name: "LFO 1", position: { x: 0, y: 0 }, settings: defaultLfo },
      { id: "env1", name: "Envelope 1", position: { x: 0, y: 0 }, settings: defaultEnvelope },
    ],
    modulations: [
      { sourceId: "lfo1", targetId: "chain1", parameter: "chainChance" },
      { sourceId: "lfo1", targetId: "env1", parameter: "envFollowerGain" },
      { sourceId: "env1", targetId: "chain1", parameter: "chainSpeed" },
    ] as ModulationRoute[],
  };
  expect(validateRouting(graph, new Set(["s1"]), new Set(["s1", "chain1"]),
    new Set(["s1"]), new Map([["chain1", "chain" as const]]))).toMatchObject(graph);
});

test("LFO smooth is an effective-modulator target like rate/depth", () => {
  const sources = new Map([
    ["lfo1", { ...defaultLfo, shape: "square" as const, rateMode: "hz" as const, hz: 1, depth: 100 }],
    ["lfo2", { ...defaultLfo, smooth: 0 }],
  ]);
  const links: ModulationRoute[] = [
    { sourceId: "lfo1", targetId: "lfo2", parameter: "lfoSmooth" },
  ];
  const effective = effectiveModulators(sources, links, { time: 0, beat: 0, bpm: 120 }, 0.1);
  const target = effective.get("lfo2");
  expect(target?.type === "lfo" && (target.smooth ?? 0)).toBeGreaterThan(0);
});
