import { describe, expect, it } from "vitest";
import { RunawayDetector } from "../../src/audio/audioSafety";

const report = (rmsDb: number, truePeakDb: number, nonFinite = 0) => ({
  inputRms: 10 ** (rmsDb / 20),
  inputTruePeak: 10 ** (truePeakDb / 20),
  nonFinite,
});

describe("runaway feedback detector", () => {
  it("trips after sustained pinned output, not on a loud transient", () => {
    const detector = new RunawayDetector();
    for (let i = 0; i < 15; i += 1) expect(detector.observe(report(-2, -0.2))).toBeUndefined();
    expect(detector.observe(report(-2, -0.2))).toBe("feedback");
  });

  it("never trips on hot but musical levels", () => {
    const detector = new RunawayDetector();
    for (let i = 0; i < 200; i += 1) {
      expect(detector.observe(report(-8, -0.5))).toBeUndefined();
      expect(detector.observe(report(-20, 0))).toBeUndefined();
    }
    expect(detector.calm).toBe(true);
  });

  it("a gap resets the pinned count", () => {
    const detector = new RunawayDetector();
    for (let i = 0; i < 15; i += 1) detector.observe(report(-2, -0.2));
    detector.observe(report(-30, -12));
    for (let i = 0; i < 15; i += 1) expect(detector.observe(report(-2, -0.2))).toBeUndefined();
  });

  it("trips immediately on non-finite samples", () => {
    const detector = new RunawayDetector();
    expect(detector.observe(report(-30, -12, 3))).toBe("invalid");
  });

  it("calm only after sustained quiet", () => {
    const detector = new RunawayDetector();
    detector.observe(report(-2, -0.2));
    for (let i = 0; i < 9; i += 1) detector.observe(report(-30, -12));
    expect(detector.calm).toBe(false);
    detector.observe(report(-30, -12));
    expect(detector.calm).toBe(true);
  });
});
