import { describe, expect, it } from "vitest";
import { nextOverview } from "../../src/components/CardOverview";

describe("overview zoom hysteresis", () => {
  it("enters overview below 0.38 and leaves above 0.42", () => {
    expect(nextOverview(false, 0.37)).toBe(true);
    expect(nextOverview(true, 0.43)).toBe(false);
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
