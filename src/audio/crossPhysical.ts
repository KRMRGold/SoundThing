import { validEffectGainDb } from "./effectGain";
import { midiFrequency } from "./vocoder";

// Cross-synthesis: the main input keeps its own pitch and harmonics
// (its tone), while a second card wired into the shape (control)
// input lends its spectral envelope — one sound wearing the other's
// shape. Unlike the Vocoder (carrier speaks with the modulator's
// spectrum), here the shaped sound IS the input, re-balanced band by
// band. Amount 0 passes the input through the filterbank untouched;
// Amount 100 gates every band fully by the shape sound, so a silent
// shape means silence.
//
// Physical modeling: the input excites a modeled body — a plucked
// string (Karplus-Strong feedback comb), a struck plate (inharmonic
// comb bank), or a blown tube (comb with a brighter, breathier loop).
// Transients in the input pluck/strike/blow it; it rings at Pitch
// for Decay seconds, Brightness damping the loop each pass.

const bounded = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

// --- Cross-synthesis -------------------------------------------------
export const crossBandCounts = [8, 12, 16] as const;
export type CrossSynthSettings = {
  type: "crossSynth";
  bands: typeof crossBandCounts[number];
  /** How fully the shape sound's envelope gates each band, percent. */
  amount: number;
  /** Shape envelope release in milliseconds. */
  release: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultCrossSynth: CrossSynthSettings = {
  type: "crossSynth", bands: 12, amount: 85, release: 80, mix: 100, bypass: false,
};
export function isCrossSynthSettings(value: unknown): value is CrossSynthSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<CrossSynthSettings>;
  return s.type === "crossSynth"
    && crossBandCounts.includes(s.bands as typeof crossBandCounts[number])
    && bounded(s.amount, 0, 100) && bounded(s.release, 5, 600)
    && bounded(s.mix, 0, 100) && validEffectGainDb(s.outputGainDb)
    && typeof s.bypass === "boolean";
}
export function crossBandFrequencies(bands: number): number[] {
  const low = 90, high = 9_000;
  return Array.from({ length: bands }, (_, index) =>
    low * (high / low) ** (bands === 1 ? 0 : index / (bands - 1)));
}
/** Base (unshaped) band gain at a given Amount: the floor the shape
 * envelope adds on top of. Amount 100 leaves no floor. */
export function crossBandFloor(amount: number, bands: number) {
  return (1 - amount / 100) * 2.6 / Math.sqrt(bands);
}
export function createCrossSynth(context: BaseAudioContext, initial: CrossSynthSettings) {
  const input = context.createGain();
  const shapeInput = context.createGain();
  const output = context.createGain();
  let settings = initial;
  let bandNodes: AudioNode[] = [];
  let bandGains: { bandGain: GainNode; envelopeGain: GainNode; follower: BiquadFilterNode }[] = [];
  function buildBands() {
    for (const node of bandNodes) node.disconnect();
    bandNodes = [];
    bandGains = [];
    const frequencies = crossBandFrequencies(settings.bands);
    const releaseHz = Math.max(2, Math.min(120, 1000 / Math.max(5, settings.release)));
    const compensation = 2.6 / Math.sqrt(settings.bands);
    for (const frequency of frequencies) {
      // Shape analysis: bandpass -> rectify -> lowpass envelope.
      const analysis = context.createBiquadFilter();
      analysis.type = "bandpass";
      analysis.frequency.value = frequency;
      analysis.Q.value = 1.4; // wider bands ring less after notes/shape stop
      const rectifier = context.createWaveShaper();
      rectifier.curve = new Float32Array([-1, 0, 1].map((x) => Math.abs(x)));
      const follower = context.createBiquadFilter();
      follower.type = "lowpass";
      follower.frequency.value = releaseHz;
      const envelopeGain = context.createGain();
      envelopeGain.gain.value = settings.amount / 100 * compensation * 1.9;
      // Tone path: the input's own band, gated by that envelope.
      const synthesis = context.createBiquadFilter();
      synthesis.type = "bandpass";
      synthesis.frequency.value = frequency;
      synthesis.Q.value = 1.4;
      const bandGain = context.createGain();
      bandGain.gain.value = crossBandFloor(settings.amount, settings.bands);
      shapeInput.connect(analysis).connect(rectifier).connect(follower)
        .connect(envelopeGain).connect(bandGain.gain);
      input.connect(synthesis).connect(bandGain).connect(output);
      bandNodes.push(analysis, rectifier, follower, envelopeGain, synthesis, bandGain);
      bandGains.push({ bandGain, envelopeGain, follower });
    }
  }
  function update(next: CrossSynthSettings) {
    const rebuild = next.bands !== settings.bands;
    settings = next;
    if (rebuild || !bandNodes.length) { buildBands(); return; }
    // Amount/Release move in place so modulation does not rebuild
    // the whole filterbank every poll.
    const time = context.currentTime;
    const compensation = 2.6 / Math.sqrt(settings.bands);
    const releaseHz = Math.max(2, Math.min(120, 1000 / Math.max(5, settings.release)));
    for (const { bandGain, envelopeGain, follower } of bandGains) {
      bandGain.gain.setTargetAtTime(crossBandFloor(settings.amount, settings.bands), time, 0.01);
      envelopeGain.gain.setTargetAtTime(settings.amount / 100 * compensation * 1.9, time, 0.01);
      follower.frequency.setTargetAtTime(releaseHz, time, 0.01);
    }
  }
  buildBands();
  // Playable: a note sounds an internal saw carrier at that pitch
  // through the filterbank, so the shape sound (a sampler loop, say)
  // lends its spectrum to notes you play. Wired tone input still
  // passes alongside.
  const carrierVoices = new Map<number, { osc: OscillatorNode; gain: GainNode }>();
  function playNote(note: number, velocity: number, on: boolean) {
    const existing = carrierVoices.get(note);
    if (!on) {
      if (!existing) return;
      carrierVoices.delete(note);
      const time = context.currentTime;
      existing.gain.gain.cancelScheduledValues(time);
      existing.gain.gain.setTargetAtTime(0, time, 0.012);
      existing.osc.stop(time + 0.12);
      return;
    }
    if (existing || settings.bypass) return;
    const osc = context.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = midiFrequency(note);
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.35 * Math.max(0.05, Math.min(1, velocity)), context.currentTime, 0.008);
    osc.connect(gain).connect(input);
    osc.start();
    carrierVoices.set(note, { osc, gain });
  }
  return {
    input, output, update, shapeInput, playNote,
    // Mute: envelopes ring briefly; nothing sustains on its own.
    flush: () => {
      for (const note of [...carrierVoices.keys()]) playNote(note, 0, false);
      buildBands();
    },
    dispose: () => {
      for (const note of [...carrierVoices.keys()]) playNote(note, 0, false);
      for (const node of bandNodes) node.disconnect();
      input.disconnect(); shapeInput.disconnect(); output.disconnect();
    },
  };
}

