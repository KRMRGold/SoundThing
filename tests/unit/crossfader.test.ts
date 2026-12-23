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

test("deck gain, cue audition, EQ kill validation and filter sweep", async () => {
  const { deckFilter, deckForCard, defaultDeck } = await import("../../src/audio/crossfader");
  const deckA = { ...defaultDeck(), gainDb: -6, cue: true, lowDb: -60 };
  const pair = { a: ["a"], b: ["c"], position: 100, decks: { a: deckA, b: defaultDeck() } };
  const active = new Set(["a", "c"]);
  // Cue hears deck A at its gain even with the fader hard to B.
  expect(blendGains([pair], active).get("a")).toBeCloseTo(10 ** (-6 / 20));
  expect(blendGains([pair], active).get("c")).toBeCloseTo(1);
  // Lone deck still applies gain/cue (prepare before the other side exists).
  expect(blendGains([pair], new Set(["a"])).get("a")).toBeCloseTo(10 ** (-6 / 20));
  expect(validCrossfader(pair)).toBe(true);
  expect(validCrossfader({ ...pair, decks: { a: { ...deckA, lowDb: -61 }, b: defaultDeck() } })).toBe(false);
  expect(validCrossfader({ ...pair, decks: { a: { ...deckA, bpm: 500 }, b: defaultDeck() } })).toBe(false);
  expect(deckForCard([pair], "a")?.lowDb).toBe(-60);
  expect(deckFilter({ ...defaultDeck(), filter: -100 })).toEqual({ type: "lowpass", frequency: 80 });
  expect(deckFilter({ ...defaultDeck(), filter: 100 }).type).toBe("highpass");
  expect(deckFilter(defaultDeck()).frequency).toBe(20000);
});
