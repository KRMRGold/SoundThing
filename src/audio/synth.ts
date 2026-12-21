import { validEffectGainDb } from "./effectGain";
import { noteFrequency } from "./resonator";

// Make synth (idea 8): analyze a sample selection — root pitch by
// autocorrelation, one stable cycle as a 16-harmonic additive spectrum,
// amplitude envelope from RMS windows — and spawn an editable synth
// card. The original sample card is untouched; the synth stores only
// parameters (no audio), so it plays any pitch for any length.

export const synthHarmonics = 16;
export const minSynthNote = 24;
export const maxSynthNote = 96;

export type SynthSettings = {
  type: "synth";
  rootNote: number; // analyzed pitch; keys are absolute, root is reference
  transpose?: number; // semitones added to played notes (octave/transpose header)
  harmonics: number[]; // 16 amplitudes 0..1, fundamental first
  attack: number; // seconds
  decay: number; // seconds to sustain
  sustain: number; // percent of peak
  release: number; // seconds
  brightness: number; // percent, wet lowpass
  mix: number; // percent wet (dry lets a wired input through)
  outputGainDb?: number;
  bypass: boolean;
};

export const defaultSynth: SynthSettings = {
  type: "synth", rootNote: 57,
  harmonics: Array.from({ length: synthHarmonics }, (_, index) => Math.round(100 / (index + 1)) / 100),
  attack: 0.01, decay: 0.4, sustain: 70, release: 0.4, brightness: 75, mix: 100, bypass: false,
};

const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export function isSynthSettings(value: unknown): value is SynthSettings {
  if (!value || typeof value !== "object") return false;
  const { type, rootNote, transpose, harmonics, attack, decay, sustain, release, brightness, mix, outputGainDb, bypass } =
    value as Partial<SynthSettings>;
  return type === "synth"
    && typeof rootNote === "number" && Number.isInteger(rootNote) && rootNote >= minSynthNote && rootNote <= maxSynthNote
    && (transpose === undefined || (Number.isInteger(transpose) && transpose >= -36 && transpose <= 36))
    && Array.isArray(harmonics) && harmonics.length === synthHarmonics
    && harmonics.every((entry) => inRange(entry, 0, 1)) && harmonics.some((entry) => entry > 0)
    && inRange(attack, 0.001, 2) && inRange(decay, 0.02, 4) && inRange(sustain, 0, 100)
    && inRange(release, 0.02, 4) && inRange(brightness, 0, 100) && inRange(mix, 0, 100)
    && validEffectGainDb(outputGainDb) && typeof bypass === "boolean";
}

export type SynthAnalysis = { settings: SynthSettings; confident: boolean; frequency: number };

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round3 = (value: number) => Math.round(value * 1000) / 1000;

// Autocorrelation pitch on a window, 50..1200 Hz. Returns the best lag's
// frequency and normalized correlation; octave errors are damped by
// preferring the shortest lag within 90% of the best correlation.
function estimatePitch(samples: Float32Array, sampleRate: number) {
  const minLag = Math.floor(sampleRate / 1200);
  const maxLag = Math.min(Math.floor(sampleRate / 50), Math.floor(samples.length / 2));
  if (maxLag <= minLag) return { frequency: 0, confidence: 0 };
  let energy = 0;
  for (const sample of samples) energy += sample * sample;
  if (energy <= 1e-9) return { frequency: 0, confidence: 0 };
  // Normalized autocorrelation (per-lag overlap energy), so a decaying
  // envelope does not bias toward short lags.
  const correlations = new Float32Array(maxLag + 1);
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0, left = 0, right = 0;
    const count = samples.length - lag;
    for (let index = 0; index < count; index++) {
      sum += samples[index] * samples[index + lag];
      left += samples[index] ** 2;
      right += samples[index + lag] ** 2;
    }
    correlations[lag] = sum / Math.max(1e-12, Math.sqrt(left * right));
    if (correlations[lag] > best) best = correlations[lag];
  }
  // First local peak within 92% of the best: the true period, not a
  // multiple of it (octave-down) or a shoulder on the way up.
  let lag = correlations.indexOf(best);
  for (let at = minLag + 1; at < maxLag; at++) {
    if (correlations[at] >= best * 0.92
      && correlations[at] >= correlations[at - 1] && correlations[at] >= correlations[at + 1]) {
      lag = at;
      break;
    }
  }
  // Parabolic interpolation around the peak for sub-sample accuracy.
  const before = correlations[lag - 1] ?? correlations[lag];
  const after = correlations[lag + 1] ?? correlations[lag];
  const shift = (before - after) / Math.max(1e-9, 2 * (before - 2 * correlations[lag] + after));
  return { frequency: sampleRate / (lag + clamp(shift, -1, 1)), confidence: best };
}