// --- Physical modeling -----------------------------------------------
export const physicalModels = ["string", "plate", "tube"] as const;
export type PhysicalModel = typeof physicalModels[number];
export type PhysicalSettings = {
  type: "physical";
  model: PhysicalModel;
  /** Body pitch as a MIDI note. */
  pitch: number;
  /** Ring time in seconds. */
  decay: number;
  /** Loop damping brightness, percent: high rings bright, low thuds. */
  brightness: number;
  /** How hard the input excites the body, percent. */
  excite: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultPhysical: PhysicalSettings = {
  type: "physical", model: "string", pitch: 45, decay: 2.5,
  brightness: 65, excite: 100, mix: 85, bypass: false,
};
export function isPhysicalSettings(value: unknown): value is PhysicalSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<PhysicalSettings>;
  return s.type === "physical" && physicalModels.includes(s.model as PhysicalModel)
    && bounded(s.pitch, 24, 84) && bounded(s.decay, 0.1, 12)
    && bounded(s.brightness, 0, 100) && bounded(s.excite, 0, 200)
    && bounded(s.mix, 0, 100) && validEffectGainDb(s.outputGainDb)
    && typeof s.bypass === "boolean";
}
/** Feedback gain per loop pass for a ring of `decay` seconds at
 * `frequency` Hz: -60 dB after decay, capped below unity. */
export function physicalFeedback(frequency: number, decay: number) {
  return Math.min(0.9995, Math.exp(-6.91 / Math.max(1, frequency * decay)));
}
/** Partial ratios per model: string/tube are harmonic (one comb),
 * plate rings at inharmonic ratios like struck metal. */
