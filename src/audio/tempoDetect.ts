// Auto BPM / beat-origin detection for dropped audio: onset-envelope
// autocorrelation over 60-180 BPM, then the phase (first-beat time)
// from onset peaks modulo the beat period. Pure and unit-testable;
// callers decide whether confidence is high enough to apply.

export type DetectedTempo = { bpm: number; beatOrigin: number; confidence: number;
  /** Where the BPM came from: file metadata/filename (exact) or audio. */
  source?: "filename" | "metadata" | "detected" };

const minBpm = 60;
const maxBpm = 180;

/** Onset envelope: positive energy jumps, one value per hop. */
export function onsetEnvelope(channels: readonly Float32Array[], _sampleRate: number, hop = 512): Float32Array {
  const length = Math.min(...channels.map((c) => c.length));
  const frames = Math.floor(length / hop);
  const envelope = new Float32Array(frames);
  let previous = 0;
  for (let frame = 0; frame < frames; frame++) {
    let energy = 0;
    for (const channel of channels) {
      for (let i = frame * hop; i < (frame + 1) * hop; i += 4) energy += channel[i] * channel[i];
    }
    energy = Math.sqrt(energy);
    envelope[frame] = Math.max(0, energy - previous);
    previous = energy;
  }
  return envelope;
}

export function detectTempo(channels: readonly Float32Array[], sampleRate: number): DetectedTempo | undefined {
  if (!channels.length || sampleRate <= 0) return undefined;
  const duration = Math.min(...channels.map((c) => c.length)) / sampleRate;
  if (duration < 1.5) return undefined;
  const hop = 512;
  const envelope = onsetEnvelope(channels, sampleRate, hop);
  const hopSeconds = hop / sampleRate;
  const peak = Math.max(...envelope);
  if (!(peak > 0)) return undefined;
  // A steady tone / pad has one onset: no beat to find, however the
  // autocorrelation happens to land. Require repeated strong onsets.
  let strongOnsets = 0;
  for (let i = 1; i < envelope.length - 1; i++) {
    if (envelope[i] >= peak * 0.35 && envelope[i] >= envelope[i - 1] && envelope[i] >= envelope[i + 1]) strongOnsets++;
  }
  if (strongOnsets < 4) return undefined;
  // Normalize and remove the mean so steady noise does not correlate.
  const mean = envelope.reduce((sum, v) => sum + v, 0) / envelope.length;
  const signal = Float32Array.from(envelope, (v) => v / peak - mean / peak);
  const minLag = Math.max(2, Math.floor(60 / maxBpm / hopSeconds));
  const maxLag = Math.min(signal.length - 2, Math.ceil(60 / minBpm / hopSeconds));
  if (maxLag <= minLag) return undefined;
  let bestLag = 0;
  let bestScore = -Infinity;
  const scores: number[] = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    let score = 0;
    for (let i = 0; i + lag < signal.length; i++) score += signal[i] * signal[i + lag];
    // Prefer the fundamental: half/double-time lags score similarly on
    // four-on-the-floor material, so bias mildly toward 90-140 BPM.
    const bpm = 60 / (lag * hopSeconds);
    const weighted = score / (signal.length - lag) * (1 - 0.12 * Math.abs(Math.log2(bpm / 115)));
    scores.push(weighted);
    if (weighted > bestScore) { bestScore = weighted; bestLag = lag; }
  }
  if (!bestLag) return undefined;
  // Half-time trap: sparse clicks correlate as strongly at double the
  // period. If half the lag scores nearly as well, it is the beat.
  while (bestLag / 2 >= minLag) {
    const half = Math.round(bestLag / 2);
    const halfScore = scores[half - minLag] ?? -Infinity;
    if (halfScore < bestScore * 0.72) break;
    bestLag = half; bestScore = halfScore;
  }
  // Confidence: best score against the median lag score.
  const sorted = [...scores].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 0;
  const confidence = Math.max(0, Math.min(1, (bestScore - median) / (Math.abs(bestScore) + 1e-9)));
  const period = bestLag * hopSeconds;
  const bpm = Math.round(60 / period * 10) / 10;
  // Beat origin: onset-weighted phase of strong onsets in the period.
  const phases: number[] = [];
  for (let i = 1; i < envelope.length - 1; i++) {
    if (envelope[i] < peak * 0.35 || envelope[i] < envelope[i - 1] || envelope[i] < envelope[i + 1]) continue;
    phases.push((i * hopSeconds) % period);
  }
  // Circular mean anchored on the first strong onset, so phases near
  // the wrap average correctly instead of landing mid-period.
  let beatOrigin = 0;
  if (phases.length) {
    const anchor = phases[0];
    let deltaSum = 0;
    let count = 0;
    for (const phase of phases) {
      let delta = phase - anchor;
      if (delta > period / 2) delta -= period;
      if (delta < -period / 2) delta += period;
      if (Math.abs(delta) < period / 4) { deltaSum += delta; count += 1; }
    }
    beatOrigin = (anchor + (count ? deltaSum / count : 0)) % period;
  }
  if (beatOrigin < 0) beatOrigin += period;
  return { bpm, beatOrigin: Math.round(beatOrigin * 1000) / 1000, confidence: Math.round(confidence * 100) / 100 };
}

/** Apply threshold: only confident detections seed a card's tempo. */
export const tempoDetectThreshold = 0.35;
