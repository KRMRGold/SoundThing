// Clear: one header button that clears a card's settings/pattern
// without deleting the card, its loaded sound, or its wires. Pure
// functions; the caller applies the result as a single undoable edit
// (same shape as randomize). Identity is kept: card type/mode, root
// notes, custom impulse, synth spectrum, live source, row/lane/pad
// setup and lengths. What goes: painted steps/rolls/cells and knob
// settings, back to the defaults a fresh card starts with.
import { defaultBitcrush, defaultMultitap, defaultNoisify } from "./bespokeEffects";
import { defaultBus } from "./bus";
import { defaultCreationState, type CreationState } from "./creationState";
import { defaultComb, defaultDraw, defaultFormant } from "./creativeFilterSettings";
import { defaultCrossSynth, defaultPhysical } from "./crossPhysical";
import type { DrumRackSettings } from "./drumRack";
import { defaultCompressor, defaultDistortion, defaultLimiter } from "./dynamics";
import { defaultEq } from "./eq";
import {
  defaultFreqShift, defaultGranularDelay, defaultRepeater, defaultSpectral, defaultWavefolder,
} from "./experimentalEffects";
import { defaultGranulator } from "./granulator";
import { defaultInstrument, type InstrumentSettings } from "./instrumentSettings";
import { defaultLiveInput } from "./liveInput";
import {
  defaultEnvelope, defaultLfo, defaultPattern, type ModulatorSettings,
} from "./modulation";
import { defaultNoteEcho } from "./noteEcho";
import { defaultNoteFx } from "./noteFx";
import type { PatternSettings } from "./patternCard";
import { defaultResonator } from "./resonator";
import { defaultReverb } from "./reverb";
import {
  defaultDelay, defaultDucker, defaultFilter, type EffectSettings,
} from "./routing";
import {
  clearSequencerRow, type RackSequence, type SequencerSettings,
} from "./sequencer";
import { defaultShuffler } from "./shuffler";
import { defaultSynth } from "./synth";
import { defaultTape } from "./tape";
import { utilityDefault } from "./utilityFx";
import { defaultVocoder } from "./vocoder";

/** Every row's steps/roll/meta/locks cleared; rows, lengths, modes
 * and Euclid setup stay so the card is ready to repaint. Groove goes
 * (it is extracted pattern feel), row mute/solo/chance/every reset. */
export function clearSequencer(settings: SequencerSettings): SequencerSettings {
  let next: SequencerSettings = { ...settings, groove: undefined };
  settings.rows.forEach((_, rowIndex) => { next = clearSequencerRow(next, rowIndex); });
  return { ...next, rows: next.rows.map((row) => ({
    ...row, muted: undefined, solo: undefined, chance: undefined, every: undefined,
  })) };
}

/** Rack groove steps/rolls cleared; pads, sounds, pad lengths and
 * Euclid setup stay. */
export function clearRackSequence(sequence: RackSequence): RackSequence {
  return { ...sequence,
    steps: sequence.steps.map(() => []),
    roll: undefined, groove: undefined };
}

/** Chain cells and lane/global step settings cleared; lanes and
 * their lengths stay, tempo identity (bpm/sync) stays. */
export function clearPattern(settings: PatternSettings): PatternSettings {
  return { columns: settings.columns.map((column) => ({
      cells: [], lengthBeats: column.lengthBeats })),
    ...(settings.bpm !== undefined && { bpm: settings.bpm }),
    ...(settings.sync !== undefined && { sync: settings.sync }),
    ...(settings.djSync && { djSync: settings.djSync }) };
}

