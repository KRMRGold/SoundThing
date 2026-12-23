import { describe, expect, test } from "vitest";
import { defaultCompressor, isDynamicsSettings } from "../../src/audio/dynamics";
import { applyEffectLock, defaultEffectParameter } from "../../src/audio/effectSequencer";
import { randomizeEffect } from "../../src/audio/randomize";
import { validateRouting } from "../../src/audio/routing";
import { offlineUnsupported } from "../../src/audio/offlineExport";

const ott = { ...defaultCompressor, mode: "ott" as const, ottDepth: 80, ottTime: 150 };

describe("OTT compressor mode", () => {
  test("validates mode and OTT fields, rejects cross-type modes", () => {
    expect(isDynamicsSettings(defaultCompressor)).toBe(true);
    expect(isDynamicsSettings(ott)).toBe(true);
    expect(isDynamicsSettings({ ...ott, ottDepth: 101 })).toBe(false);
    expect(isDynamicsSettings({ ...ott, ottTime: 5 })).toBe(false);
    expect(isDynamicsSettings({ ...defaultCompressor, mode: "saturate" })).toBe(false);
    expect(isDynamicsSettings({ ...defaultCompressor, mode: "kazoo" })).toBe(false);
  });
  test("routing round-trips OTT settings", () => {
    const routing = validateRouting({ filters: [], routes: [],
      dynamics: [{ id: "c1", name: "Compressor 1", position: { x: 0, y: 0 }, settings: ott }] },
      new Set<string>());
    const settings = routing.dynamics?.[0].settings;
    expect(settings?.type === "compressor" && settings.mode).toBe("ott");
    expect(settings?.type === "compressor" && settings.ottDepth).toBe(80);
  });
  test("locks drive Depth, randomize stays valid, fast export supported", () => {
    expect(defaultEffectParameter(ott)).toBe("ottDepth");
    expect(defaultEffectParameter(defaultCompressor)).toBe("threshold");
    const locked = applyEffectLock(ott, "ottDepth", 25);
    expect(locked.type === "compressor" && locked.ottDepth).toBe(25);
    for (const roll of [0.1, 0.42, 0.9]) {
      const rolled = randomizeEffect(defaultCompressor, () => roll);
      expect(isDynamicsSettings(rolled)).toBe(true);
    }
    expect(offlineUnsupported([{ id: "c", start: 0, end: 1, rate: 1, levelDb: 0, pan: 0,
      loop: false, playing: true, effect: ott, outputs: [] }])).toBeUndefined();
  });
});