function goertzel(samples: Float32Array, sampleRate: number, target: number) {
  const phase = 2 * Math.PI * target / sampleRate;
  let real = 0, imaginary = 0, weight = 0;
  for (let index = 0; index < samples.length; index++) {
    const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * index / Math.max(1, samples.length - 1));
    real += samples[index] * window * Math.cos(phase * index);
    imaginary += samples[index] * window * Math.sin(phase * index);
    weight += window;
  }
  return weight ? 2 * Math.hypot(real, imaginary) / weight : 0;
}

// Harmonic magnitudes at k*f0 over a Hann window (Goertzel per harmonic).
function harmonicSpectrum(allSamples: Float32Array, sampleRate: number, frequency: number) {
  // Trim to whole cycles so harmonic bins do not leak into each other.
  const cycles = Math.max(4, Math.floor(allSamples.length * frequency / sampleRate));
  const samples = allSamples.subarray(0, Math.min(allSamples.length, Math.floor(cycles * sampleRate / frequency)));
  const magnitudes: number[] = [];
  for (let harmonic = 1; harmonic <= synthHarmonics; harmonic++) {
    const target = frequency * harmonic;
    if (target >= sampleRate * 0.45) { magnitudes.push(0); continue; }
    magnitudes.push(goertzel(samples, sampleRate, target));
  }
  const peak = Math.max(...magnitudes, 1e-9);
  return magnitudes.map((magnitude) => round3(clamp(magnitude / peak, 0, 1)));
}

export function analyzeSampleToSynth(channels: readonly Float32Array[], sampleRate: number,
  startSeconds: number, endSeconds: number): SynthAnalysis {
  const start = clamp(Math.floor(startSeconds * sampleRate), 0, channels[0]?.length ?? 0);
  const end = clamp(Math.floor(endSeconds * sampleRate), start, channels[0]?.length ?? 0);
  const length = Math.max(1, end - start);
  const mono = new Float32Array(length);
  for (const channel of channels) {
    for (let index = 0; index < length; index++) mono[index] += (channel[start + index] ?? 0) / channels.length;
  }
  // Envelope: 5 ms RMS windows over the selection.
  const windowSize = Math.max(16, Math.floor(sampleRate * 0.005));
  const rms: number[] = [];
  for (let at = 0; at < length; at += windowSize) {
    let sum = 0;
    const count = Math.min(windowSize, length - at);
    for (let index = 0; index < count; index++) sum += mono[at + index] ** 2;
    rms.push(Math.sqrt(sum / count));
  }
  const peak = Math.max(...rms, 1e-9);
  const peakAt = rms.indexOf(peak);
  const secondsPerWindow = windowSize / sampleRate;
  const attack = clamp((peakAt + 1) * secondsPerWindow, 0.001, 1);
  // Sustain: median RMS over the middle-to-late selection.
  const tail = rms.slice(Math.floor(rms.length * 0.4)).sort((a, b) => a - b);
  const sustainLevel = tail.length ? tail[Math.floor(tail.length / 2)] / peak : 0.7;
  const sustain = clamp(Math.round(sustainLevel * 100), 5, 95);
  // Decay: time from peak until RMS first settles near sustain.
  let decayWindows = rms.length - peakAt;
  for (let at = peakAt; at < rms.length; at++) {
    if (rms[at] / peak <= sustainLevel + 0.08) { decayWindows = at - peakAt; break; }
  }
  const decay = clamp(decayWindows * secondsPerWindow, 0.02, 2);
  // Release: if the selection ends quiet, the audible tail length;
  // a selection cut while still sounding gets a musical default.
  let lastAudible = rms.length - 1;
  while (lastAudible > peakAt && rms[lastAudible] / peak < 0.03) lastAudible--;
  const endsQuiet = lastAudible < rms.length - 2;
  const release = endsQuiet
    ? clamp((rms.length - lastAudible) * secondsPerWindow + 0.1, 0.05, 2)
    : 0.4;
  // Pitch + cycle spectrum from the loudest stable stretch after attack.
  const pitchStart = Math.min(length - 1, Math.floor((peakAt * secondsPerWindow + 0.01) * sampleRate));
  const pitchWindow = mono.subarray(pitchStart, Math.min(length, pitchStart + Math.floor(sampleRate * 0.3)));
  const estimated = estimatePitch(pitchWindow, sampleRate);
  const confidence = estimated.confidence;
  // Refine by spectral peak: autocorrelation lag quantization is ~1%
  // at low pitches, enough to skew harmonic ratios.
  let frequency = estimated.frequency;
  if (frequency > 0) {
    let bestMagnitude = -1;
    for (let step = -20; step <= 20; step++) {
      const candidate = estimated.frequency * 2 ** (step / 20 * 0.04);
      const magnitude = goertzel(pitchWindow, sampleRate, candidate);
      if (magnitude > bestMagnitude) { bestMagnitude = magnitude; frequency = candidate; }
    }
  }
  const confident = confidence > 0.55 && frequency > 0;
  const rootNote = confident
    ? clamp(Math.round(69 + 12 * Math.log2(frequency / 440)), minSynthNote, maxSynthNote)
    : defaultSynth.rootNote;
  const harmonics = confident
    ? harmonicSpectrum(pitchWindow, sampleRate, frequency)
    : [...defaultSynth.harmonics];
  if (harmonics.every((entry) => entry < 0.02)) harmonics[0] = 1;
  return {
    confident,
    frequency: confident ? frequency : noteFrequency(rootNote),
    settings: {
      ...defaultSynth, rootNote, harmonics,
      attack: round3(attack), decay: round3(decay), sustain, release: round3(release),
    },
  };
}

