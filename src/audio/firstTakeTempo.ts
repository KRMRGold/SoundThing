import * as Tone from "tone";
import { isBpm } from "./tempo";
import { masterSafetyInput } from "./masterLimiter";

// Idea 2: first take sets tempo. Infer a pulse from a free recording's
// onset envelope (autocorrelation), then snap the beat count to a musical
// number of beats for the loop length so the offered BPM makes the take
// loop exactly on the grid. The take itself is never changed: auditioning
// half/normal/double only clicks against it, and accepting sets the master
// clock plus the card's original BPM (equal, so playback rate stays 1).

export type FirstTakeTempo = { bpm: number; beats: number; confidence: number };

const minInferBpm = 40;
const maxInferBpm = 200;
const musicalBeats = [2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];

export function inferFirstTakeTempo(
  channels: readonly Float32Array[], sampleRate: number,
): FirstTakeTempo | undefined {
  const frames = channels[0]?.length ?? 0;
  const duration = frames / sampleRate;
  if (!channels.length || !(sampleRate > 0) || duration < 1.2 || duration > 120) return undefined;

  // Onset envelope: positive log-energy flux in 10 ms hops.
  const hop = Math.max(32, Math.round(sampleRate * 0.0058));
  const hops = Math.floor(frames / hop);
  if (hops < 100) return undefined;
  const envelope = new Float64Array(hops);
  let previous = 0;
  let peak = 0;
  for (let i = 0; i < hops; i++) {
    let sum = 0;
    for (let j = 0; j < hop; j++) {
      let sample = 0;
      for (const channel of channels) sample += channel[i * hop + j] ?? 0;
      sample /= channels.length;
      sum += sample * sample;
    }
    const level = Math.log(Math.sqrt(sum / hop) + 1e-6);
    envelope[i] = Math.max(0, level - previous);
    previous = level;
    peak = Math.max(peak, envelope[i]);
  }
  if (peak < 0.35) return undefined; // silence or a steady tone: no pulse to find
  // Light smoothing so a beat period between hops still correlates.
  for (let pass = 0; pass < 2; pass++) {
    const source = Float64Array.from(envelope);
    for (let i = 0; i < hops; i++) {
      envelope[i] = 0.25 * (source[i - 1] ?? 0) + 0.5 * source[i] + 0.25 * (source[i + 1] ?? 0);
    }
  }
  const energy = envelope.reduce((sum, value) => sum + value * value, 0);
  if (!(energy > 0)) return undefined;
  const prefix = new Float64Array(hops + 1);
  for (let i = 0; i < hops; i++) prefix[i + 1] = prefix[i] + envelope[i] * envelope[i];

  // Autocorrelation over beat periods, with a mild prior toward the
  // 80-120 BPM range so octave errors lose to the musical reading.
  const hopSeconds = hop / sampleRate;
  const minLag = Math.max(2, Math.floor(60 / maxInferBpm / hopSeconds));
  const maxLag = Math.min(hops - 2, Math.ceil(60 / minInferBpm / hopSeconds));
  if (maxLag <= minLag) return undefined;
  const scores: { lag: number; raw: number; score: number }[] = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < hops; i++) sum += envelope[i] * envelope[i + lag];
    const raw = sum / Math.sqrt(prefix[hops - lag] * (prefix[hops] - prefix[lag])) || 0;
    const bpm = 60 / (lag * hopSeconds);
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 100) / 0.7) ** 2);
    scores.push({ lag, raw, score: raw * (0.5 + 0.5 * prior) });
  }
  const chosen = scores.reduce((best, entry) => entry.score > best.score ? entry : best);
  const bestLag = chosen.lag;
  const bestRaw = chosen.raw;
  if (!bestLag || bestRaw < 0.35) return undefined;

  // Parabolic refinement around the peak lag.
  const at = (lag: number) => {
    let sum = 0;
    for (let i = 0; i + lag < hops; i++) sum += envelope[i] * envelope[i + lag];
    return sum / Math.sqrt(prefix[hops - lag] * (prefix[hops] - prefix[lag])) || 0;
  };
  const before = at(Math.max(minLag, bestLag - 1));
  const after = at(Math.min(maxLag, bestLag + 1));
  const curve = before - 2 * bestRaw + after;
  const shift = curve < 0 ? Math.max(-1, Math.min(1, 0.5 * (before - after) / curve)) : 0;
  const period = (bestLag + shift) * hopSeconds;
  const roughBpm = 60 / period;

  // Snap to a musical beat count for this loop length when close, so the
  // offered tempo makes the take loop exactly; otherwise round the count.
  const roughBeats = duration * roughBpm / 60;
  const snapped = musicalBeats.find((beats) => Math.abs(beats - roughBeats) / roughBeats < 0.09);
  const beats = snapped ?? Math.max(1, Math.round(roughBeats));
  const bpm = Math.round(beats * 60 / duration * 10) / 10;
  if (!isBpm(bpm) || Math.abs(bpm - roughBpm) / roughBpm > 0.12) {
    const plain = Math.round(roughBpm * 10) / 10;
    return isBpm(plain) ? { bpm: plain, beats, confidence: bestRaw } : undefined;
  }
  return { bpm, beats, confidence: bestRaw };
}

