import { validEffectGainDb } from "./effectGain";
import { createWorkletNode } from "./workletNode";

// Three sound-design experiments: Spectral delay (a filterbank whose
// bands are delayed progressively, so a sound smears apart by
// frequency), Wavefolder (triangle-folding waveshaper), and Buffer
// repeater (stutter: capture the last slice and repeat it).

const bounded = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

// --- Spectral delay -------------------------------------------------
export const spectralBandCounts = [8, 12, 16] as const;
export type SpectralSettings = {
  type: "spectral";
  bands: typeof spectralBandCounts[number];
  /** Base band delay in milliseconds. */
  time: number;
  /** Delay tilt across bands, percent: + highs later, - lows later. */
  spread: number;
  feedback: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultSpectral: SpectralSettings = {
  type: "spectral", bands: 12, time: 180, spread: 70, feedback: 35, mix: 55, bypass: false,
};
export function isSpectralSettings(value: unknown): value is SpectralSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<SpectralSettings>;
  return s.type === "spectral" && spectralBandCounts.includes(s.bands as typeof spectralBandCounts[number])
    && bounded(s.time, 10, 1500) && bounded(s.spread, -100, 100)
    && bounded(s.feedback, 0, 85) && bounded(s.mix, 0, 100)
    && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
export function spectralBandFrequencies(bands: number): number[] {
  const low = 90, high = 9_000;
  return Array.from({ length: bands }, (_, index) =>
    low * (high / low) ** (bands === 1 ? 0 : index / (bands - 1)));
}
/** Delay for one band: spread tilts times up to 4x either way. */
export function spectralBandDelay(settings: Pick<SpectralSettings, "bands" | "time" | "spread">, index: number) {
  const norm = index / Math.max(1, settings.bands - 1);
  const factor = Math.exp(settings.spread / 100 * (norm - 0.5) * 2 * Math.log(4));
  return Math.max(0.001, Math.min(6, settings.time / 1000 * factor));
}
export function createSpectral(context: BaseAudioContext, initial: SpectralSettings) {
  const input = context.createGain();
  const output = context.createGain();
  let settings = initial;
  let bandNodes: { filter: BiquadFilterNode; delay: DelayNode; feedback: GainNode; gain: GainNode }[] = [];
  function buildBands() {
    for (const band of bandNodes) {
      band.filter.disconnect(); band.delay.disconnect(); band.feedback.disconnect(); band.gain.disconnect();
    }
    bandNodes = [];
    const frequencies = spectralBandFrequencies(settings.bands);
    const compensation = 2.6 / Math.sqrt(settings.bands);
    frequencies.forEach((frequency, index) => {
      const filter = context.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = frequency;
      filter.Q.value = 1.1;
      const delay = context.createDelay(6);
      delay.delayTime.value = spectralBandDelay(settings, index);
      const feedback = context.createGain();
      feedback.gain.value = settings.feedback / 100 * 0.9;
      const gain = context.createGain();
      gain.gain.value = compensation;
      input.connect(filter).connect(delay).connect(gain).connect(output);
      delay.connect(feedback).connect(delay);
      bandNodes.push({ filter, delay, feedback, gain });
    });
  }
  function update(next: SpectralSettings) {
    const rebuild = next.bands !== settings.bands;
    settings = next;
    if (rebuild || !bandNodes.length) { buildBands(); return; }
    const time = context.currentTime;
    bandNodes.forEach((band, index) => {
      band.delay.delayTime.setTargetAtTime(spectralBandDelay(settings, index), time, 0.02);
      band.feedback.gain.setTargetAtTime(settings.feedback / 100 * 0.9, time, 0.01);
    });
  }
  buildBands();
  return {
    input, output, update,
    // Mute: fresh delay lines, like Multitap — collapsing delayTime
    // would sweep stored audio back out after the wet mute ends.
    flush: () => {
      bandNodes.forEach((band, index) => {
        try { band.filter.disconnect(band.delay); } catch { /* gone */ }
        band.delay.disconnect(); band.feedback.disconnect();
        band.delay = context.createDelay(6);
        band.delay.delayTime.value = spectralBandDelay(settings, index);
        band.filter.connect(band.delay).connect(band.gain);
        band.delay.connect(band.feedback).connect(band.delay);
      });
    },
    dispose: () => {
      for (const band of bandNodes) {
        band.filter.disconnect(); band.delay.disconnect(); band.feedback.disconnect(); band.gain.disconnect();
      }
      input.disconnect(); output.disconnect();
    },
  };
}

// --- Wavefolder -----------------------------------------------------
export type WavefolderSettings = {
  type: "wavefolder";
  /** Fold amount, percent: how hard the wave folds back on itself. */
  drive: number;
  /** DC bias before folding, percent: even harmonics / asymmetry. */
  symmetry: number;
  /** Post-fold lowpass in Hz. */
  tone: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultWavefolder: WavefolderSettings = {
  type: "wavefolder", drive: 55, symmetry: 0, tone: 9_000, mix: 100, bypass: false,
};
export function isWavefolderSettings(value: unknown): value is WavefolderSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<WavefolderSettings>;
  return s.type === "wavefolder" && bounded(s.drive, 0, 100) && bounded(s.symmetry, -100, 100)
    && bounded(s.tone, 300, 20_000) && bounded(s.mix, 0, 100)
    && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
/** Smooth triangle fold: peaks reflect instead of clipping. */
export function foldSample(value: number, drive: number, symmetry: number) {
  // Amount reaches 16x so even quiet (-18 dB) signals fold at high
  // Drive; compensation keeps loudness roughly steady across the knob.
  const amount = 1 + drive / 100 * 15;
  const biased = value * amount + symmetry / 100 * 0.6;
  return (2 / Math.PI) * Math.asin(Math.sin(Math.PI / 2 * biased)) / Math.min(amount, 3);
}
export function createWavefolder(context: BaseAudioContext, initial: WavefolderSettings) {
  const input = context.createGain();
  const output = context.createGain();
  const shaper = context.createWaveShaper();
  shaper.oversample = "4x";
  const tone = context.createBiquadFilter();
  tone.type = "lowpass";
  input.connect(shaper).connect(tone).connect(output);
  let settings = initial;
  function update(next: WavefolderSettings) {
    const recurve = next.drive !== settings.drive || next.symmetry !== settings.symmetry;
    settings = next;
    if (recurve || !shaper.curve) {
      const curve = new Float32Array(1025);
      for (let i = 0; i < curve.length; i++) {
        curve[i] = foldSample(i / 512 - 1, settings.drive, settings.symmetry);
      }
      shaper.curve = curve;
    }
    tone.frequency.setTargetAtTime(Math.min(settings.tone, context.sampleRate / 2), context.currentTime, 0.01);
  }
  update(initial);
  return {
    input, output, update,
    dispose: () => { input.disconnect(); shaper.disconnect(); tone.disconnect(); output.disconnect(); },
  };
}

// --- Buffer repeater ------------------------------------------------
export const repeaterDivisions = [
  { beats: 0.25, label: "1/16" }, { beats: 0.5, label: "1/8" },
  { beats: 1, label: "1/4" }, { beats: 2, label: "1/2" },
] as const;
export type RepeaterSettings = {
  type: "repeater";
  /** Slice length in beats at master tempo. */
  beats: typeof repeaterDivisions[number]["beats"];
  /** Chance per slice to grab and stutter it, percent. */
  chance: number;
  /** How many times a grabbed slice repeats. */
  repeats: number;
  /** Chance a stutter plays backwards, percent. */
  reverse: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultRepeater: RepeaterSettings = {
  type: "repeater", beats: 0.5, chance: 35, repeats: 4, reverse: 15, mix: 100, bypass: false,
};
export function isRepeaterSettings(value: unknown): value is RepeaterSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<RepeaterSettings>;
  return s.type === "repeater" && repeaterDivisions.some((division) => division.beats === s.beats)
    && bounded(s.chance, 0, 100) && bounded(s.repeats, 1, 16) && bounded(s.reverse, 0, 100)
    && bounded(s.mix, 0, 100) && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
const repeaterWorkletUrl = new URL("./repeater.worklet.js?no-inline", import.meta.url);
const repeaterModules = new WeakMap<BaseAudioContext, Promise<void>>();
export function createRepeater(context: BaseAudioContext, initial: RepeaterSettings, bpm: number,
  onParametersChanged?: () => void) {
  const input = context.createGain();
  const output = context.createGain();
  input.connect(output);
  let settings = initial;
  let tempo = bpm;
  let processor: AudioWorkletNode | undefined;
  let disposed = false;
  function update(next: RepeaterSettings, nextBpm = tempo, immediate = false) {
    settings = next; tempo = nextBpm;
    if (!processor) return;
    const sliceFrames = Math.max(256, Math.round(settings.beats * 60 / Math.max(20, tempo) * context.sampleRate));
    const values: Record<string, number> = {
      sliceFrames, chance: settings.chance, repeats: settings.repeats, reverse: settings.reverse,
    };
    for (const [name, value] of Object.entries(values)) {
      const param = processor.parameters.get(name)!;
      if (immediate) param.value = value; else param.setTargetAtTime(value, context.currentTime, 0.01);
    }
  }
  function disconnectProcessor() {
    if (!processor) return;
    input.disconnect(processor); processor.disconnect();
    processor.onprocessorerror = null; processor.port.close(); processor = undefined;
    if (!disposed) input.connect(output);
  }
  async function start() {
    if (!context.audioWorklet) return;
    try {
      let ready = repeaterModules.get(context);
      if (!ready) { ready = context.audioWorklet.addModule(repeaterWorkletUrl.href); repeaterModules.set(context, ready); }
      await ready;
      if (disposed) return;
      processor = createWorkletNode(context, "soundthing-repeater", {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      });
      processor.onprocessorerror = () => { disconnectProcessor(); onParametersChanged?.(); };
      update(settings, tempo, true);
      input.disconnect(output);
      input.connect(processor).connect(output);
      onParametersChanged?.();
    } catch { disconnectProcessor(); }
  }
  const ready = start();
  return {
    ready,
    input, output, update,
    flush: () => processor?.port.postMessage("flush"),
    dispose: () => { disposed = true; disconnectProcessor(); input.disconnect(); output.disconnect(); },
  };
}

// --- Frequency shifter ----------------------------------------------
// Single-sideband shift: every partial moves by the same Hz amount
// (not a ratio), so harmonics go inharmonic — bells, metallic, seasick.
// A Hilbert FIR worklet keeps one sideband and cancels the other.
export type FreqShiftSettings = {
  type: "freqShift";
  /** Shift amount in Hz, signed: + up, - down. */
  shiftHz: number;
  /** Feedback around the shifter, percent: cascading shifts. */
  feedback: number;
  mix: number;
  /** Hold: freeze the input note and keep shifting it (format 97). */
  hold?: boolean;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultFreqShift: FreqShiftSettings = {
  type: "freqShift", shiftHz: 120, feedback: 0, mix: 60, bypass: false,
};
export function isFreqShiftSettings(value: unknown): value is FreqShiftSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<FreqShiftSettings>;
  return s.type === "freqShift" && bounded(s.shiftHz, -2000, 2000)
    && bounded(s.feedback, 0, 85) && bounded(s.mix, 0, 100)
    && (s.hold === undefined || s.hold === true)
    && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
const freqShiftWorkletUrl = new URL("./freqShift.worklet.js?no-inline", import.meta.url);
const freqShiftModules = new WeakMap<BaseAudioContext, Promise<void>>();
export function createFreqShift(context: BaseAudioContext, initial: FreqShiftSettings,
  onParametersChanged?: () => void) {
  const input = context.createGain();
  const output = context.createGain();
  input.connect(output);
  let settings = initial;
  let processor: AudioWorkletNode | undefined;
  let disposed = false;
  function update(next: FreqShiftSettings, immediate = false) {
    settings = next;
    if (!processor) return;
    const values: Record<string, number> = { shiftHz: settings.shiftHz, feedback: settings.feedback,
      hold: settings.hold ? 1 : 0 };
    for (const [name, value] of Object.entries(values)) {
      const param = processor.parameters.get(name)!;
      if (immediate) param.value = value; else param.setTargetAtTime(value, context.currentTime, 0.01);
    }
  }
  function disconnectProcessor() {
    if (!processor) return;
    input.disconnect(processor); processor.disconnect();
    processor.onprocessorerror = null; processor.port.close(); processor = undefined;
    if (!disposed) input.connect(output);
  }
  async function start() {
    if (!context.audioWorklet) return;
    try {
      let ready = freqShiftModules.get(context);
      if (!ready) { ready = context.audioWorklet.addModule(freqShiftWorkletUrl.href); freqShiftModules.set(context, ready); }
      await ready;
      if (disposed) return;
      processor = createWorkletNode(context, "soundthing-freq-shift", {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      });
      processor.onprocessorerror = () => { disconnectProcessor(); onParametersChanged?.(); };
      update(settings, true);
      input.disconnect(output);
      input.connect(processor).connect(output);
      onParametersChanged?.();
    } catch { disconnectProcessor(); }
  }
  const ready = start();
  return {
    ready,
    input, output, update,
    flush: () => processor?.port.postMessage("flush"),
    dispose: () => { disposed = true; disconnectProcessor(); input.disconnect(); output.disconnect(); },
  };
}

// --- Granular delay -------------------------------------------------
export type GranularDelaySettings = {
  type: "granularDelay";
  /** Delay time in milliseconds before grains read the input. */
  time: number;
  /** Grain size in milliseconds. */
  size: number;
  /** Grains per second, percent. */
  density: number;
  /** Grain pitch in semitones. */
  pitch: number;
  /** Scatter of grain position/pitch, percent. */
  spray: number;
  feedback: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultGranularDelay: GranularDelaySettings = {
  type: "granularDelay", time: 375, size: 90, density: 45, pitch: 0, spray: 30, feedback: 35, mix: 55, bypass: false,
};
export function isGranularDelaySettings(value: unknown): value is GranularDelaySettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<GranularDelaySettings>;
  return s.type === "granularDelay" && bounded(s.time, 20, 4000) && bounded(s.size, 10, 1000)
    && bounded(s.density, 1, 100) && bounded(s.pitch, -24, 24) && bounded(s.spray, 0, 100)
    && bounded(s.feedback, 0, 90) && bounded(s.mix, 0, 100)
    && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
const granularDelayWorkletUrl = new URL("./granularDelay.worklet.js?no-inline", import.meta.url);
const granularDelayModules = new WeakMap<BaseAudioContext, Promise<void>>();
export function createGranularDelay(context: BaseAudioContext, initial: GranularDelaySettings,
  onParametersChanged?: () => void) {
  const input = context.createGain();
  const output = context.createGain();
  input.connect(output);
  let settings = initial;
  let processor: AudioWorkletNode | undefined;
  let disposed = false;
  function update(next: GranularDelaySettings, immediate = false) {
    settings = next;
    if (!processor) return;
    const values: Record<string, number> = {
      delayFrames: settings.time / 1000 * context.sampleRate,
      sizeFrames: settings.size / 1000 * context.sampleRate,
      density: settings.density, pitch: settings.pitch,
      spray: settings.spray, feedback: settings.feedback,
    };
    for (const [name, value] of Object.entries(values)) {
      const param = processor.parameters.get(name)!;
      if (immediate) param.value = value; else param.setTargetAtTime(value, context.currentTime, 0.01);
    }
  }
  function disconnectProcessor() {
    if (!processor) return;
    input.disconnect(processor); processor.disconnect();
    processor.onprocessorerror = null; processor.port.close(); processor = undefined;
    if (!disposed) input.connect(output);
  }
  async function start() {
    if (!context.audioWorklet) return;
    try {
      let ready = granularDelayModules.get(context);
      if (!ready) { ready = context.audioWorklet.addModule(granularDelayWorkletUrl.href); granularDelayModules.set(context, ready); }
      await ready;
      if (disposed) return;
      processor = createWorkletNode(context, "soundthing-granular-delay", {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      });
      processor.onprocessorerror = () => { disconnectProcessor(); onParametersChanged?.(); };
      update(settings, true);
      input.disconnect(output);
      input.connect(processor).connect(output);
      onParametersChanged?.();
    } catch { disconnectProcessor(); }
  }
  const ready = start();
  return {
    ready,
    input, output, update,
    flush: () => processor?.port.postMessage("flush"),
    dispose: () => { disposed = true; disconnectProcessor(); input.disconnect(); output.disconnect(); },
  };
}
