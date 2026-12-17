import { expect, test } from "vitest";
import { effectGainLinear, validEffectGainDb } from "../../src/audio/effectGain";
import { validateRouting } from "../../src/audio/routing";
import { defaultReverb } from "../../src/audio/reverb";
import { defaultCompressor, defaultDistortion } from "../../src/audio/dynamics";

test("effect gain defaults to unity and bypass ignores it", () => {
  expect(effectGainLinear(undefined, false)).toBe(1);
  expect(effectGainLinear(0, false)).toBe(1);
  expect(effectGainLinear(6, false)).toBeCloseTo(1.995, 3);
  expect(effectGainLinear(-24, false)).toBeCloseTo(0.063, 3);
  expect(effectGainLinear(24, true)).toBe(1);
});

test("effect gain validation accepts the knob range only", () => {
  expect(validEffectGainDb(undefined)).toBe(true);
  expect(validEffectGainDb(-24)).toBe(true);
  expect(validEffectGainDb(24)).toBe(true);
  expect(validEffectGainDb(24.5)).toBe(false);
  expect(validEffectGainDb(Number.NaN)).toBe(false);
  expect(validEffectGainDb("6")).toBe(false);
});

test("routing validation accepts output gain on every effect type and rejects out-of-range", () => {
  const card = (id: string, settings: object) => ({ id, name: id, position: { x: 0, y: 0 }, settings });
  const graph = {
    filters: [card("f", { type: "lowshelf", cutoff: 200, resonance: 0.7, gainDb: 3, outputGainDb: -6, bypass: false })],
    delays: [card("d", { type: "delay", beats: 0.5, feedback: 35, mix: 30, outputGainDb: 6, bypass: false })],
    reverbs: [card("r", { ...defaultReverb, outputGainDb: 3 })],
    duckers: [card("k", { type: "ducker", amount: 70, releaseMs: 180, outputGainDb: -3, bypass: false })],
    dynamics: [card("x", { ...defaultDistortion, outputGainDb: 2 }), card("c", { ...defaultCompressor, outputGainDb: -2 })],
    routes: [],
  };
  expect(validateRouting(graph, new Set())).toMatchObject(graph);
  const bad = structuredClone(graph);
  bad.delays[0].settings.outputGainDb = 30;
  expect(() => validateRouting(bad, new Set())).toThrow(/invalid effect settings/);
  const legacy = structuredClone(graph);
  delete (legacy.filters[0].settings as { outputGainDb?: number }).outputGainDb;
  expect(validateRouting(legacy, new Set()).filters[0].settings.outputGainDb).toBeUndefined();
});

import { defaultLimiter, defaultMasterLimiter, isDynamicsSettings, isMasterLimiterSettings } from "../../src/audio/dynamics";

test("limiter settings validate ceiling/release and master limiter defaults on at -1 dB", () => {
  expect(isDynamicsSettings(defaultLimiter)).toBe(true);
  expect(isDynamicsSettings({ ...defaultLimiter, ceiling: -13 })).toBe(false);
  expect(isDynamicsSettings({ ...defaultLimiter, ceiling: 1 })).toBe(false);
  expect(isDynamicsSettings({ ...defaultLimiter, release: 5 })).toBe(false);
  expect(defaultMasterLimiter).toEqual({ enabled: true, ceiling: -1, volumeDb: 0 });
  expect(isMasterLimiterSettings(defaultMasterLimiter)).toBe(true);
  expect(isMasterLimiterSettings({ enabled: false, ceiling: -6 })).toBe(true);
  expect(isMasterLimiterSettings({ enabled: true, ceiling: 2 })).toBe(false);
  expect(isMasterLimiterSettings({ enabled: "yes", ceiling: -1 })).toBe(false);
});

test("routing validation accepts a limiter card", () => {
  const graph = { filters: [], dynamics: [{ id: "l", name: "Limiter 1", position: { x: 0, y: 0 },
    settings: { ...defaultLimiter, outputGainDb: 3 } }], routes: [] };
  expect(validateRouting(graph, new Set())).toMatchObject(graph);
});
