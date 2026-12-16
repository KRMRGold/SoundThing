import { fadeGain, fitSampleFades, validSampleFades, type SampleFades } from "./playback";
import type { AudioRegion } from "./sampleEditing";
import { validEffectGainDb } from "./effectGain";

// Original, synthesized responses. Each preset has its own reflection pattern and tail.
export const reverbPresets = {
  "Small Room": { group: "Spaces", seconds: 0.65, color: 0.56, rise: 0, decay: 6.4, taps: [7, 13, 22, 31, 44] },
  "Dark Chamber": { group: "Spaces", seconds: 1.4, color: 0.16, rise: 0, decay: 6, taps: [12, 26, 38, 57, 72] },
  "Bright Plate": { group: "Spaces", seconds: 2.4, color: 0.83, rise: 0, decay: 5.9, taps: [5, 8, 12, 17, 24] },
  "Concert Hall": { group: "Spaces", seconds: 3.8, color: 0.34, rise: 0.08, decay: 6.2, taps: [16, 31, 51, 76, 105] },
  "Reverse Bloom": { group: "Textures", seconds: 2.1, color: 0.42, rise: 1, decay: 0, taps: [] },
  "Metallic Smear": { group: "Textures", seconds: 2.8, color: 0.72, rise: 0.05, decay: 4.6, taps: [11, 29, 48, 87, 133, 190] },
} as const;

type ReverbPreset = keyof typeof reverbPresets;
type CustomImpulse = Pick<AudioRegion, "sourceId" | "name" | "start" | "end"> & SampleFades;
export type ReverbImpulse = ReverbPreset | CustomImpulse;
export type ReverbSettings = {
  type: "reverb";
  impulse: ReverbImpulse;
  decay: number;
  preDelayMs: number;
  mix: number;
  dry?: number;
  outputGainDb?: number;
  bypass: boolean;
};

export const maxImpulseSeconds = 8;
export const minReverbDecay = 5;
export const maxReverbPreDelay = 250;
export const defaultReverb: ReverbSettings = { type: "reverb", impulse: "Small Room", decay: 100, preDelayMs: 0, mix: 30, bypass: false };

export function isReverbPreset(value: unknown): value is ReverbPreset {
  return typeof value === "string" && Object.hasOwn(reverbPresets, value);
}

export function isReverbSettings(value: unknown): value is ReverbSettings {
  if (!value || typeof value !== "object") return false;
  const { type, impulse, decay, preDelayMs, mix, dry, outputGainDb, bypass } = value as Partial<ReverbSettings>;
  return type === "reverb" && isReverbImpulse(impulse)
    && typeof decay === "number" && decay >= minReverbDecay && decay <= 100
    && typeof preDelayMs === "number" && preDelayMs >= 0 && preDelayMs <= maxReverbPreDelay
    && typeof mix === "number" && mix >= 0 && mix <= 100 && typeof bypass === "boolean"
    && validEffectGainDb(outputGainDb)
    && (dry === undefined || (typeof dry === "number" && dry >= 0 && dry <= 100));
}

function isReverbImpulse(value: unknown): value is ReverbImpulse {
  if (isReverbPreset(value)) return true;
  if (!value || typeof value !== "object") return false;
  const { sourceId, name, start, end, fadeIn, fadeOut, fadeInCurve, fadeOutCurve } = value as Partial<CustomImpulse>;
  return typeof sourceId === "string" && sourceId.length > 0 && typeof name === "string"
    && typeof start === "number" && Number.isFinite(start) && start >= 0
    && typeof end === "number" && Number.isFinite(end) && end > start
    && validSampleFades({ fadeIn, fadeOut, fadeInCurve, fadeOutCurve });
}

export function impulseLength(impulse: ReverbImpulse, decay: number) {
  const seconds = typeof impulse === "string" ? reverbPresets[impulse].seconds : impulse.end - impulse.start;
  return Math.min(seconds, maxImpulseSeconds) * decay / 100;
}

