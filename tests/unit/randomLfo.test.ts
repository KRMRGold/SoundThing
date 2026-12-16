import { expect, test } from "vitest";
import { lfoSeed, lfoWave } from "../../src/audio/modulation";

test("random LFOs are bounded, deterministic and shared per source", () => {
  const seed = lfoSeed("source");
  expect(seed).not.toBe(lfoSeed("other"));
  for (let cycle = 0; cycle < 100; cycle++) {
    const held = lfoWave("sampleHold", cycle, seed);
    expect(held).toBe(lfoWave("sampleHold", cycle + 0.9, seed));
    expect(Math.abs(held)).toBeLessThanOrEqual(1);
    expect(Math.abs(lfoWave("random", cycle + 0.3, seed))).toBeLessThanOrEqual(1);
    expect(lfoWave("random", cycle + 0.999999, seed)).toBeCloseTo(lfoWave("random", cycle + 1, seed), 5);
  }
});