export function clearEffect(settings: EffectSettings): EffectSettings {
  switch (settings.type) {
    case "delay": return { ...defaultDelay };
    case "reverb": return { ...defaultReverb,
      // A custom impulse is the user's own recording; keep it.
      ...(typeof settings.impulse !== "string" && { impulse: settings.impulse }) };
    case "ducker": return { ...defaultDucker };
    case "distortion": return { ...defaultDistortion };
    case "compressor": return { ...defaultCompressor };
    case "limiter": return { ...defaultLimiter };
    case "eq": return { ...defaultEq, bands: defaultEq.bands.map((band) => ({ ...band })) as typeof defaultEq.bands };
    case "resonator": return { ...defaultResonator,
      mode: settings.mode, rootNote: settings.rootNote, chordNotes: [...settings.chordNotes] };
    case "tape": return { ...defaultTape };
    case "synth": return { ...defaultSynth, rootNote: settings.rootNote,
      // The spectrum/attack are the captured sound's identity.
      harmonics: [...settings.harmonics],
      ...(settings.attackSamples && { attackSamples: settings.attackSamples,
        attackSampleRate: settings.attackSampleRate, transient: settings.transient }),
      ...(settings.origin && { origin: settings.origin }) };
    case "shuffler": return { ...defaultShuffler };
    case "granulator": return { ...defaultGranulator };
    case "multitap": return { ...defaultMultitap };
    case "bitcrush": return { ...defaultBitcrush };
    case "noisify": return { ...defaultNoisify };
    case "noteEcho": return { ...defaultNoteEcho };
    case "noteFx": return { ...defaultNoteFx, mode: settings.mode,
      ...(settings.note !== undefined && { note: settings.note }) };
    case "vocoder": return { ...defaultVocoder };
    case "spectral": return { ...defaultSpectral };
    case "wavefolder": return { ...defaultWavefolder };
    case "repeater": return { ...defaultRepeater };
    case "freqShift": return { ...defaultFreqShift };
    case "granularDelay": return { ...defaultGranularDelay };
    case "crossSynth": return { ...defaultCrossSynth };
    case "physical": return { ...defaultPhysical, model: settings.model, pitch: settings.pitch };
    case "bus": return { ...defaultBus };
    case "liveInput": return { ...defaultLiveInput,
      source: settings.source, channel: settings.channel };
    case "utilityFx": return { ...utilityDefault(settings.family) };
    default: return { ...defaultFilter, type: settings.type,
      ...(settings.type === "comb" && { comb: { ...defaultComb } }),
      ...(settings.type === "formant" && { formant: { ...defaultFormant } }),
      ...(settings.type === "draw" && { draw: { ...defaultDraw,
        a: [...defaultDraw.a], b: [...defaultDraw.b] } }) };
  }
}

export function clearModulator(settings: ModulatorSettings): ModulatorSettings {
  if (settings.type === "envelope") return { ...defaultEnvelope };
  if (settings.type === "pattern") return { ...defaultPattern, steps: [...defaultPattern.steps] };
  return { ...defaultLfo };
}

/** Structural subset of a card's data that clear reads/writes. */
export type ClearableCard = {
  sourceId: string;
  duration: number;
  instrument?: InstrumentSettings;
  rack?: DrumRackSettings;
  pattern?: PatternSettings;
  sequencer?: SequencerSettings;
  ownSequence?: SequencerSettings;
  effect?: EffectSettings;
  modulator?: ModulatorSettings;
  creation?: CreationState;
};

/** Whether the header Clear button applies to this card. Device,
 * Morph/Macro XY and Crossfader cards have no clearable pattern or
 * knob settings of their own, so they get no button. */
export function canClearCard(card: ClearableCard & {
  device?: unknown; morph?: unknown; macroXy?: unknown; crossfader?: unknown;
}): boolean {
  return !card.device && !card.morph && !card.macroXy && !card.crossfader;
}

const clearedMix = { volumeDb: -6, pan: undefined, width: undefined, samplePitch: undefined };

/** One Clear press for a whole card; returns the fields to merge. */
export function clearedCard(card: ClearableCard): Record<string, unknown> {
  if (card.effect) return { effect: clearEffect(card.effect) };
  if (card.modulator) return { modulator: clearModulator(card.modulator) };
  if (card.pattern) return { pattern: clearPattern(card.pattern) };
  if (card.sequencer) return { sequencer: clearSequencer(card.sequencer) };
  if (card.rack) return {
    rack: { ...card.rack, playbackBpm: undefined, stretch: undefined,
      ...(card.rack.sequence && { sequence: clearRackSequence(card.rack.sequence) }) },
  };
  if (!card.sourceId) {
    // Blank sound card: creation settings/drawing back to fresh;
    // a staged file is content, so it (and its tool) stays.
    const creation = card.creation;
    return { ...clearedMix,
      creation: creation?.staged
        ? { ...defaultCreationState, tool: creation.tool, staged: creation.staged }
        : { ...defaultCreationState, drawing: [] } };
  }
  // Sample card: playback/instrument settings back to fresh-load
  // defaults, embedded sequence cleared; the sound, its tempo
  // identity, root note, name/color and wires stay.
  return { ...clearedMix,
    playbackRate: 1, loop: false,
    sampleStart: 0, sampleEnd: card.duration, loopStart: 0, loopEnd: card.duration,
    playheadStart: undefined, reversePlayback: undefined,
    fadeIn: undefined, fadeOut: undefined,
    fadeInCurve: undefined, fadeOutCurve: undefined,
    loopCrossfadeMs: undefined, playheads: undefined,
    sectionAutomation: undefined, spectralEdits: undefined,
    drift: undefined,
    ...(card.instrument && { instrument: { ...defaultInstrument,
      rootNote: card.instrument.rootNote } }),
    ...(card.ownSequence && { ownSequence: clearSequencer(card.ownSequence) }) };
}