/** Half / normal / double readings of an inferred tempo, within range. */
export function firstTakeCandidates(bpm: number): { label: string; bpm: number }[] {
  return [
    { label: "½×", bpm: Math.round(bpm / 2 * 10) / 10 },
    { label: "1×", bpm },
    { label: "2×", bpm: Math.round(bpm * 2 * 10) / 10 },
  ].filter((candidate) => isBpm(candidate.bpm));
}

// Monitor-only audition clicks aligned to the take's loop position, so the
// user hears which reading fits without the take or the master clock
// changing. Returns a stop function.
export function startTempoAudition(bpm: number, loopSeconds: number, positionSeconds: number): () => void {
  const context = Tone.getContext().rawContext as AudioContext;
  const output = context.createGain();
  output.gain.value = 0.9;
  output.connect(masterSafetyInput());
  const period = 60 / bpm;
  const beatsPerLoop = Math.max(1, Math.round(loopSeconds / period));
  const startAt = context.currentTime + 0.06;
  // Beat index (within the loop) of the first click at/after the playhead.
  let beat = Math.ceil(positionSeconds / period - 1e-6);
  let nextTime = startAt + (beat * period - positionSeconds);
  if (nextTime < startAt) { beat++; nextTime += period; }
  const scheduled = new Set<OscillatorNode>();
  const click = (time: number, accent: boolean) => {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.frequency.value = accent ? 1400 : 900;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(accent ? 0.085 : 0.055, time + 0.002);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
    oscillator.connect(envelope).connect(output);
    oscillator.onended = () => { scheduled.delete(oscillator); oscillator.disconnect(); envelope.disconnect(); };
    scheduled.add(oscillator);
    oscillator.start(time);
    oscillator.stop(time + 0.04);
  };
  const tick = () => {
    while (nextTime < context.currentTime + 0.15) {
      click(nextTime, beat % beatsPerLoop === 0);
      beat++;
      nextTime += period;
      // Re-align to the loop boundary each pass so drift cannot build up
      // against a take whose length is not an exact beat multiple.
      if (beat % beatsPerLoop === 0) {
        const boundary = startAt - positionSeconds + Math.round((nextTime - startAt + positionSeconds) / loopSeconds) * loopSeconds;
        if (Math.abs(boundary - nextTime) < period / 2) nextTime = Math.max(context.currentTime + 0.02, boundary);
      }
    }
  };
  tick();
  const timer = window.setInterval(tick, 25);
  return () => {
    window.clearInterval(timer);
    for (const oscillator of scheduled) {
      try { oscillator.stop(context.currentTime); } catch { /* already stopped */ }
      oscillator.disconnect();
    }
    scheduled.clear();
    output.disconnect();
  };
}
