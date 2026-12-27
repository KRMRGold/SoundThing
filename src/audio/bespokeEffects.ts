import { validEffectGainDb } from "./effectGain";
import { createWorkletNode } from "./workletNode";

// Three Bespoke-inspired effects: MultitapDelay (independently placed
// delay heads), Bitcrush (sample-rate + bit-depth reduction), and
// Noisify (multiply the signal by shaped noise).

const bounded = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

export type MultitapSettings = {
  type: "multitap";
  /** Number of delay heads, 2-8. */
  taps: number;
  /** Spacing between heads in beats at master tempo. */
  spacing: number;
  /** Each head's level as a percent of the previous head. */
  decay: number;
  /** Feedback from the last head back into the line, percent. */
  feedback: number;
  /** Alternate heads pan left/right by this percent. */
  spread: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultMultitap: MultitapSettings = {
  type: "multitap", taps: 4, spacing: 0.5, decay: 65, feedback: 25,
  spread: 60, mix: 45, bypass: false,
};
export function isMultitapSettings(value: unknown): value is MultitapSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<MultitapSettings>;
  return s.type === "multitap" && bounded(s.taps, 2, 8) && bounded(s.spacing, 0.125, 2)
    && bounded(s.decay, 5, 100) && bounded(s.feedback, 0, 85) && bounded(s.spread, 0, 100)
    && bounded(s.mix, 0, 100) && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
/** Seconds of the last head (before feedback repeats). */
export function multitapLengthSeconds(settings: MultitapSettings, bpm: number) {
  return settings.taps * settings.spacing * 60 / Math.max(20, bpm);
}
export function createMultitap(context: BaseAudioContext, initial: MultitapSettings, bpm: number) {
  const input = context.createGain();
  const output = context.createGain();
  const feedbackGain = context.createGain();
  feedbackGain.connect(input);
  const heads: {delay: DelayNode; gain: GainNode; pan: StereoPannerNode}[] = Array.from({ length: 8 }, () => {
    const delay = context.createDelay(16);
    const gain = context.createGain();
    const pan = context.createStereoPanner();
    input.connect(delay); delay.connect(gain); gain.connect(pan); pan.connect(output);
    return { delay, gain, pan };
  });
  let settings = initial;
  let tempo = bpm;
  function update(next: MultitapSettings, nextBpm = tempo) {
    settings = next; tempo = nextBpm;
    const beat = 60 / Math.max(20, tempo);
    const time = context.currentTime;
    heads.forEach((head, index) => {
      const active = index < Math.round(settings.taps);
      head.delay.delayTime.setTargetAtTime(Math.min(16, settings.spacing * beat * (index + 1)), time, 0.012);
      head.gain.gain.setTargetAtTime(active ? (settings.decay / 100) ** index : 0, time, 0.01);
      head.pan.pan.setTargetAtTime((index % 2 ? 1 : -1) * settings.spread / 100 * (index === 0 ? 0.4 : 1), time, 0.01);
    });
    // Feedback reads the last active head so repeats keep the pattern.
    feedbackGain.gain.setTargetAtTime(settings.feedback / 100, time, 0.01);
    heads.forEach((head, index) => {
      try { head.gain.disconnect(feedbackGain); } catch { /* not connected */ }
      if (index === Math.round(settings.taps) - 1) head.gain.connect(feedbackGain);
    });
  }
  update(initial, bpm);
  return {
    input, output, update,
    // Mute: stored head audio would otherwise emerge seconds later,
    // after the wet mute ends. Collapse every delay line muted, then
    // restore spacing/feedback once the stored samples have flushed.
    flush: () => {
      // Replace the delay nodes outright: collapsing delayTime and
      // restoring it sweeps the read pointer back through stored
      // audio, replaying it after Mute. Fresh lines are silent.
      for(const head of heads){
        try{input.disconnect(head.delay);}catch{/* gone */}
        head.delay.disconnect();
        head.delay=context.createDelay(16);
        input.connect(head.delay); head.delay.connect(head.gain);
      }
      update(settings,tempo);
    },
    dispose: () => {
      heads.forEach((head) => { head.delay.disconnect(); head.gain.disconnect(); head.pan.disconnect(); });
      feedbackGain.disconnect(); input.disconnect(); output.disconnect();
    },
  };
}

export type BitcrushSettings = {
  type: "bitcrush";
  /** Effective sample rate in Hz. */
  rate: number;
  /** Bit depth, 1-16. */
  bits: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultBitcrush: BitcrushSettings = {
  type: "bitcrush", rate: 8_000, bits: 8, mix: 100, bypass: false,
};
export function isBitcrushSettings(value: unknown): value is BitcrushSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<BitcrushSettings>;
  return s.type === "bitcrush" && bounded(s.rate, 500, 48_000) && bounded(s.bits, 1, 16)
    && bounded(s.mix, 0, 100) && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
/** Quantize one sample to a bit depth; shared math with the worklet. */
export function crushSample(value: number, bits: number) {
  const steps = 2 ** Math.max(1, Math.min(16, Math.round(bits))) - 1;
  const clamped = Math.max(-1, Math.min(1, value));
  return Math.round((clamped * 0.5 + 0.5) * steps) / steps * 2 - 1;
}
const crushWorkletUrl = new URL("./bitcrush.worklet.js?no-inline", import.meta.url);
const crushModules = new WeakMap<BaseAudioContext, Promise<void>>();
export function createBitcrush(context: BaseAudioContext, initial: BitcrushSettings,
  onParametersChanged?: () => void) {
  const input = context.createGain();
  const output = context.createGain();
  input.connect(output);
  let settings = initial;
  let processor: AudioWorkletNode | undefined;
  let disposed = false;
  function update(next: BitcrushSettings, immediate = false) {
    settings = next;
    if (!processor) return;
    for (const [name, value] of Object.entries({ rate: next.rate, bits: next.bits })) {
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
      let ready = crushModules.get(context);
      if (!ready) { ready = context.audioWorklet.addModule(crushWorkletUrl.href); crushModules.set(context, ready); }
      await ready;
      if (disposed) return;
      processor = createWorkletNode(context, "soundthing-bitcrush", {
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
    dispose: () => { disposed = true; disconnectProcessor(); input.disconnect(); output.disconnect(); },
  };
}

export type NoisifySettings = {
  type: "noisify";
  /** How fully the noise multiplies the signal, percent. */
  amount: number;
  /** Noise color: lowpass cutoff in Hz (dark to bright). */
  color: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultNoisify: NoisifySettings = {
  type: "noisify", amount: 70, color: 6_000, mix: 100, bypass: false,
};
export function isNoisifySettings(value: unknown): value is NoisifySettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<NoisifySettings>;
  return s.type === "noisify" && bounded(s.amount, 0, 100) && bounded(s.color, 200, 16_000)
    && bounded(s.mix, 0, 100) && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
export function createNoisify(context: BaseAudioContext, initial: NoisifySettings) {
  const input = context.createGain();
  const output = context.createGain();
  const multiply = context.createGain();
  input.connect(multiply); multiply.connect(output);
  // Looping stereo noise, lowpassed for color, drives the multiply gain:
  // gain = (1 - amount) + amount * noise. At 100% the signal is fully
  // ring-modulated by noise; lower amounts grit the edges.
  const length = context.sampleRate * 2;
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  const noise = context.createBufferSource();
  noise.buffer = buffer; noise.loop = true;
  const colorFilter = context.createBiquadFilter();
  colorFilter.type = "lowpass";
  const depth = context.createGain();
  noise.connect(colorFilter); colorFilter.connect(depth); depth.connect(multiply.gain);
  noise.start();
  let settings = initial;
  function update(next: NoisifySettings) {
    settings = next;
    const time = context.currentTime;
    const amount = settings.amount / 100;
    multiply.gain.setTargetAtTime(1 - amount, time, 0.01);
    depth.gain.setTargetAtTime(amount, time, 0.01);
    colorFilter.frequency.setTargetAtTime(settings.color, time, 0.01);
  }
  update(initial);
  return {
    input, output, update,
    dispose: () => {
      try { noise.stop(); } catch { /* already stopped */ }
      noise.disconnect(); colorFilter.disconnect(); depth.disconnect();
      multiply.disconnect(); input.disconnect(); output.disconnect();
    },
  };
}