type Voice = { oscillators: OscillatorNode[]; gain: GainNode };

// Additive oscillator bank: one sine per audible harmonic, shared
// ADSR gain per voice. Brightness is a lowpass over the whole card.
export function createSynth(context: BaseAudioContext) {
  const input = context.createGain(); // dry path is the mixer's; input unused
  const output = context.createGain();
  const tone = context.createBiquadFilter();
  tone.type = "lowpass";
  tone.Q.value = 0.5;
  tone.connect(output);
  let settings: SynthSettings = defaultSynth;
  const voices = new Map<number, Voice>();

  function stopVoice(note: number, fadeSeconds: number) {
    const voice = voices.get(note);
    if (!voice) return;
    voices.delete(note);
    const time = context.currentTime;
    voice.gain.gain.cancelScheduledValues(time);
    voice.gain.gain.setTargetAtTime(0, time, Math.max(0.005, fadeSeconds / 3));
    for (const oscillator of voice.oscillators) oscillator.stop(time + fadeSeconds + 0.05);
    window.setTimeout(() => {
      for (const oscillator of voice.oscillators) oscillator.disconnect();
      voice.gain.disconnect();
    }, (fadeSeconds + 0.1) * 1000);
  }

  return {
    input, output,
    update(next: SynthSettings) {
      settings = next;
      const cutoff = 400 * (16_000 / 400) ** (next.brightness / 100);
      tone.frequency.setTargetAtTime(Math.min(cutoff, context.sampleRate / 2), context.currentTime, 0.03);
      if (next.bypass) for (const note of [...voices.keys()]) stopVoice(note, 0.03);
    },
    noteOn(note: number, velocity = 0.9) {
      if (settings.bypass) return;
      stopVoice(note, 0.01);
      const time = context.currentTime;
      const gain = context.createGain();
      gain.gain.value = 0;
      gain.connect(tone);
      const norm = Math.sqrt(settings.harmonics.reduce((sum, entry) => sum + entry * entry, 0)) || 1;
      const peak = 0.45 * clamp(velocity, 0.05, 1);
      const oscillators: OscillatorNode[] = [];
      settings.harmonics.forEach((amplitude, index) => {
        if (amplitude < 0.01) return;
        const frequency = noteFrequency(note + (settings.transpose ?? 0)) * (index + 1);
        if (frequency >= context.sampleRate / 2) return;
        const oscillator = context.createOscillator();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        const harmonicGain = context.createGain();
        harmonicGain.gain.value = amplitude / norm;
        oscillator.connect(harmonicGain).connect(gain);
        oscillator.start(time);
        oscillators.push(oscillator);
      });
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(peak, time + settings.attack);
      gain.gain.setTargetAtTime(peak * settings.sustain / 100, time + settings.attack,
        Math.max(0.01, settings.decay / 3));
      voices.set(note, { oscillators, gain });
    },
    noteOff(note: number) {
      stopVoice(note, settings.release);
    },
    allNotesOff() {
      for (const note of [...voices.keys()]) stopVoice(note, 0.03);
    },
    get heldNotes() { return [...voices.keys()]; },
    dispose() {
      for (const note of [...voices.keys()]) stopVoice(note, 0.01);
      input.disconnect();
      tone.disconnect();
      output.disconnect();
    },
  };
}
