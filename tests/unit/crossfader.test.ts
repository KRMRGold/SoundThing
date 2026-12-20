import { expect, test } from "vitest";
import { blendGains, validCrossfader } from "../../src/audio/crossfader";

test("equal power across groups, bypass on deletion, silent endpoints", () => {
  const pair = { a: ["a", "b"], b: ["c"], position: 50 };
  const active = new Set(["a", "b", "c"]);
  const mix = blendGains([pair], active);
  expect(mix.get("a")).toBeCloseTo(Math.SQRT1_2);
  expect(mix.get("b")).toBeCloseTo(Math.SQRT1_2);
  expect(mix.get("c")).toBeCloseTo(Math.SQRT1_2);
  expect(blendGains([{ ...pair, position: 100 }], active).get("a")).toBe(0);
  expect(blendGains([{ ...pair, position: 0 }], active).get("c")).toBe(0);
  expect(blendGains([pair], new Set(["b"])).size).toBe(0);
  expect(validCrossfader({ ...pair, b: ["b"] })).toBe(false);
});
