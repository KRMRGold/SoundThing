// Groove extraction: find onsets in a loop/break, quantize them to the
// nearest 16th step, and keep how far each hit sat from the grid (the
// swing/human feel) plus its relative velocity. The result drives a
// Sequencer row whose steps trigger early/late by the extracted offsets.
import { normalizeStepLength, stepLengths, type GrooveSettings } from "./sequencer";

export type GrooveOnset = { time: number; velocity: number };
export type ExtractedGroove = {
  length: number;
  steps: boolean[];
  velocities: (number | null)[];
  groove: GrooveSettings;
  onsetCount: number;
};

/** Energy-flux onset detection over [start, end) seconds. */
export function detectOnsets(samples: Float32Array, sampleRate: number,
  start = 0, end = samples.length / sampleRate): GrooveOnset[] {
  const from = Math.max(0, Math.floor(start * sampleRate));
  const to = Math.min(samples.length, Math.ceil(end * sampleRate));
  if (to - from < sampleRate * 0.05) return [];
  const hop = Math.max(64, Math.round(sampleRate * 0.005)); // 5 ms
  const frames = Math.floor((to - from) / hop);
  const energy = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame++) {
    let sum = 0;
    const base = from + frame * hop;
    for (let i = 0; i < hop; i++) { const v = samples[base + i] ?? 0; sum += v * v; }
    energy[frame] = Math.sqrt(sum / hop);
  }
  const peak = Math.max(...energy, 1e-6);
  const onsets: GrooveOnset[] = [];
  const minGapFrames = Math.round(0.06 / 0.005); // 60 ms between hits
  let lastFrame = -minGapFrames;
  for (let frame = 1; frame < frames; frame++) {
    // Adaptive threshold: local average over the previous ~120 ms.
    let local = 0; let count = 0;
    for (let back = Math.max(0, frame - 24); back < frame; back++) { local += energy[back]; count++; }
    local = count ? local / count : 0;
    const flux = energy[frame] - energy[frame - 1];
    const strong = energy[frame] > Math.max(local * 1.6, peak * 0.08)
      && flux > peak * 0.04;
    // A hit at the very start of the region has no preceding frame.
    const atStart = frame === 1 && energy[0] > peak * 0.25;
    if ((strong || atStart) && frame - lastFrame >= minGapFrames) {
      // Velocity from the loudest frame in the next 40 ms.
      let loudest = energy[frame];
      for (let ahead = frame; ahead < Math.min(frames, frame + 8); ahead++)
        loudest = Math.max(loudest, energy[ahead]);
      onsets.push({
        time: start + (atStart ? 0 : frame * hop / sampleRate),
        velocity: Math.max(0.15, Math.min(1, loudest / peak)),
      });
      lastFrame = frame;
    }
  }
  return onsets;
}

/**
 * Map onsets onto a 16th grid spanning the region. Length snaps to the
 * nearest supported step count (1/2/4 bars at the given BPM, or the
 * region's own duration when it is not tempo-sized).
 */
export function extractGroove(samples: Float32Array, sampleRate: number, options: {
  start?: number; end?: number; bpm: number; name?: string;
}): ExtractedGroove | undefined {
  const start = options.start ?? 0;
  const end = options.end ?? samples.length / sampleRate;
  const duration = end - start;
  if (duration <= 0.1 || !(options.bpm > 0)) return undefined;
  const onsets = detectOnsets(samples, sampleRate, start, end);
  if (!onsets.length) return undefined;
  const beats = duration * options.bpm / 60;
  const idealSteps = beats * 4;
  const length = normalizeStepLength(
    [...stepLengths].sort((a, b) =>
      Math.abs(Math.log2(a / idealSteps)) - Math.abs(Math.log2(b / idealSteps)))[0]);
  const stepDuration = duration / length;
  const steps = Array.from({ length }, () => false);
  const velocities: (number | null)[] = Array.from({ length }, () => null);
  const offsets = Array.from({ length }, () => 0);
  for (const onset of onsets) {
    const position = (onset.time - start) / stepDuration;
    const step = ((Math.round(position) % length) + length) % length;
    let offset = position - Math.round(position);
    if (Math.round(position) >= length) offset = position - length; // wrap hit belongs to step 0 early
    offset = Math.max(-0.45, Math.min(0.45, offset));
    // Strongest hit wins a contested step.
    if (!steps[step] || onset.velocity > (velocities[step] ?? 0)) {
      steps[step] = true;
      velocities[step] = Math.round(onset.velocity * 100) / 100;
      offsets[step] = Math.round(offset * 1000) / 1000;
    }
  }
  if (!steps.some(Boolean)) return undefined;
  return {
    length, steps, velocities, onsetCount: onsets.length,
    groove: { ...(options.name && { name: options.name }), amount: 1, offsets },
  };
}
