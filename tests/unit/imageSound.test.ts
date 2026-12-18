import { describe, expect, it } from "vitest";
import { isImageFile, normalizeImageSound, rawBytesToSamples, scanToSamples, spectrogramToSamples } from "../../src/audio/imageSound";

const rms = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
const pixels = {
  width: 8, height: 8,
  brightness: Float32Array.from({ length: 64 }, (_, i) => ((i % 8) + Math.floor(i / 8)) / 14),
};

describe("image to sound", () => {
  it("recognizes supported pictures", () => {
    expect(isImageFile({ name: "x.PNG", type: "" })).toBe(true);
    expect(isImageFile({ name: "x", type: "image/webp" })).toBe(true);
    expect(isImageFile({ name: "x.wav", type: "audio/wav" })).toBe(false);
  });
  it("all modes are audible, normalized, and distinct", () => {
    const raw = rawBytesToSamples(Uint8Array.from({ length: 5000 }, (_, i) => (i * 37) % 256));
    const scan = scanToSamples(pixels);
    const spectrogram = spectrogramToSamples(pixels);
    for (const samples of [raw, scan, spectrogram]) {
      expect(rms(samples)).toBeGreaterThan(0.05);
      expect(samples.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0)).toBeLessThanOrEqual(0.9);
    }
    expect(scan.length).toBe(4 * 44100);
    expect(spectrogram.length).toBe(4 * 44100);
    expect(Math.abs(rms(scan) - rms(spectrogram))).toBeGreaterThan(0.01);
  });
  it("validates stored settings", () => {
    expect(normalizeImageSound({ mode: "scan", image: "data:image/png;base64,AAAA" })?.mode).toBe("scan");
    expect(normalizeImageSound({ mode: "scan", image: "https://example.com/x.png" })).toBeUndefined();
    expect(normalizeImageSound({ mode: "nope", image: "data:image/png;base64,AAAA" })).toBeUndefined();
  });
});
