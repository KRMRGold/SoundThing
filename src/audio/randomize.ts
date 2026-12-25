// Randomize: one dice roll per card, in musical ranges rather than the
// full knob travel, so a roll usually sounds like a choice instead of an
// accident. Pure functions with an injectable rng for unit tests; the
// caller applies the result as a single undoable edit. Identity fields
// (card type, root note, custom impulse, cell/row references, choke and
// mute/solo state) are kept — randomize changes how a card sounds, not
// what it is wired to.
import { defaultComb, defaultDraw, defaultFormant, drawBandCount } from "./creativeFilterSettings";
import type { DrumRackSettings, DrumSlice, PadSample } from "./drumRack";
import { rackSlices, withRackSlices } from "./drumRack";
import type { EqSettings } from "./eq";
import type { InstrumentSettings } from "./instrumentSettings";
import { lfoDivisions, lfoShapes, patternBars, type ModulatorSettings } from "./modulation";
import { normalizePatternSettings, type PatternSettings } from "./patternCard";
import { reverbPresets } from "./reverb";
import { delayDivisions, duckerDivisions, duckerShapes, filterTypes, filterUsesGain, type EffectSettings } from "./routing";
import { resonatorModes } from "./resonator";
import { shufflerDivisions } from "./shuffler";
import { normalizeRackSequence, normalizeSequencerSettings, rackRollNotePad, rackRollNotePitch, sequencerRowLength, type SequencerSettings } from "./sequencer";
import { euclideanSteps } from "./euclidean";
import type { SampleTempo } from "./tempo";
import type { ExtraPlayhead } from "./playheads";
import { creationTools, drawingPoints, noiseShapes, toneShapes, type CreationState } from "./creationState";

export type Rng = () => number;

