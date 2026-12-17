import { describe, expect, test } from "vitest";
import { hangingWirePath } from "../../src/components/WireEdge";

describe("hanging wire path", () => {
  test("sags below the straight line between ports", () => {
    const { path, labelX, labelY } = hangingWirePath(0, 100, 400, 100);
    expect(path).toContain("C");
    // Midpoint droops well below the port height.
    expect(labelY).toBeGreaterThan(140);
    expect(labelX).toBeCloseTo(200, 0);
  });

  test("longer spans sag more, capped", () => {
    const short = hangingWirePath(0, 0, 120, 0);
    const long = hangingWirePath(0, 0, 2000, 0);
    expect(long.labelY).toBeGreaterThan(short.labelY);
    expect(long.labelY).toBeLessThanOrEqual(0.75 * 150 + 1);
  });

  test("self loop droops below the card bottom", () => {
    // Ports on a card spanning x 100..630, bottom at y 460.
    const { path, labelY } = hangingWirePath(630, 400, 100, 400, 460);
    expect(labelY).toBeGreaterThan(460 + 60);
    expect(path.startsWith("M 630 400")).toBe(true);
    expect(path.trimEnd().endsWith("100 400")).toBe(true);
  });
});
