import { describe, expect, it } from "vitest";
import { detectTempo } from "../../src/audio/tempoDetect";

function clicks(bpm: number, seconds: number, offset = 0, sampleRate = 48000) {
  const data = new Float32Array(seconds * sampleRate);
  const period = 60 / bpm;
  for (let t = offset; t < seconds; t += period) {
    const start = Math.floor(t * sampleRate);
    for (let i = 0; i < 600 && start + i < data.length; i++) {
      data[start + i] += Math.sin(i / 8) * Math.exp(-i / 120);
    }
  }
  return [data];
}

describe("detectTempo", () => {
  it("finds 120 BPM clicks and their beat origin", () => {
    const found = detectTempo(clicks(120, 8, 0.25), 48000);
    expect(found).toBeDefined();
    expect(Math.abs(found!.bpm - 120)).toBeLessThan(3);
    expect(Math.abs(found!.beatOrigin - 0.25)).toBeLessThan(0.06);
    expect(found!.confidence).toBeGreaterThan(0.35);
  });
  it("finds 97 BPM clicks", () => {
    const found = detectTempo(clicks(97, 10), 48000);
    expect(found).toBeDefined();
    expect(Math.abs(found!.bpm - 97)).toBeLessThan(3);
  });
  it("does not halve sparse single-sample clicks", () => {
    const data = new Float32Array(8 * 48000);
    for (let i = 0; i < 16; i++) data[Math.floor(i * 0.5 * 48000)] = 0.25;
    const found = detectTempo([data], 48000);
    expect(Math.abs(found!.bpm - 120)).toBeLessThan(4);
  });
  it("returns nothing for a steady tone (one onset)", () => {
    const data = new Float32Array(4 * 48000);
    for (let i = 0; i < data.length; i++) data[i] = Math.sin(2 * Math.PI * 440 * i / 48000) * 0.25;
    expect(detectTempo([data], 48000)).toBeUndefined();
  });
  it("returns nothing for silence or a too-short clip", () => {
    expect(detectTempo([new Float32Array(48000 * 4)], 48000)).toBeUndefined();
    expect(detectTempo(clicks(120, 1), 48000)).toBeUndefined();
  });
});