const range = (rng: Rng, min: number, max: number) => min + rng() * (max - min);
const int = (rng: Rng, min: number, max: number) => Math.floor(range(rng, min, max + 1));
const logRange = (rng: Rng, min: number, max: number) => min * (max / min) ** rng();
const pick = <T,>(rng: Rng, values: readonly T[]) => values[Math.min(values.length - 1, Math.floor(rng() * values.length))];
const round = (value: number, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
// Semitone choices weighted toward staying near the original pitch.
const semitones = (rng: Rng) => pick(rng, [-12, -7, -5, -3, -2, 0, 0, 0, 2, 3, 5, 7, 12]);
const outputGain = (rng: Rng) => Math.round(range(rng, -6, 3));

export function randomizeEffect(settings: EffectSettings, rng: Rng = Math.random): EffectSettings {
  const base = { outputGainDb: outputGain(rng), bypass: false };
  switch (settings.type) {
    case "delay":
      return { ...settings, ...base, beats: pick(rng, delayDivisions).beats,
        feedback: int(rng, 10, 70), mix: int(rng, 15, 60) };
    case "reverb":
      return { ...settings, ...base,
        // A custom impulse is the user's own recording; presets can roll.
        impulse: typeof settings.impulse === "string"
          ? pick(rng, Object.keys(reverbPresets) as (keyof typeof reverbPresets)[]) : settings.impulse,
        decay: int(rng, 40, 100), preDelayMs: int(rng, 0, 120), mix: int(rng, 15, 65),
        ...(settings.dry !== undefined && { dry: int(rng, 70, 100) }) };
    case "ducker":
      return { ...settings, ...base, amount: int(rng, 30, 90), releaseMs: int(rng, 60, 600),
        mode: rng() < 0.5 ? "rhythm" : "sidechain",
        rhythmBeats: pick(rng, duckerDivisions).beats, rhythmShape: pick(rng, duckerShapes) };
    case "distortion":
      return { ...settings, ...base, mode: pick(rng, ["clip","saturate","saturate"] as const), flavor: pick(rng, ["tape","tube","transistor"] as const), drive: int(rng, 2, 28),
        tone: Math.round(logRange(rng, 800, 16_000) / 100) * 100,
        output: int(rng, -18, -2), mix: int(rng, 40, 100) };
    case "compressor":
      return { ...settings, ...base, mode: pick(rng, ["standard", "ott", "ott"] as const),
        ottDepth: int(rng, 40, 100), ottTime: int(rng, 40, 250),
        threshold: int(rng, -42, -12),
        ratio: round(range(rng, 1.5, 10), 1), attack: int(rng, 1, 80),
        release: int(rng, 60, 600), makeup: int(rng, 0, 12) };
    case "limiter":
      return { ...settings, ...base, ceiling: round(range(rng, -6, -0.5), 1),
        release: int(rng, 50, 500) };
    case "eq": {
      const bands = settings.bands.map((_band, index) => ({
        frequency: Math.round(logRange(rng,
          [40, 150, 800, 3_000][index], [400, 1_200, 5_000, 14_000][index])),
        gainDb: round(range(rng, -1, 1) * (index === 0 || index === 3 ? 7 : 9), 1),
        q: round(logRange(rng, 0.5, 4), 2),
      })) as EqSettings["bands"];
      return { ...settings, ...base, bands };
    }
    case "resonator": {
      const rootNote = pick(rng, [45, 48, 50, 52, 53, 55, 57, 57, 60, 62, 64]);
      const chordNotes = [...new Set([rootNote, rootNote + pick(rng, [3, 4]), rootNote + 7,
        ...(rng() < 0.5 ? [rootNote + pick(rng, [10, 11, 14])] : [])])].sort((a, b) => a - b);
      return { ...settings, ...base, mode: pick(rng, resonatorModes), rootNote, chordNotes,
        decay: round(logRange(rng, 0.4, 6), 1), damping: int(rng, 5, 80),
        brightness: int(rng, 25, 95), mix: int(rng, 30, 85) };
    }
    case "tape":
      // Musical speeds around unity, occasionally reverse; a roll
      // always leaves the deck running and un-held so it is audible.
      return { ...settings, ...base, stopped: false, hold: false,
        speed: pick(rng, [-100, -75, -50, 50, 66, 75, 84, 100, 100, 112, 125, 150]),
        glide: round(logRange(rng, 0.15, 2.5), 2), wow: int(rng, 0, 70),
        warmth: int(rng, 10, 80), mix: int(rng, 60, 100) };
    case "shuffler":
      return { ...settings, ...base, division: pick(rng, shufflerDivisions),
        chance: int(rng, 25, 95), reverse: int(rng, 0, 50), seed: int(rng, 0, 999), mix: int(rng, 60, 100) };
    case "multitap":
      return { ...settings, ...base, taps: int(rng, 2, 8),
        spacing: pick(rng, [0.125, 0.25, 0.375, 0.5, 0.75, 1]), decay: int(rng, 35, 85),
        feedback: int(rng, 0, 55), spread: int(rng, 0, 100), mix: int(rng, 25, 70) };
    case "bitcrush":
      return { ...settings, ...base, rate: Math.round(logRange(rng, 800, 24000) / 100) * 100,
        bits: int(rng, 2, 12), mix: int(rng, 50, 100) };
    case "noisify":
      return { ...settings, ...base, amount: int(rng, 20, 95),
        color: Math.round(logRange(rng, 400, 14000) / 100) * 100, mix: int(rng, 50, 100) };
    case "noteEcho":
      return { ...settings, ...base, repeats: int(rng, 1, 6), decay: int(rng, 35, 85),
        transpose: pick(rng, [-12, -7, -5, 0, 0, 0, 5, 7, 12]), dry: rng() < 0.75 };
    case "vocoder":
      return { ...settings, ...base, pitch: pick(rng, [36, 41, 43, 45, 48, 50, 53, 55]),
        wave: pick(rng, ["sawtooth", "sawtooth", "square", "noise"] as const),
        bands: pick(rng, [8, 12, 12, 16] as const), formant: int(rng, -7, 7),
        drive: int(rng, 80, 220), release: int(rng, 20, 180), mix: int(rng, 70, 100) };
    case "spectral":
      return { ...settings, ...base, bands: pick(rng, [8, 12, 12, 16] as const),
        time: int(rng, 40, 700), spread: int(rng, -90, 90), feedback: int(rng, 0, 60), mix: int(rng, 35, 85) };
    case "wavefolder":
      return { ...settings, ...base, drive: int(rng, 15, 90), symmetry: int(rng, -60, 60),
        tone: Math.round(logRange(rng, 1500, 16000) / 100) * 100, mix: int(rng, 60, 100) };
    case "repeater":
      return { ...settings, ...base, beats: pick(rng, [0.25, 0.5, 0.5, 1, 2] as const),
        chance: int(rng, 15, 80), repeats: int(rng, 2, 10), reverse: int(rng, 0, 60), mix: int(rng, 70, 100) };
    case "freqShift":
      return { ...settings, ...base, shiftHz: pick(rng, [-500, -250, -120, -60, 60, 120, 250, 500]),
        feedback: int(rng, 0, 55), mix: int(rng, 40, 90) };
    case "granularDelay":
      return { ...settings, ...base, time: int(rng, 120, 1200), size: int(rng, 30, 300),
        density: int(rng, 20, 80), pitch: pick(rng, [-12, -7, -5, 0, 0, 5, 7, 12]),
        spray: int(rng, 10, 80), feedback: int(rng, 10, 70), mix: int(rng, 40, 85) };
    case "crossSynth":
      return { ...settings, ...base, bands: pick(rng, [8, 12, 12, 16] as const),
        amount: int(rng, 50, 100), release: int(rng, 20, 300), mix: int(rng, 70, 100) };
    case "physical":
      return { ...settings, ...base, model: pick(rng, ["string", "string", "plate", "tube"] as const),
        pitch: pick(rng, [36, 41, 43, 45, 48, 50, 53, 55]), decay: int(rng, 5, 60) / 10,
        brightness: int(rng, 25, 95), excite: int(rng, 60, 160), mix: int(rng, 60, 100) };
    case "bus":
      return { ...settings, ...base, levelDb: int(rng, -12, 3), pan: int(rng, -60, 60), width: int(rng, 50, 160) };
    case "utilityFx":
      return { ...settings, ...base,
        mode: pick(rng, ["chorus","flanger","phaser","tremolo","autopan"] as const),
        rate: round(logRange(rng,.1,6),2), depth: int(rng,20,90), feedback: int(rng,0,65),
        semitones: pick(rng,[-12,-7,-5,5,7,12]), fine: int(rng,-25,25),
        attack: int(rng,-60,90), sustain: int(rng,-60,70), threshold: int(rng,-48,-18),
        range: int(rng,25,75), hold: int(rng,0,180), release: int(rng,40,600),
        mix: settings.family === "modulation" || settings.family === "pitch" ? int(rng,35,85) : 100 };
    case "liveInput":
      // Dice never opens a live mic: gain/gate only, monitor stays as set.
      return { ...settings, ...base, gainDb: int(rng, -6, 12), gateDb: pick(rng, [-60, -60, -45, -35]) };
    case "noteFx":
      return { ...settings, ...base,
        pattern: pick(rng, ["up", "down", "updown", "random"] as const),
        chord: pick(rng, ["major", "minor", "maj7", "min7", "dom7", "sus4"] as const),
        octaves: int(rng, 1, 3), gate: int(rng, 40, 100) };
    case "granulator":
      return { ...settings, ...base, size: int(rng, 40, 350), density: int(rng, 6, 40),
        position: int(rng, 100, 1500), pitch: pick(rng, [-12, -7, -5, 0, 0, 0, 5, 7, 12]),
        variation: int(rng, 0, 70), spread: int(rng, 20, 100), freeze: false,
        ...(rng() < 0.3 ? { sea: true, looper: undefined, swell: int(rng, 30, 95) }
          : rng() < 0.35 ? { looper: true, sea: undefined, feedback: int(rng, 40, 90) }
          : { sea: undefined, looper: undefined }), mix: int(rng, 60, 100) };
    case "synth": {
      // Roll a new additive spectrum + envelope; root note is identity.
      const rolloff = range(rng, 0.6, 1.8);
      const oddOnly = rng() < 0.25;
      return { ...settings, ...base,
        harmonics: settings.harmonics.map((_, index) => {
          const harmonic = index + 1;
          if (oddOnly && harmonic % 2 === 0) return 0;
          return round(Math.min(1, (1 / harmonic ** rolloff) * range(rng, 0.5, 1.15)), 3);
        }),
        attack: round(logRange(rng, 0.002, 0.5), 3), decay: round(logRange(rng, 0.05, 2), 3),
        sustain: int(rng, 20, 95), release: round(logRange(rng, 0.05, 2), 3),
        brightness: int(rng, 25, 95), noise: int(rng, 0, 45) || undefined,
        ...(settings.attackSamples ? { transient: int(rng, 25, 100) } : {}), mix: 100 };
    }
    default: {
      // Filter family, comb and formant included. Type rolls too, weighted
      // toward the everyday shapes.
      const type = pick(rng, [...filterTypes, "lowpass", "lowpass", "highpass", "bandpass"] as const);
      return { ...settings, ...base, type,
        cutoff: Math.round(logRange(rng, 80, 12_000)),
        resonance: round(logRange(rng, 0.5, 8), 2),
        gainDb: filterUsesGain(type) ? round(range(rng, -12, 12), 1) : settings.gainDb,
        comb: type === "comb" ? { ...(settings.comb ?? defaultComb),
          frequency: Math.round(logRange(rng, 55, 2_000)), feedback: int(rng, 40, 92),
          damping: int(rng, 5, 70), polarity: rng() < 0.5 ? 1 : -1,
          mode: rng() < 0.7 ? "feedback" : "feedforward", mix: int(rng, 30, 90) } : settings.comb,
        draw: type === "draw" ? { ...(settings.draw ?? defaultDraw),
          a: Array.from({ length: drawBandCount }, () => int(rng, -18, 12)),
          b: Array.from({ length: drawBandCount }, () => int(rng, -18, 12)),
          morph: int(rng, 0, 100), mix: int(rng, 60, 100) } : settings.draw,
        formant: type === "formant" ? { ...(settings.formant ?? defaultFormant),
          vowel: round(range(rng, 0, 4), 2), shift: semitones(rng),
          focus: round(range(rng, 3, 16), 1), mix: int(rng, 50, 100) } : settings.formant };
    }
  }
}

export function randomizeModulator(settings: ModulatorSettings, rng: Rng = Math.random): ModulatorSettings {
  if (settings.type === "envelope") {
    return { ...settings, bypass: false, attackMs: int(rng, 0, 60),
      releaseMs: int(rng, 60, 600), gain: int(rng, 60, 220) };
  }
  if (settings.type === "pattern") {
    // Random walk so neighbouring steps feel related, like a drawn curve.
    let value = range(rng, 25, 75);
    const steps = settings.steps.map(() => {
      value = Math.max(0, Math.min(100, value + range(rng, -35, 35)));
      return Math.round(value);
    });
    return { ...settings, bypass: false, bars: pick(rng, patternBars),
      curve: rng() < 0.5 ? "step" : "ramp", steps };
  }
  return { ...settings, bypass: false, shape: pick(rng, lfoShapes),
    rateMode: rng() < 0.65 ? "sync" : "hz", beats: pick(rng, lfoDivisions).beats,
    hz: round(logRange(rng, 0.05, 8), 3), depth: int(rng, 15, 80) };
}

export function randomizeInstrument(settings: InstrumentSettings, rng: Rng = Math.random): InstrumentSettings {
  const tune = semitones(rng);
  const gateLength = int(rng, 25, 100);
  return { ...settings,
    hold: pick(rng, ["play-through", "play-through", "gate", "loop"] as const),
    polyphony: int(rng, 4, 16),
    attack: round(logRange(rng, 0.001, 0.4)),
    decay: round(range(rng, 0.05, 1.2)),
    sustain: round(range(rng, 0.25, 0.95)),
    release: round(range(rng, 0.05, 1.5)),
    velocitySensitivity: round(range(rng, 0.4, 1)),
    tune: tune || undefined,
    gateLength: gateLength < 100 ? gateLength : undefined };
}

export function randomizePattern(settings: PatternSettings, rng: Rng = Math.random): PatternSettings {
  // Normalize the roll: a cell whose repeats no longer divide its new
  // beats (0.5 beats x16 repeats) is invalid and would break saving.
  return normalizePatternSettings({ ...settings, columns: settings.columns.map((column) => ({
    ...column, stopped: undefined,
    lengthBeats: pick(rng, [3, 4, 4, 6, 8, 8, 12, 16]),
    cells: column.cells.map((cell) => {
      const beats = pick(rng, [0.5, 1, 1, 2, 2, 4]);
      const repeats = cell.repeats && beats / cell.repeats >= 0.25 ? cell.repeats : undefined;
      return { ...cell, beats, repeats,
        muted: rng() < 0.15 ? true : undefined };
    }),
  })) });
}

export function randomizeSequencer(settings: SequencerSettings, rng: Rng = Math.random): SequencerSettings {
  // Each row keeps its own cycle length (polymeter survives the dice);
  // captured velocity/offset/duration and piano rolls clear, since
  // they would otherwise ride silently on the new steps or replace
  // them inaudibly.
  const rows = settings.rows.map((row) => {
    const length = sequencerRowLength(settings, row);
    const euclid = {
      hits: int(rng, Math.max(1, Math.floor(length / 8)), Math.max(2, Math.floor(length / 2))),
      rotation: int(rng, 0, length - 1),
      probability: pick(rng, [100, 100, 100, 85, 70]),
      seed: int(rng, 1, 9999),
    };
    const steps = euclideanSteps(euclid, length);
    if (!steps.some(Boolean)) steps[int(rng, 0, length - 1)] = true;
    const effect = row.effect?.mode === "lock"
      ? { ...row.effect, lockValue: int(rng, 15, 95),
          locks: steps.map((on) => on ? int(rng, 5, 100) : null) }
      : row.effect;
    return { ...row, length, muted: undefined, solo: undefined, gates: undefined, steps, euclid,
      velocities: undefined, offsets: undefined, durations: undefined, roll: undefined,
      ...(effect && { effect }) };
  });
  return normalizeSequencerSettings({ ...settings,
    length: Math.max(settings.length, ...rows.map((row) => row.length)), rows });
}

export function randomizeCreation(state: CreationState, rng: Rng = Math.random): CreationState {
  // Musical pitches: a minor scale across two octaves from A2.
  const note = pick(rng, [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24]);
  let level = 0;
  const drawing = Array.from({ length: drawingPoints }, (_, index) => {
    level = Math.max(-1, Math.min(1, level + range(rng, -0.25, 0.25)));
    return round(level * Math.sin(Math.PI * index / drawingPoints), 4);
  });
  return { ...state,
    tool: state.staged ? state.tool : pick(rng, creationTools.filter((tool) => tool !== "file" && tool !== "record" && tool !== "live")),
    toneShape: pick(rng, toneShapes), noiseShape: pick(rng, noiseShapes),
    seconds: pick(rng, [0.5, 1, 1, 2, 4]),
    frequency: round(110 * 2 ** (note / 12), 2), drawing };
}

function randomPadVoice<T extends DrumSlice>(pad: T, rng: Rng): T {
  const length = Math.max(0.01, pad.end - pad.start);
  const tune = semitones(rng);
  const gateLength = int(rng, 30, 100);
  return { ...pad,
    volumeDb: int(rng, -14, 2),
    tune: tune || undefined,
    gateLength: gateLength < 100 ? gateLength : undefined,
    fadeIn: round(range(rng, 0, Math.min(0.05, length * 0.25))),
    fadeOut: round(range(rng, 0, Math.min(0.25, length * 0.5))),
    envelope: { attack: round(logRange(rng, 0.001, 0.05)),
      decay: round(range(rng, 0, 0.6)), sustain: round(range(rng, 0.4, 1)),
      release: round(range(rng, 0.03, 0.8)) } };
}

/** Randomize knobs: every occupied pad's level/pitch/gate/fades/ADSR. */
export function randomizeRackKnobs(rack: DrumRackSettings, end: number, rng: Rng = Math.random): DrumRackSettings {
  const slices = Object.fromEntries(Object.entries(rackSlices(rack, end))
    .map(([slot, slice]) => [slot, randomPadVoice(slice, rng)]));
  const samples = rack.samples && Object.fromEntries(Object.entries(rack.samples)
    .map(([slot, sample]) => [slot, randomPadVoice(sample as PadSample, rng)]));
  return { ...withRackSlices(rack, slices),
    ...(samples && { samples }),
    sensitivity: int(rng, 30, 90) };
}

/** Randomize pads: shuffle which sound sits on which occupied pad. Empty
 * pads stay empty and the groove follows each sound to its new pad. */
export function randomizeRackPads(rack: DrumRackSettings, end: number, rng: Rng = Math.random): DrumRackSettings {
  const slices = rackSlices(rack, end);
  const occupied = [...new Set([...Object.keys(slices), ...Object.keys(rack.samples ?? {})].map(Number))]
    .sort((a, b) => a - b);
  if (occupied.length < 2) return rack;
  let shuffled = occupied.slice();
  for (let attempt = 0; attempt < 10; attempt++) {
    shuffled = occupied.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const moved = shuffled.filter((slot, index) => slot !== occupied[index]).length;
    if (moved >= Math.ceil(occupied.length / 2)) break;
  }
  // shuffled[i] is the old slot whose sound lands on occupied[i].
  const newSlotOf = new Map(shuffled.map((oldSlot, index) => [oldSlot, occupied[index]]));
  const nextSlices: Record<number, DrumSlice> = {};
  const nextSamples: Record<number, PadSample> = {};
  for (const oldSlot of occupied) {
    const slot = newSlotOf.get(oldSlot)!;
    if (slices[oldSlot]) nextSlices[slot] = slices[oldSlot];
    if (rack.samples?.[oldSlot]) nextSamples[slot] = rack.samples[oldSlot];
  }
  const sequence = rack.sequence && normalizeRackSequence({
    ...rack.sequence,
    steps: rack.sequence.steps.map((pads) => pads.map((pad) => newSlotOf.get(pad) ?? pad)),
    padLengths: rack.sequence.padLengths && Object.fromEntries(
      Object.entries(rack.sequence.padLengths)
        .map(([pad, length]) => [newSlotOf.get(Number(pad)) ?? Number(pad), length])),
    euclid: rack.sequence.euclid && Object.fromEntries(Object.entries(rack.sequence.euclid)
      .map(([pad, settings]) => [newSlotOf.get(Number(pad)) ?? Number(pad), settings])),
    roll: rack.sequence.roll?.map((note) => ({ ...note,
      midi: rackRollNotePitch(note),
      pad: newSlotOf.get(rackRollNotePad(note)) ?? rackRollNotePad(note) })),
    rollPads: rack.sequence.rollPads?.map((pad) => newSlotOf.get(pad) ?? pad),
    padRollDivisions: rack.sequence.padRollDivisions && Object.fromEntries(
      Object.entries(rack.sequence.padRollDivisions)
        .map(([pad, division]) => [newSlotOf.get(Number(pad)) ?? Number(pad), division])),
  });
  return { ...withRackSlices(rack, nextSlices),
    samples: Object.keys(nextSamples).length ? nextSamples : undefined,
    sequence };
}


export type RandomizeMode = "card" | "knobs" | "pads";

/** Structural subset of a card's data that randomize reads/writes. */
export type RandomizableCard = {
  sourceId: string;
  duration: number;
  sampleStart: number;
  sampleEnd: number;
  loopStart: number;
  loopEnd: number;
  playbackRate: number;
  volumeDb: number;
  loop: boolean;
  fadeIn?: number;
  fadeOut?: number;
  loopCrossfadeMs?: number;
  playheads?: ExtraPlayhead[];
  samplePitch?: number;
  pan?: number;
  width?: number;
  tempo?: SampleTempo;
  instrument?: InstrumentSettings;
  rack?: DrumRackSettings;
  pattern?: PatternSettings;
  sequencer?: SequencerSettings;
  ownSequence?: SequencerSettings;
  effect?: EffectSettings;
  modulator?: ModulatorSettings;
  creation?: CreationState;
};

const mix = (rng: Rng) => ({
  volumeDb: int(rng, -16, -4),
  pan: round(range(rng, -0.6, 0.6), 2),
  width: int(rng, 60, 160),
});

/** One dice roll for a whole card; returns the fields to merge. Drum
 * racks roll knobs by default and shuffle pads in "pads" mode. */
export function randomizedCard(card: RandomizableCard, rng: Rng = Math.random,
  mode: RandomizeMode = "card"): Partial<RandomizableCard> {
  if (card.effect) return { effect: randomizeEffect(card.effect, rng) };
  if (card.modulator) return { modulator: randomizeModulator(card.modulator, rng) };
  if (card.pattern) return { pattern: randomizePattern(card.pattern, rng) };
  if (card.sequencer) return { sequencer: randomizeSequencer(card.sequencer, rng) };
  if (card.rack) {
    return mode === "pads"
      ? { rack: randomizeRackPads(card.rack, card.sampleEnd, rng) }
      : { rack: randomizeRackKnobs(card.rack, card.sampleEnd, rng), ...mix(rng) };
  }
  if (!card.sourceId) {
    const pitch = semitones(rng);
    return { creation: randomizeCreation(card.creation ?? {
        tool: "draw", toneShape: "Sine", noiseShape: "White noise",
        seconds: 1, frequency: 261.63, drawing: [] }, rng),
      samplePitch: pitch || undefined, ...mix(rng) };
  }
  const length = Math.max(0.01, card.sampleEnd - card.sampleStart);
  const fades = { fadeIn: round(range(rng, 0, Math.min(0.1, length * 0.25))),
    fadeOut: round(range(rng, 0, Math.min(0.4, length * 0.5))) };
  const synced = card.tempo?.sync === "repitch" || Boolean(card.tempo?.linkReferenceId);
  // A synced loop's region is its beat length; keep it and roll the rest.
  const fraction = synced ? 1 : pick(rng, [0.125, 0.25, 0.25, 0.5, 0.5, 0.75, 1]);
  const regionLength = Math.max(Math.min(0.05, card.duration), card.duration * fraction);
  const sampleStart = synced ? card.sampleStart
    : round(range(rng, 0, Math.max(0, card.duration - regionLength)));
  const sampleEnd = synced ? card.sampleEnd : round(sampleStart + regionLength);
  const pitch = semitones(rng);
  const offsetBeats = card.tempo ? round(range(rng, -0.25, 0.25), 2) : undefined;
  return { ...mix(rng), ...fades, sampleStart, sampleEnd,
    ...(card.ownSequence && { ownSequence: randomizeSequencer(card.ownSequence, rng) }),
    ...(card.instrument && { instrument: { ...randomizeInstrument(card.instrument, rng), tune: undefined } }),
    loopStart: sampleStart, loopEnd: sampleEnd,
    samplePitch: pitch || undefined,
    playbackRate: synced ? card.playbackRate
      : pick(rng, [0.5, 2 / 3, 0.75, 1, 1, 1, 1.25, 1.5, 2]),
    loopCrossfadeMs: card.loop ? pick(rng, [undefined, 0, 10, 30, 60, 120]) : card.loopCrossfadeMs,
    // Existing extra heads roll too (count kept): musical region
    // fractions, ratio speeds, mostly forward, spread pans.
    ...(card.playheads?.length && { playheads: card.playheads.map(() => {
      const headLength = pick(rng, [0.125, 0.25, 0.25, 0.5, 0.5, 1]);
      const headStart = round(range(rng, 0, 1 - headLength));
      return { start: headStart, end: round(headStart + headLength),
        speed: round(pick(rng, [0.25, 0.5, 0.5, 2 / 3, 0.75, 1, 1.5, 2])),
        direction: (rng() < 0.3 ? -1 : 1) as 1 | -1,
        pan: int(rng, -80, 80) };
    }) }),
    ...(card.tempo && { tempo: { ...card.tempo, offsetBeats: offsetBeats || undefined } }) };
}
