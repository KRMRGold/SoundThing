// Similar-sound features: a tiny character fingerprint per sound —
// brightness (spectral centroid), length/decay, noisiness (zero-crossing
// rate) and punch (crest factor) — so Files can plot sounds on a map
// where near = similar and list a selected sound's nearest cousins.

export type SoundFeatures = {
  /** 0 dark .. 1 bright (log spectral centroid). */
  brightness: number;
  /** 0 short .. 1 long (log duration). */
  length: number;
  /** 0 tonal .. 1 noisy (zero-crossing rate). */
  noisiness: number;
  /** 0 sustained .. 1 punchy (crest factor). */
  punch: number;
  duration: number;
  centroidHz: number;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

function fftMagnitudes(frame: Float32Array): Float32Array {
  const n = frame.length;
  const real = Float32Array.from(frame);
  const imag = new Float32Array(n);
  // Iterative radix-2 FFT (n is a power of two).
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = -2 * Math.PI / size;
    const wr = Math.cos(angle); const wi = Math.sin(angle);
    for (let base = 0; base < n; base += size) {
      let cwr = 1; let cwi = 0;
      for (let k = 0; k < size / 2; k++) {
        const a = base + k; const b = a + size / 2;
        const tr = real[b] * cwr - imag[b] * cwi;
        const ti = real[b] * cwi + imag[b] * cwr;
        real[b] = real[a] - tr; imag[b] = imag[a] - ti;
        real[a] += tr; imag[a] += ti;
        [cwr, cwi] = [cwr * wr - cwi * wi, cwr * wi + cwi * wr];
      }
    }
  }
  const magnitudes = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) magnitudes[i] = Math.hypot(real[i], imag[i]);
  return magnitudes;
}

/** Analyze mono samples (already mixed down) into map features. */
export function analyzeSound(samples: Float32Array, sampleRate: number): SoundFeatures {
  const duration = samples.length / sampleRate;
  let peak = 0; let sumSquares = 0; let crossings = 0;
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i];
    peak = Math.max(peak, Math.abs(value));
    sumSquares += value * value;
    if (i > 0 && (value >= 0) !== (samples[i - 1] >= 0)) crossings++;
  }
  const rms = samples.length ? Math.sqrt(sumSquares / samples.length) : 0;
  const zcr = samples.length ? crossings / samples.length : 0;
  // Spectral centroid from a few Hann-windowed frames spread over the
  // loudest part of the sound.
  const frameSize = 2048;
  let weighted = 0; let total = 0;
  const frameCount = Math.max(1, Math.min(8, Math.floor(samples.length / frameSize)));
  for (let f = 0; f < frameCount; f++) {
    const start = Math.floor((samples.length - frameSize) * (frameCount === 1 ? 0 : f / (frameCount - 1)));
    if (start < 0) break;
    const frame = new Float32Array(frameSize);
    for (let i = 0; i < frameSize; i++)
      frame[i] = (samples[start + i] ?? 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (frameSize - 1)));
    const magnitudes = fftMagnitudes(frame);
    for (let bin = 1; bin < magnitudes.length; bin++) {
      weighted += magnitudes[bin] * bin * sampleRate / frameSize;
      total += magnitudes[bin];
    }
  }
  const centroidHz = total > 0 ? weighted / total : 0;
  return {
    brightness: clamp01((Math.log2(Math.max(60, centroidHz)) - Math.log2(120)) / (Math.log2(9000) - Math.log2(120))),
    length: clamp01((Math.log2(Math.max(0.03, duration)) - Math.log2(0.05)) / (Math.log2(8) - Math.log2(0.05))),
    noisiness: clamp01(zcr * 6),
    punch: clamp01(((peak / Math.max(rms, 1e-6)) - 1.4) / 6),
    duration, centroidHz: Math.round(centroidHz),
  };
}

/** Rough character label from the fingerprint (map clusters/tooltips). */
export function soundCharacter(features: SoundFeatures): string {
  const { brightness, length, noisiness, punch } = features;
  if (brightness < 0.32 && length < 0.45 && punch > 0.35) return "Bass / kick";
  if (brightness > 0.62 && length < 0.35 && noisiness > 0.35) return "Hats / noise";
  if (brightness > 0.55 && length < 0.4) return "Plucks / perc";
  if (length > 0.62 && noisiness < 0.4) return "Pads / long tones";
  if (length > 0.55) return "Loops / textures";
  if (brightness < 0.4) return "Dark tones";
  return "Keys / mids";
}

/** 0..1 similarity (1 = identical fingerprint). */
export function soundSimilarity(a: SoundFeatures, b: SoundFeatures): number {
  const distance = Math.sqrt(
    (a.brightness - b.brightness) ** 2 * 1.4
    + (a.length - b.length) ** 2
    + (a.noisiness - b.noisiness) ** 2 * 0.8
    + (a.punch - b.punch) ** 2 * 0.6);
  return clamp01(1 - distance / 1.15);
}
