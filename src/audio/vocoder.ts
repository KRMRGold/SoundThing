import { validEffectGainDb } from "./effectGain";

// Vocoder: the audio input is the modulator (voice, drums, a loop);
// its per-band envelopes shape a carrier — internal oscillator/noise,
// or any card wired into the carrier (control) input, which replaces
// the internal carrier while connected.
// through a matching filterbank, so the carrier "speaks" with the
// input's spectrum. Formant shifts the synthesis bank against the
// analysis bank (chipmunk <-> monster), Drive pushes the envelopes.
export const vocoderWaves = ["sawtooth", "square", "noise"] as const;
export type VocoderWave = typeof vocoderWaves[number];
export const vocoderBandCounts = [8, 12, 16] as const;

export type VocoderSettings = {
  type: "vocoder";
  /** Carrier pitch as a MIDI note. */
  pitch: number;
  wave: VocoderWave;
  bands: typeof vocoderBandCounts[number];
  /** Synthesis-bank shift in semitones. */
  formant: number;
  /** Modulator drive into the envelope followers, percent. */
  drive: number;
  /** Envelope release in milliseconds. */
  release: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultVocoder: VocoderSettings = {
  type: "vocoder", pitch: 45, wave: "sawtooth", bands: 12, formant: 0,
  drive: 120, release: 60, mix: 100, bypass: false,
};
const bounded = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
export function isVocoderSettings(value: unknown): value is VocoderSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<VocoderSettings>;
  return s.type === "vocoder" && bounded(s.pitch, 24, 84)
    && vocoderWaves.includes(s.wave as VocoderWave)
    && vocoderBandCounts.includes(s.bands as typeof vocoderBandCounts[number])
    && bounded(s.formant, -12, 12) && bounded(s.drive, 10, 300)
    && bounded(s.release, 5, 400) && bounded(s.mix, 0, 100)
    && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
export function vocoderBandFrequencies(bands: number): number[] {
  const low = 120, high = 7_500;
  return Array.from({ length: bands }, (_, index) =>
    low * (high / low) ** (bands === 1 ? 0 : index / (bands - 1)));
}
const pitchNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export function noteNamesForPitch(note: number) {
  const rounded = Math.round(note);
  return `${pitchNames[((rounded % 12) + 12) % 12]}${Math.floor(rounded / 12) - 1}`;
}
export const midiFrequency = (note: number) => 440 * 2 ** ((note - 69) / 12);

export function createVocoder(context: BaseAudioContext, initial: VocoderSettings) {
  const input = context.createGain();
  const output = context.createGain();
  const carrierGain = context.createGain();
  carrierGain.gain.value = 0.9;
  const internalGain = context.createGain();
  const carrierInput = context.createGain();
  const externalGain = context.createGain();
  externalGain.gain.value = 0;
  internalGain.connect(carrierGain);
  carrierInput.connect(externalGain).connect(carrierGain);
  let externalCarrier = false;
  let settings = initial;
  let carrier: OscillatorNode | AudioBufferSourceNode | undefined;
  let bandNodes: AudioNode[] = [];
  let disposed = false;

  function stopCarrier() {
    if (!carrier) return;
    try { carrier.stop(); } catch { /* not started */ }
    carrier.disconnect();
    carrier = undefined;
  }
  function startCarrier() {
    stopCarrier();
    if (settings.wave === "noise") {
      const length = context.sampleRate * 2;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      carrier = source;
    } else {
      const osc = context.createOscillator();
      osc.type = settings.wave;
      osc.frequency.value = midiFrequency(settings.pitch);
      carrier = osc;
    }
    carrier.connect(internalGain);
    carrier.start();
  }
  function buildBands() {
    for (const node of bandNodes) node.disconnect();
    bandNodes = [];
    const frequencies = vocoderBandFrequencies(settings.bands);
    const formantRatio = 2 ** (settings.formant / 12);
    // Envelope follower: rectify, then lowpass. Cutoff follows the
    // Release knob; Drive scales how hard envelopes open the bands.
    const releaseHz = Math.max(2, Math.min(120, 1000 / Math.max(5, settings.release)));
    const compensation = 3.2 / Math.sqrt(settings.bands);
    for (const frequency of frequencies) {
      const analysis = context.createBiquadFilter();
      analysis.type = "bandpass";
      analysis.frequency.value = frequency;
      analysis.Q.value = 2.2;
      const rectifier = context.createWaveShaper();
      rectifier.curve = new Float32Array([-1, 0, 1].map((x) => Math.abs(x)));
      const follower = context.createBiquadFilter();
      follower.type = "lowpass";
      follower.frequency.value = releaseHz;
      const envelopeGain = context.createGain();
      envelopeGain.gain.value = settings.drive / 100 * compensation * 2.4;
      const synthesis = context.createBiquadFilter();
      synthesis.type = "bandpass";
      synthesis.frequency.value = Math.min(context.sampleRate / 2 - 100, frequency * formantRatio);
      synthesis.Q.value = 2.2;
      const bandGain = context.createGain();
      bandGain.gain.value = 0;
      input.connect(analysis).connect(rectifier).connect(follower)
        .connect(envelopeGain).connect(bandGain.gain);
      carrierGain.connect(synthesis).connect(bandGain).connect(output);
      bandNodes.push(analysis, rectifier, follower, envelopeGain, synthesis, bandGain);
    }
  }
  function update(next: VocoderSettings) {
    const rebuild = next.bands !== settings.bands || next.formant !== settings.formant
      || next.drive !== settings.drive || next.release !== settings.release;
    const restart = next.wave !== settings.wave;
    settings = next;
    if (disposed) return;
    if (restart || !carrier) startCarrier();
    else if (carrier instanceof OscillatorNode) {
      carrier.frequency.setTargetAtTime(midiFrequency(next.pitch), context.currentTime, 0.01);
    }
    if (rebuild || !bandNodes.length) buildBands();
  }
  startCarrier();
  buildBands();
  return {
    input, output, update, carrierInput,
    // A wired carrier replaces the internal one (crossfaded, no click);
    // unwiring brings the internal saw/square/noise back.
    setExternalCarrier: (active: boolean) => {
      if (active === externalCarrier) return;
      externalCarrier = active;
      const time = context.currentTime;
      internalGain.gain.setTargetAtTime(active ? 0 : 1, time, 0.01);
      externalGain.gain.setTargetAtTime(active ? 1 : 0, time, 0.01);
    },
    // Panic: envelopes ring briefly; muting the carrier kills the tail
    // instantly and it returns once the wet mute has passed.
    flush: () => {
      const time = context.currentTime;
      carrierGain.gain.cancelScheduledValues(time);
      carrierGain.gain.setTargetAtTime(0, time, 0.004);
      carrierGain.gain.setTargetAtTime(0.9, time + 0.35, 0.02);
    },
    dispose: () => {
      disposed = true;
      stopCarrier();
      for (const node of bandNodes) node.disconnect();
      carrierGain.disconnect(); internalGain.disconnect(); carrierInput.disconnect();
      externalGain.disconnect(); input.disconnect(); output.disconnect();
    },
  };
}
