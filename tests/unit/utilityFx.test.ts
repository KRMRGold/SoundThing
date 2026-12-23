import { describe, expect, test } from "vitest";
import { defaultGate, defaultModulationFx, defaultPitchShift, defaultTransient, isUtilityFxSettings } from "../../src/audio/utilityFx";
import { validateRouting } from "../../src/audio/routing";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { randomizeEffect } from "../../src/audio/randomize";
import { offlineUnsupported } from "../../src/audio/offlineExport";
import { isDynamicsSettings, defaultDistortion } from "../../src/audio/dynamics";

describe("utility fx", () => {
  test("validates families and saturate mode", () => {
    for (const s of [defaultModulationFx, defaultPitchShift, defaultTransient, defaultGate])
      expect(isUtilityFxSettings(s)).toBe(true);
    expect(isUtilityFxSettings({ ...defaultGate, threshold: 4 })).toBe(false);
    expect(isDynamicsSettings({ ...defaultDistortion, mode: "saturate", flavor: "tube" })).toBe(true);
    expect(isDynamicsSettings({ ...defaultDistortion, flavor: "kazoo" })).toBe(false);
  });
  test("routing round-trips gate sidechain", () => {
    const routing = validateRouting({ filters: [], routes: [],
      utilityFxs: [{ id: "g1", name: "Gate 1", position: { x: 0, y: 0 }, settings: defaultGate }],
      controls: [{ sourceId: "s1", targetId: "g1" }] }, new Set(["s1"]));
    expect(routing.utilityFxs?.[0].settings.family).toBe("gate");
    expect(routing.controls).toHaveLength(1);
  });
  test("locks, randomize, offline fallback", () => {
    expect(defaultEffectParameter(defaultPitchShift)).toBe("pitchSemitones");
    const locked = applyEffectLock(defaultModulationFx, "utilityDepth", 80);
    expect(locked.type === "utilityFx" && locked.depth).toBe(80);
    expect(isUtilityFxSettings(randomizeEffect(defaultTransient, () => .42))).toBe(true);
    expect(offlineUnsupported([{ id: "g", start: 0, end: 1, rate: 1, levelDb: 0, pan: 0,
      loop: false, playing: true, effect: defaultGate, outputs: [] }])).toContain("gate");
  });
});
