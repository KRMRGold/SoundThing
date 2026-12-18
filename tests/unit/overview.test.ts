import { describe, expect, it } from "vitest";
import { nextOverview } from "../../src/components/CardOverview";

describe("overview zoom hysteresis", () => {
  it("enters overview below 0.38 and leaves above 0.42", () => {
    expect(nextOverview(false, 0.37)).toBe(true);
    expect(nextOverview(true, 0.43)).toBe(false);
  });
  it("resolves a discontinuous jump into the band by the 0.40 midpoint", () => {
    // Fit View / demo fit landing in the band (CI #311).
    expect(nextOverview(false, 0.388, 1)).toBe(true);
    expect(nextOverview(false, 0.397, 0.72)).toBe(true);
    expect(nextOverview(true, 0.41, 0.3)).toBe(false);
    // Gradual wheel steps into the band still hold state.
    expect(nextOverview(false, 0.39, 0.43)).toBe(false);
    expect(nextOverview(true, 0.41, 0.37)).toBe(true);
  });
  it("resolves a programmatic move into the band by midpoint, however small", () => {
    // Fit View from just above the band (CI #314): jump under 0.06, but
    // the fitted zoom is below 0.40, so overview tiles must return.
    expect(nextOverview(false, 0.388, 0.437, true)).toBe(true);
    expect(nextOverview(false, 0.397, 0.425, true)).toBe(true);
    expect(nextOverview(true, 0.41, 0.37, true)).toBe(false);
    // The same small moves as wheel gestures still hold state.
    expect(nextOverview(false, 0.388, 0.437, false)).toBe(false);
    expect(nextOverview(true, 0.41, 0.37, false)).toBe(true);
  });
  it("holds the current state inside the 0.38-0.42 band", () => {
    expect(nextOverview(true, 0.38)).toBe(true);
    expect(nextOverview(true, 0.40)).toBe(true);
    expect(nextOverview(true, 0.42)).toBe(true);
    expect(nextOverview(false, 0.38)).toBe(false);
    expect(nextOverview(false, 0.40)).toBe(false);
    expect(nextOverview(false, 0.42)).toBe(false);
  });
});
