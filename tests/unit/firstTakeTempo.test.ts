import { expect, test } from "vitest";
import { firstTakeCandidates, inferFirstTakeTempo } from "../../src/audio/firstTakeTempo";

const rate = 44_100;

// Click/kick pulses on every beat, accent on the bar, like a first free
// take played to no click. Duration is an exact number of beats.
function pulseTake(bpm: number, beats: number, subdivisions = false) {
  const period = 60 / bpm;
  const samples = new Float32Array(Math.round(period * beats * rate));
  const hit = (at: number, level: number, frequency: number) => {
    const start = Math.round(at * rate);
    for (let i = 0; i < rate * 0.09 && start + i < samples.length; i++) {
      const time = i / rate;
      samples[start + i] += level * Math.exp(-time * 45) * Math.sin(2 * Math.PI * frequency * time);
    }
  };
  for (let beat = 0; beat < beats; beat++) {
    hit(beat * period, beat % 4 === 0 ? 0.9 : 0.65, beat % 4 === 0 ? 90 : 140);
    if (subdivisions) hit((beat + 0.5) * period, 0.3, 900);
  }
  return samples;
}

test("infers BPM and beat count from a pulsed free take", () => {
  const inferred = inferFirstTakeTempo([pulseTake(96, 8)], rate);
  expect(inferred?.beats).toBe(8);
  expect(inferred?.bpm).toBeCloseTo(96, 0);
  expect(inferred?.confidence).toBeGreaterThan(0.35);
});

test("infers faster and slower takes, subdivisions do not double it", () => {
  expect(inferFirstTakeTempo([pulseTake(140, 16)], rate)?.bpm).toBeCloseTo(140, 0);
  expect(inferFirstTakeTempo([pulseTake(72, 4)], rate)?.bpm).toBeCloseTo(72, 0);
  const withHats = inferFirstTakeTempo([pulseTake(100, 8, true)], rate);
  expect(withHats?.bpm).toBeCloseTo(100, 0);
});

test("stereo takes infer from the mono sum", () => {
  const take = pulseTake(120, 8);
  expect(inferFirstTakeTempo([take, take], rate)?.bpm).toBeCloseTo(120, 0);
});

test("steady tones and silence offer no tempo", () => {
  const tone = new Float32Array(rate * 4).map((_, i) => 0.5 * Math.sin(2 * Math.PI * 440 * i / rate));
  expect(inferFirstTakeTempo([tone], rate)).toBeUndefined();
  expect(inferFirstTakeTempo([new Float32Array(rate * 4)], rate)).toBeUndefined();
  expect(inferFirstTakeTempo([pulseTake(120, 4)], rate)?.bpm).toBeCloseTo(120, 0);
});

test("candidates are half, normal and double within range", () => {
  expect(firstTakeCandidates(96)).toEqual([
    { label: "½×", bpm: 48 }, { label: "1×", bpm: 96 }, { label: "2×", bpm: 192 },
  ]);
  expect(firstTakeCandidates(300).map((candidate) => candidate.label)).toEqual(["½×", "1×"]);
});
