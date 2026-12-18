import { describe, expect, it } from "vitest";
import { nextTier, setAdaptiveMode, visualRefreshInterval } from "../../src/adaptivePerformance";

describe("adaptive performance tiers", () => {
  it("steps down under sustained slow frames, capped at minimal", () => {
    expect(nextTier(0, 40)).toBe(1);
    expect(nextTier(1, 40)).toBe(2);
    expect(nextTier(2, 40)).toBe(3);
    expect(nextTier(3, 40)).toBe(3);
  });
  it("steps back up when frames are fast again", () => {
    expect(nextTier(3, 16)).toBe(2);
    expect(nextTier(1, 16)).toBe(0);
    expect(nextTier(0, 16)).toBe(0);
  });
  it("holds tier in the dead band", () => {
    expect(nextTier(0, 22)).toBe(0);
    expect(nextTier(2, 22)).toBe(2);
  });
  it("full tier keeps the caller's own refresh interval", () => {
    setAdaptiveMode("off");
    expect(visualRefreshInterval(1000 / 30)).toBeCloseTo(1000 / 30);
    expect(visualRefreshInterval(0)).toBe(0);
    setAdaptiveMode("auto");
  });
});
