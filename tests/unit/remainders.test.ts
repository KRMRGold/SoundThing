import { describe, expect, it } from "vitest";
import { defaultNoteFx, noteFxSpec, playTransformedNote, shapeVelocity } from "../../src/audio/noteFx";
import { defaultLfo, isStoredModulator, lfoWave, smoothedLfoWave } from "../../src/audio/modulation";
import { defaultBus, isBusSettings } from "../../src/audio/bus";
import { offlineUnsupported, type OfflineCard } from "../../src/audio/offlineExport";
import { validateRouting } from "../../src/audio/routing";

describe("strum and velocity", () => {
  it("shapes velocity soft and hard", () => {
    expect(shapeVelocity(0.25, 100)).toBeCloseTo(0.707);
    expect(shapeVelocity(0.25, -100)).toBeLessThan(0.01);
    expect(shapeVelocity(0.25, 0)).toBe(0.25);
    expect(shapeVelocity(1, -100)).toBe(1);
  });
  it("strums chord tones staggered, quieter each string", async () => {
    const fired: { note: number; velocity: number; at: number }[] = [];
    const started = Date.now();
    const spec = noteFxSpec({ ...defaultNoteFx, mode: "strum", chord: "major", octaves: 1, strumMs: 30 }, 120, "np1")!;
    const stop = playTransformedNote([spec], 60, 1, (note, velocity) => {
      fired.push({ note, velocity, at: Date.now() - started });
      return () => {};
    });
    await new Promise((resolve) => setTimeout(resolve, 160));
    stop();
    expect(fired.map((entry) => entry.note)).toEqual([60, 64, 67]);
    expect(fired[1].at).toBeGreaterThanOrEqual(20);
    expect(fired[2].at).toBeGreaterThanOrEqual(fired[1].at + 15);
    expect(fired[2].velocity).toBeLessThan(fired[0].velocity);
  });
});

describe("control processors", () => {
  it("envelope shape attacks then decays each cycle", () => {
    expect(lfoWave("envelope", 0, 1)).toBe(-1);
    expect(lfoWave("envelope", 0.05, 1)).toBeCloseTo(1);
    expect(lfoWave("envelope", 0.6, 1)).toBeLessThan(0);
    expect(lfoWave("envelope", 1.05, 1)).toBeCloseTo(1);
  });
  it("smoothing rounds a square wave's step", () => {
    const settings = { ...defaultLfo, shape: "square" as const, smooth: 90 };
    const justAfter = smoothedLfoWave(settings, 0.51, 1);
    expect(justAfter).toBeGreaterThan(-1);
    expect(justAfter).toBeLessThan(1);
    expect(smoothedLfoWave({ ...settings, smooth: 0 }, 0.51, 1)).toBe(-1);
  });
  it("validates stored LFO envelope/smooth", () => {
    const stored = { id: "l1", name: "LFO 1", position: { x: 0, y: 0 },
      settings: { ...defaultLfo, shape: "envelope" as const, smooth: 40 } };
    expect(isStoredModulator(stored)).toBe(true);
    expect(isStoredModulator({ ...stored, settings: { ...stored.settings, smooth: 101 } })).toBe(false);
  });
});

describe("bus", () => {
  it("validates settings and routing", () => {
    expect(isBusSettings(defaultBus)).toBe(true);
    expect(isBusSettings({ ...defaultBus, pan: 101 })).toBe(false);
    const routing = validateRouting({
      filters: [], buses: [{ id: "b1", name: "Bus 1", position: { x: 0, y: 0 }, settings: defaultBus }],
      routes: [{ soundId: "s1", filterId: "b1" }],
      modulations: [{ sourceId: "l1", targetId: "b1", parameter: "busLevel" }],
      modulators: [{ id: "l1", name: "LFO 1", position: { x: 0, y: 0 }, settings: defaultLfo }],
    }, new Set(["s1"]));
    expect(routing.buses?.[0].settings.type).toBe("bus");
  });
});

describe("offline export eligibility", () => {
  const base: OfflineCard = { id: "a", start: 0, end: 1, rate: 1, levelDb: 0, pan: 0,
    loop: true, playing: true, outputs: [] };
  it("accepts supported effects and names unsupported ones", () => {
    expect(offlineUnsupported([{ ...base, effect: defaultBus }])).toBeUndefined();
    // Tape renders offline since 0.305.0 (live graph reused).
    expect(offlineUnsupported([{ ...base, effect: { type: "tape", speed: 100, glide: 0.5, wow: 0, warmth: 0, mix: 50, bypass: false } }]))
      .toBeUndefined();
    expect(offlineUnsupported([{ ...base, effect: { type: "liveInput", source: "mic", channel: "stereo", monitor: true, gainDb: 0, gateDb: -60, monitorDb: -6, bypass: false } }]))
      .toContain("liveInput");
    expect(offlineUnsupported([{ ...base, effect: { type: "tape", speed: 100, glide: 0.5, wow: 0, warmth: 0, mix: 50, bypass: true } }]))
      .toBeUndefined();
  });
});
