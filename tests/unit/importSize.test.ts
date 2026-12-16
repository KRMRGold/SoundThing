import { expect, test } from "vitest";
import { largeAudioSize } from "../../src/audio/importSize";

test("a short clip stays below the warning threshold", () => {
  expect(largeAudioSize({ length: 144_000, numberOfChannels: 2, duration: 3 })).toBeNull();
});

test("the decoded byte limit applies even to mono audio", () => {
  expect(largeAudioSize({ length: 25_000_000, numberOfChannels: 1, duration: 520 })).toBe(100_000_000);
});

test("a ten-minute stereo recording warns even at a low sample rate", () => {
  expect(largeAudioSize({ length: 4_800_000, numberOfChannels: 2, duration: 600 })).toBe(38_400_000);
});