function synthesizeImpulse(buffer: AudioBuffer, name: ReverbPreset) {
  const { color, rise, decay, seconds, taps } = reverbPresets[name];
  const rate = buffer.sampleRate;
  const diffuseStart = Math.round(rate * 0.004);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    let seed = 0x6e624eb7 ^ (Math.round(seconds * 100) + channel * 1297);
    let colored = 0;
    for (let frame = diffuseStart; frame < samples.length; frame++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      colored += (((seed >>> 0) / 0x80000000 - 1) - colored) * color;
      const time = frame / (rate * seconds);
      const attack = rise ? Math.min(1, time / rise) ** (rise === 1 ? 2.4 : 0.7) : 1;
      samples[frame] = colored * attack * Math.exp(-decay * time);
    }
    taps.forEach((ms, index) => {
      const frame = Math.round((ms + channel * (index % 2 ? 1.8 : -1.3)) * rate / 1000);
      if (frame < samples.length) samples[frame] += (index % 2 ? -1 : 1) * 1.5 / (index + 1);
    });
  }
}

function copyImpulse(buffer: AudioBuffer, source: AudioBuffer, impulse: CustomImpulse) {
  const rate = buffer.sampleRate;
  const step = source.sampleRate / rate;
  const sourceStart = Math.floor(impulse.start * source.sampleRate);
  const sourceEnd = Math.min(source.length - 1, Math.ceil(impulse.end * source.sampleRate) - 1);
  const { fadeIn, fadeOut } = fitSampleFades(impulse, impulse.end - impulse.start);
  const inFrames = Math.floor(fadeIn * rate);
  const outFrames = Math.floor(fadeOut * rate);
  const finalFrame = Math.ceil((impulse.end - impulse.start) * rate) - 1;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const output = buffer.getChannelData(channel);
    const inputs: Float32Array[] = [];
    for (let index = channel; index < source.numberOfChannels; index += buffer.numberOfChannels) {
      inputs.push(source.getChannelData(index));
    }
    for (let frame = 0; frame < output.length; frame++) {
      const offset = Math.min(sourceEnd, sourceStart + frame * step);
      const first = Math.floor(offset);
      const next = Math.min(first + 1, sourceEnd);
      let value = 0;
      for (const input of inputs) value += input[first] + (input[next] - input[first]) * (offset - first);
      const attack = frame < inFrames && inFrames >= 2 ? fadeGain(frame / (inFrames - 1), impulse.fadeInCurve) : 1;
      const remaining = finalFrame - frame;
      const release = remaining < outFrames && outFrames >= 2 ? fadeGain(remaining / (outFrames - 1), impulse.fadeOutCurve) : 1;
      output[frame] = value * attack * release / inputs.length;
    }
  }
}

function cosineFade(progress: number) {
  return (1 - Math.cos(Math.PI * progress)) / 2;
}

export function createReverbBuffer(context: BaseAudioContext, settings: ReverbSettings, source?: AudioBuffer) {
  const { impulse, decay } = settings;
  const preset = typeof impulse === "string";
  if (!preset && (!source || impulse.start >= source.duration)) return null;
  const seconds = preset ? impulseLength(impulse, decay)
    : impulseLength({ ...impulse, end: Math.min(impulse.end, source!.duration) }, decay);
  const length = Math.max(1, Math.ceil(seconds * context.sampleRate));
  const buffer = context.createBuffer(preset ? 2 : Math.min(source!.numberOfChannels, 2), length, context.sampleRate);
  if (preset) synthesizeImpulse(buffer, impulse);
  else copyImpulse(buffer, source!, impulse);
  const taper = Math.min(Math.round(context.sampleRate * 0.02), Math.floor(length / 4));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let frame = 0; frame < taper; frame++) samples[length - 1 - frame] *= cosineFade(frame / taper);
  }
  return buffer;
}
