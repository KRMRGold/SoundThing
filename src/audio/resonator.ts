import { validEffectGainDb } from "./effectGain";

export const resonatorModes = ["note", "chord", "harmonic", "midi"] as const;
export type ResonatorMode = typeof resonatorModes[number];
export const resonatorModeLabels: Record<ResonatorMode, string> = {
  note: "Single note", chord: "Fixed chord", harmonic: "Harmonic series", midi: "MIDI chord",
};
export const minResonatorNote = 36;
export const maxResonatorNote = 84;
export const maxResonatorNotes = 8;

export type ResonatorSettings = {
  type: "resonator";
  mode: ResonatorMode;
  rootNote: number;
  transpose?: number; // semitones added to ringing notes
  chordNotes: number[];
  decay: number; // seconds of ring
  damping: number; // percent
  brightness: number; // percent
  mix: number; // percent wet
  outputGainDb?: number;
  bypass: boolean;
};

export const defaultResonator: ResonatorSettings = {
  type: "resonator", mode: "chord", rootNote: 57, chordNotes: [57, 60, 64],
  decay: 2.5, damping: 35, brightness: 65, mix: 55, bypass: false,
};

const validNote = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= minResonatorNote && value <= maxResonatorNote;

export function isResonatorSettings(value: unknown): value is ResonatorSettings {
  if (!value || typeof value !== "object") return false;
  const { type, mode, rootNote, transpose, chordNotes, decay, damping, brightness, mix, outputGainDb, bypass } =
    value as Partial<ResonatorSettings>;
  return type === "resonator" && resonatorModes.includes(mode as ResonatorMode) && validNote(rootNote)
    && (transpose === undefined || (Number.isInteger(transpose) && transpose >= -36 && transpose <= 36))
    && Array.isArray(chordNotes) && chordNotes.length >= 1 && chordNotes.length <= maxResonatorNotes
    && chordNotes.every(validNote) && new Set(chordNotes).size === chordNotes.length
    && typeof decay === "number" && decay >= 0.1 && decay <= 8
    && typeof damping === "number" && damping >= 0 && damping <= 100
    && typeof brightness === "number" && brightness >= 0 && brightness <= 100
    && typeof mix === "number" && mix >= 0 && mix <= 100
    && validEffectGainDb(outputGainDb) && typeof bypass === "boolean";
}

export const noteFrequency = (note: number) => 440 * 2 ** ((note - 69) / 12);
export const noteName = (note: number) =>
  `${["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][note % 12]}${Math.floor(note / 12) - 1}`;

// Frequencies the bank rings at. MIDI mode uses the live held chord and
// falls back to the root so the card still sounds before keys are held.
export function resonatorFrequencies(settings: ResonatorSettings, heldNotes: readonly number[] = []): number[] {
  if (settings.mode === "harmonic") {
    const root = noteFrequency(settings.rootNote + (settings.transpose ?? 0));
    return [1, 2, 3, 4, 5, 6].map((harmonic) => root * harmonic);
  }
  const notes = settings.mode === "note" ? [settings.rootNote]
    : settings.mode === "chord" ? settings.chordNotes
    : heldNotes.length ? heldNotes.slice(0, maxResonatorNotes) : [settings.rootNote];
  return notes.map((note) => noteFrequency(note + (settings.transpose ?? 0)));
}

type ApplyParameter = (param: AudioParam, value: number, glide: number) => void;

// Parallel tuned bandpasses: transients in the input excite each voice,
// which rings at its note. Decay sets Q (ring time), damping pulls Q and
// the wet lowpass down, brightness opens that lowpass back up. Voice gain
// compensates bandpass peak gain so chords stay bounded.
export function createResonator(context: BaseAudioContext) {
  const input = context.createGain();
  const output = context.createGain();
  const tone = context.createBiquadFilter();
  tone.type = "lowpass";
  tone.Q.value = 0.5;
  tone.connect(output);
  const voices = Array.from({ length: maxResonatorNotes }, () => {
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    const gain = context.createGain();
    gain.gain.value = 0;
    input.connect(filter).connect(gain).connect(tone);
    return { filter, gain };
  });
  let heldNotes: number[] = [];
  let lastSettings: ResonatorSettings = defaultResonator;

  function retune(apply: ApplyParameter) {
    const frequencies = resonatorFrequencies(lastSettings, heldNotes);
    const dampingFactor = 1 - lastSettings.damping / 100 * 0.85;
    frequencies.forEach((frequency, index) => {
      const voice = voices[index];
      const capped = Math.min(frequency, context.sampleRate / 2 - 100);
      // Musical Q from decay: literal ring-time Q (pi*f*decay) is so
      // narrow that transient noise barely excites it. This mapping
      // rings audibly for roughly the decay time at low notes and
      // shorter at high notes, like a physical resonator.
      const q = Math.min(160, Math.max(4, 18 * lastSettings.decay * dampingFactor));
      apply(voice.filter.frequency, capped, 0.03);
      apply(voice.filter.Q, q, 0.03);
      // Higher harmonics / larger chords sit back a little.
      apply(voice.gain.gain, Math.min(28, 3 * Math.sqrt(q)) / Math.sqrt(frequencies.length) / (1 + index * 0.35), 0.03);
    });
    voices.slice(frequencies.length).forEach((voice) => apply(voice.gain.gain, 0, 0.03));
    const cutoff = 400 * (16_000 / 400) ** (lastSettings.brightness / 100) * (1 - lastSettings.damping / 100 * 0.5);
    apply(tone.frequency, Math.min(cutoff, context.sampleRate / 2), 0.03);
  }

  return {
    input, output,
    update(settings: ResonatorSettings, apply: ApplyParameter) {
      lastSettings = settings;
      retune(apply);
    },
    setHeldNotes(notes: readonly number[]) {
      heldNotes = [...new Set(notes)].filter(validNote).slice(0, maxResonatorNotes);
      const time = context.currentTime;
      retune((param, value, glide) => param.setTargetAtTime(value, time, glide));
    },
    get heldNotes() { return heldNotes; },
    // Panic: drop Q and voice gains so the ring dies now instead of
    // re-emerging when the wet mute lifts; retune restores settings.
    flush() {
      const time = context.currentTime;
      for (const voice of voices) {
        voice.filter.Q.cancelScheduledValues(time);
        voice.filter.Q.setTargetAtTime(0.5, time, 0.005);
        voice.gain.gain.cancelScheduledValues(time);
        voice.gain.gain.setTargetAtTime(0, time, 0.005);
      }
      window.setTimeout(() => retune((param, value, glide) =>
        param.setTargetAtTime(value, context.currentTime, glide)), 350);
    },
    dispose() {
      input.disconnect();
      for (const voice of voices) { voice.filter.disconnect(); voice.gain.disconnect(); }
      tone.disconnect();
      output.disconnect();
    },
  };
}