export function physicalPartials(model: PhysicalModel): number[] {
  return model === "plate" ? [1, 2.76, 5.4, 8.93] : [1];
}
export function createPhysical(context: BaseAudioContext, initial: PhysicalSettings) {
  const input = context.createGain();
  const output = context.createGain();
  const exciter = context.createGain();
  input.connect(exciter);
  let settings = initial;
  let voices: { delay: DelayNode; damp: BiquadFilterNode; feedback: GainNode; gain: GainNode }[] = [];
  let disposed = false;
  function build() {
    for (const voice of voices) {
      voice.delay.disconnect(); voice.damp.disconnect();
      voice.feedback.disconnect(); voice.gain.disconnect();
    }
    voices = [];
    const base = midiFrequency(settings.pitch);
    const partials = physicalPartials(settings.model);
    // Tube loop keeps more top end (breath); string damps fastest.
    const brightBase = settings.model === "tube" ? 900 : settings.model === "plate" ? 500 : 350;
    const cutoff = brightBase * 2 ** (settings.brightness / 100 * 4.5);
    partials.forEach((ratio, index) => {
      const frequency = Math.min(context.sampleRate / 2 - 100, base * ratio);
      const delay = context.createDelay(0.1);
      delay.delayTime.value = 1 / frequency;
      const damp = context.createBiquadFilter();
      damp.type = "lowpass";
      damp.frequency.value = Math.min(context.sampleRate / 2 - 100, cutoff * (1 + index * 0.4));
      // WebAudio lowpass Q is resonance in dB: Q=0.4 peaks ~1.18x
      // near cutoff, so harmonics there get loop gain above unity
      // and ring forever. -3.0103 is Butterworth (flat, no peak).
      damp.Q.value = -3.0103;
      const feedback = context.createGain();
      // Higher plate partials die faster, like real metal.
      feedback.gain.value = physicalFeedback(frequency, settings.decay / (1 + index * 0.9));
      const gain = context.createGain();
      gain.gain.value = (settings.model === "plate" ? 0.75 : 1.2) / Math.sqrt(partials.length);
      // Soft clip in the loop keeps a hot exciter from running away.
      // Unity slope at zero (divide by the drive, not tanh(drive)):
      // normalizing to full scale at ±1 gives small signals ~1.74x
      // gain per pass, loop gain exceeds unity, and the body rings
      // forever at saturation instead of decaying.
      const clip = context.createWaveShaper();
      const curve = new Float32Array(257);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 128 - 1) * 1.6) / 1.6;
      clip.curve = curve;
      exciter.connect(delay);
      delay.connect(damp).connect(clip).connect(feedback).connect(delay);
      delay.connect(gain).connect(output);
      voices.push({ delay, damp, feedback, gain });
    });
    exciter.gain.value = settings.excite / 100 * 0.8;
  }
  function update(next: PhysicalSettings) {
    const rebuild = next.model !== settings.model;
    settings = next;
    if (disposed) return;
    if (rebuild || !voices.length) { build(); return; }
    // Pitch/Decay/Brightness glide in place (modulation-safe): the
    // delay time retunes the body like bending a string.
    const time = context.currentTime;
    const base = midiFrequency(settings.pitch);
    const partials = physicalPartials(settings.model);
    const brightBase = settings.model === "tube" ? 900 : settings.model === "plate" ? 500 : 350;
    const cutoff = brightBase * 2 ** (settings.brightness / 100 * 4.5);
    voices.forEach((voice, index) => {
      const frequency = Math.min(context.sampleRate / 2 - 100, base * (partials[index] ?? 1));
      voice.delay.delayTime.setTargetAtTime(1 / frequency, time, 0.01);
      voice.feedback.gain.setTargetAtTime(
        physicalFeedback(frequency, settings.decay / (1 + index * 0.9)), time, 0.01);
      voice.damp.frequency.setTargetAtTime(
        Math.min(context.sampleRate / 2 - 100, cutoff * (1 + index * 0.4)), time, 0.01);
    });
    exciter.gain.setTargetAtTime(settings.excite / 100 * 0.8, time, 0.01);
  }
  build();
  // Playable: a note retunes the body to that pitch and excites it
  // directly — string/plate get a noise burst (pluck/strike, rings
  // out on release), tube gets breath noise while held. Audio wired
  // into the input still excites it at whatever pitch is set.
  const breathVoices = new Map<number, { source: AudioBufferSourceNode; gain: GainNode }>();
  function noiseSource() {
    const length = Math.max(1, Math.floor(context.sampleRate * 0.5));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    return source;
  }
  function playNote(note: number, velocity: number, on: boolean) {
    const breath = breathVoices.get(note);
    if (!on) {
      if (!breath) return;
      breathVoices.delete(note);
      const time = context.currentTime;
      breath.gain.gain.cancelScheduledValues(time);
      breath.gain.gain.setTargetAtTime(0, time, 0.05);
      breath.source.stop(time + 0.3);
      return;
    }
    if (disposed || settings.bypass) return;
    update({ ...settings, pitch: Math.max(24, Math.min(84, Math.round(note))) });
    const level = Math.max(0.05, Math.min(1, velocity));
    const source = noiseSource();
    const gain = context.createGain();
    source.connect(gain).connect(exciter);
    const time = context.currentTime;
    if (settings.model === "tube") {
      if (breath) { source.disconnect(); gain.disconnect(); return; }
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(0.35 * level, time, 0.03);
      source.start();
      breathVoices.set(note, { source, gain });
    } else {
      // Burst length near one period-ish: short pluck/strike.
      gain.gain.setValueAtTime(1.4 * level, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.06);
      source.start(time);
      source.stop(time + 0.1);
    }
  }
  return {
    input, output, update, playNote,
    // Mute: fresh delay lines so the ring dies immediately.
    flush: () => {
      for (const note of [...breathVoices.keys()]) playNote(note, 0, false);
      if (!disposed) build();
    },
    dispose: () => {
      disposed = true;
      for (const voice of voices) {
        voice.delay.disconnect(); voice.damp.disconnect();
        voice.feedback.disconnect(); voice.gain.disconnect();
      }
      input.disconnect(); exciter.disconnect(); output.disconnect();
    },
  };
}
