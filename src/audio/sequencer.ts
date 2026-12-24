// Step sequencing (S4 hybrid): a drum rack owns a groove (steps trigger
// pads, pads stay playable live over it) and a Sequencer card is an
// FL-style channel rack whose rows trigger racks/instruments. Pattern
// cards stay the DJ/multilooper launcher; this is the step layer.
// Steps are 16th notes on the master BPM clock.
import { isClockRate, isDjSync, normalizeClockRate, normalizeDjSync, type DjSync } from "./tempo";
import { parameterRegistry, type ParameterId } from "./modulation";
import {
  euclideanSteps, isEuclidean, normalizeEuclidean, type EuclideanSettings,
} from "./euclidean";
export type { EuclideanSettings };
export type EffectRowMode = "gate" | "toggle" | "lock" | "send";
export const effectRowModes: readonly EffectRowMode[] = ["gate", "toggle", "lock", "send"];
export type { DjSync };

/** Longest sequence cycle: 256 16ths = 16 bars. */
export const maxSequenceSteps = 256;
export const stepLengths = [4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256] as const;
export const defaultStepLength = 16;
export const maxSequencerRows = 16;

/** Rack-owned groove: steps[step] = pad indices triggered on that step. */
export type RackSequence = {
  /** Longest pad cycle; steps arrays span this many steps. */
  length: number;
  steps: number[][];
  /** Per-pad cycle lengths (polymeter). Absent = every pad uses
   * `length` (legacy); once present, pads without an entry use the
   * 16-step default, so extending one pad never extends the others. */
  padLengths?: Record<number, number>;
  djSync?: DjSync;
  /** Independent clock: groove runs at master BPM x clockRate. */
  clockRate?: number;
  /** Euclidean generator settings per pad, kept for re-fill/live tweak. */
  euclid?: Record<number, EuclideanSettings>;
  groove?: GrooveSettings;
  timing?: TimingSettings;
  /** Per-pad piano rolls, stored together: each note's `pad` says
   * whose roll it is and `midi` is its pitch (60 = the pad as-is,
   * other keys pitch the pad sample, FL-style). Each pad in
   * `rollPads` owns its roll: its groove steps mirror that pad's
   * note starts, while pads without a roll keep playing their
   * steps. Editing one pad's roll never touches another pad.
   * Legacy notes (no `pad`) stored the pad as MIDI 36 + pad and
   * normalize to pitch 60 on that pad. */
  roll?: PianoRollNote[];
  /** Pads whose pattern is roll-owned (including an empty roll). */
  rollPads?: number[];
  /** Legacy shared roll division; normalize migrates it per pad. */
  rollDivision?: RollDivision;
  /** Each pad's own roll snap/grid division (1 = 1/16 … 16 = 1/1). */
  padRollDivisions?: Record<number, RollDivision>;
};

/**
 * Effect row (idea 9): steps drive an effect card instead of triggering
 * a sound. Gate = effect active only on on-steps; Toggle = each on-step
 * flips bypass; Lock = on-steps parameter-lock `parameter` to that
 * step's `locks` position (0..100, painted at `lockValue`). Overrides
 * are transient while the Sequencer plays; saved effect settings and
 * the card's own Bypass button are untouched.
 */
export type SequencerEffectRow = {
  mode: EffectRowMode;
  parameter?: ParameterId;
  lockValue?: number;
  locks?: (number | null)[];
  /** Send mode: only this input card feeds the effect on on-steps;
   * off-steps close that one input, so tails already inside ring on.
   * Absent = every input is gated together. */
  sendSourceId?: string;
};

/** Timing feel for recorded steps. Tightness 0 = as played (raw
 * offsets/groove kept), 100 = straight grid. Swing 0..75 delays odd
 * 16ths by that percent of a step. Original offsets are never
 * rewritten — both are playback-only, so the feel is reversible. */
export type TimingSettings = { tightness: number; swing: number };
export function normalizeTiming(value: unknown): TimingSettings | undefined {
  if (!isRecord(value)) return undefined;
  const tightness = typeof value.tightness === "number" && Number.isFinite(value.tightness)
    ? Math.max(0, Math.min(100, Math.round(value.tightness))) : 0;
  const swing = typeof value.swing === "number" && Number.isFinite(value.swing)
    ? Math.max(0, Math.min(75, Math.round(value.swing))) : 0;
  return tightness || swing ? { tightness, swing } : undefined;
}
export function isTiming(value: unknown): value is TimingSettings {
  return isRecord(value)
    && typeof value.tightness === "number" && value.tightness >= 0 && value.tightness <= 100
    && typeof value.swing === "number" && value.swing >= 0 && value.swing <= 75;
}
/** Milliseconds a step plays after its grid time: raw offset (fraction
 * of a step) scaled by tightness, plus swing on odd 16ths. */
export function timingStepDelayMs(timing: TimingSettings | undefined, step: number,
  rawOffset: number, bpm: number): number {
  const stepMs = stepSeconds(bpm) * 1000;
  const kept = rawOffset * (1 - (timing?.tightness ?? 0) / 100);
  const swing = step % 2 === 1 ? (timing?.swing ?? 0) / 100 : 0;
  return (kept + swing) * stepMs;
}

/** Extracted groove: per-step timing offsets (fraction of a step,
 * -0.45..0.45; positive = late) scaled by amount (0 = straight grid,
 * 1 = as extracted, up to 1.5 exaggerated). */
export type GrooveSettings = {
  name?: string;
  amount: number;
  offsets: number[];
};

/** Piano-roll note (A3 top-down tracker): step falls top→bottom,
 * midi runs low→high left→right, length in steps. */
export type PianoRollNote = { step: number; midi: number; length: number; velocity?: number;
  /** Drum pad whose own roll this note belongs to (rack rolls and
   * pad rows); `midi` is then the pitch the pad plays at. */ pad?: number };
/** Which pad a rack roll note belongs to (legacy: MIDI 36 + pad). */
export function rackRollNotePad(note: PianoRollNote): number {
  return note.pad ?? Math.max(0, note.midi - 36);
}
/** Pitch a rack roll note plays its pad at (legacy notes: natural). */
export function rackRollNotePitch(note: PianoRollNote): number {
  return note.pad !== undefined ? note.midi : 60;
}
/** Roll division in 16th-steps: 1=1/16, 2=1/8, 4=1/4, 8=1/2, 16=1/1. */
export type RollDivision = 1 | 2 | 4 | 8 | 16;
export const rollDivisions: readonly { steps: RollDivision; label: string }[] = [
  { steps: 16, label: "1/1" }, { steps: 8, label: "1/2" }, { steps: 4, label: "1/4" },
  { steps: 2, label: "1/8" }, { steps: 1, label: "1/16" },
];
export function normalizeRollDivision(value: unknown): RollDivision | undefined {
  return rollDivisions.some((entry) => entry.steps === value) && value !== 1
    ? value as RollDivision : undefined;
}
export function isRollDivision(value: unknown): value is RollDivision {
  return rollDivisions.some((entry) => entry.steps === value) && value !== 1;
}
/** Snap a step/length to the roll division (FL-style grid snap). */
export function snapRollStep(step: number, division: number): number {
  return Math.round(step / division) * division;
}

export type SequencerRow = {
  cardId: string;
  /** This row's own cycle length (polymeter). Absent in old files =
   * the shared Sequencer length; normalize fills it in. */
  length?: number;
  steps: boolean[];
  /** Per-step velocity 0..1 from groove extraction (null = full). */
  velocities?: (number | null)[];
  /** Per-step raw timing offset, fraction of a step (-0.5..0.5,
   * positive = played late), from captured playing. */
  offsets?: (number | null)[];
  /** Per-step held length in beats from captured playing. */
  durations?: (number | null)[];
  muted?: boolean;
  /** Solo: when any row solos, only solo rows sound. */
  solo?: boolean;
  /** Probability 0-100 each on-step sounds (omit = 100). With `seed`
   * the rolls repeat every Play / fast export; without, live random. */
  chance?: number;
  /** Conditional: sounds only every Nth row cycle (omit = every). */
  every?: number;
  /** Seed making Chance repeatable (omit = live random). */
  seed?: number;
  /** Per-step gate % of the step that sounds (null = full step). */
  gates?: (number | null)[];
  /** Captured-event rows: trigger this MIDI note (instrument/Synth/
   * Resonator) or this pad (drum rack) instead of root/groove. */
  note?: number;
  pad?: number;
  effect?: SequencerEffectRow;
  /** Top-down piano roll. One pattern, two views (FL-style):
   * steps mirror note starts, editing either view edits the
   * same notes (pitch/length live here, starts in the steps). */
  roll?: PianoRollNote[];
  rollDivision?: RollDivision;
  /** Euclidean generator settings for this row, kept for re-fill. */
  euclid?: EuclideanSettings;
};

export type SequencerSettings = {
  rows: SequencerRow[];
  length: number;
  djSync?: DjSync;
  /** Independent clock: steps run at master BPM x clockRate. */
  clockRate?: number;
  groove?: GrooveSettings;
  timing?: TimingSettings;
};

const grooveOffset = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(-0.45, Math.min(0.45, value)) : 0;
const stepVelocity = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0.05, Math.min(1, value)) : null;

export function normalizeGroove(value: unknown, length: number): GrooveSettings | undefined {
  if (!isRecord(value) || !Array.isArray(value.offsets)) return undefined;
  const raw = value.offsets as unknown[];
  const offsets = Array.from({ length }, (_, step) => grooveOffset(raw[step]));
  if (!offsets.some((offset) => offset !== 0)) return undefined;
  const amount = typeof value.amount === "number" && Number.isFinite(value.amount)
    ? Math.max(0, Math.min(1.5, value.amount)) : 1;
  return { ...(typeof value.name === "string" && value.name && { name: value.name.slice(0, 80) }),
    amount, offsets };
}

export function isGroove(value: unknown, length: number): value is GrooveSettings {
  return isRecord(value) && Array.isArray(value.offsets) && value.offsets.length === length
    && value.offsets.every((offset) => typeof offset === "number" && offset >= -0.45 && offset <= 0.45)
    && typeof value.amount === "number" && value.amount >= 0 && value.amount <= 1.5
    && (value.name === undefined || typeof value.name === "string");
}

/** Milliseconds a step triggers after its grid time (negative = early). */
export function grooveStepDelayMs(groove: GrooveSettings | undefined, step: number, bpm: number): number {
  if (!groove) return 0;
  return (groove.offsets[step % groove.offsets.length] ?? 0) * groove.amount
    * stepSeconds(bpm) * 1000;
}

/** Sequencer rows take any cycle length 1-256 (odd lengths like 5/7
 * are the point of polymeter). Rack pads keep the stepLengths menu. */
export function isRowStepLength(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= maxSequenceSteps;
}
export function normalizeRowStepLength(value: unknown, fallback = defaultStepLength): number {
  return isRowStepLength(value) ? value
    : typeof value === "number" && Number.isFinite(value)
      ? Math.max(1, Math.min(maxSequenceSteps, Math.round(value))) : fallback;
}

/** Absolute step counter: never wraps, so polymeter rows of any
 * lengths (5 against 7, say) keep their phase forever instead of
 * jumping when the longest row wraps. Each row reads step % length. */
export function advanceSequencerStep(step: number): number {
  return step + 1;
}

/** One row's cycle length: its own when set, else the shared length. */
export function sequencerRowLength(settings: SequencerSettings, row: SequencerRow): number {
  return isRowStepLength(row.length) ? row.length : settings.length;
}

/** Solo logic: a row sounds when unmuted and (no row solos, or it does). */
export function sequencerRowAudible(settings: SequencerSettings, row: SequencerRow): boolean {
  return !row.muted && (!settings.rows.some((entry) => entry.solo) || Boolean(row.solo));
}

/** Deterministic Chance roll 0-100 for a seed: same Play, same pattern. */
export function seededRowRoll(seed: number, step: number, cycle: number): number {
  let hash = (seed * 2654435761 + step * 65599 + cycle * 12207031) >>> 0;
  hash ^= hash << 13; hash ^= hash >>> 17; hash ^= hash << 5;
  return (hash >>> 0) % 10000 / 100;
}

/** Does this row sound on this absolute step? Every gates whole row
 * cycles; Chance rolls per step (seeded when a seed is set, else the
 * caller's live roll 0-100). Piano-roll rows use it per cycle too. */
export function sequencerRowStepSounds(row: SequencerRow, absoluteStep: number,
  rowLength: number, liveRoll = Math.random() * 100): boolean {
  const cycle = Math.floor(absoluteStep / rowLength);
  if (row.every !== undefined && cycle % row.every !== 0) return false;
  if (row.chance === undefined) return true;
  const roll = row.seed !== undefined
    ? seededRowRoll(row.seed, absoluteStep % rowLength, cycle) : liveRoll;
  return roll < row.chance;
}

export function normalizeStepLength(value: unknown): number {
  return typeof value === "number" && (stepLengths as readonly number[]).includes(value)
    ? value : defaultStepLength;
}

export function stepSeconds(bpm: number): number {
  return 60 / bpm / 4;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeRackSequence(value: unknown): RackSequence | undefined {
  if (!isRecord(value) || !Array.isArray(value.steps)) return undefined;
  let padLengths = normalizeRackPadLengths(value.padLengths);
  let length = padLengths
    ? Math.max(defaultStepLength, ...Object.values(padLengths))
    : normalizeStepLength(value.length);
  const roll = normalizePianoRoll(value.roll, length)?.map((note) => note.pad !== undefined
    ? note : { ...note, midi: 60, pad: Math.max(0, note.midi - 36) });
  const legacyRollDivision = normalizeRollDivision(value.rollDivision);
  // Each pad owns its roll. Legacy files stored one shared roll;
  // the pads with notes in it become the roll-owning pads.
  const rollPads = [...new Set([
    ...(Array.isArray(value.rollPads) ? value.rollPads.filter((pad): pad is number =>
      typeof pad === "number" && Number.isInteger(pad) && pad >= 0 && pad < 512) : []),
    ...(roll ?? []).map(rackRollNotePad),
  ])].sort((a, b) => a - b);
  let padRollDivisions = normalizePadRollDivisions(value.padRollDivisions);
  if (!padRollDivisions && legacyRollDivision && rollPads.length) {
    padRollDivisions = Object.fromEntries(rollPads.map((pad) => [pad, legacyRollDivision]));
  }
  const rollDivision = padRollDivisions ? undefined : legacyRollDivision;
  if (roll && padLengths) {
    // A note drawn past its pad's cycle extends that pad to cover
    // it, so the step grid and the roll show the same pattern.
    for (const note of roll) {
      const pad = rackRollNotePad(note);
      if (note.step >= (padLengths[pad] ?? defaultStepLength)) {
        padLengths = { ...padLengths,
          [pad]: stepLengths.find((entry) => entry > note.step) ?? maxSequenceSteps };
      }
    }
    length = Math.max(defaultStepLength, ...Object.values(padLengths));
  }
  const padLength = (pad: number) => padLengths ? padLengths[pad] ?? defaultStepLength : length;
  const rawSteps = value.steps as unknown[];
  // One pattern, two views — per pad: a roll-owning pad's groove
  // steps are exactly its note starts, while pads without a roll
  // keep their painted steps untouched.
  const owned = new Set(rollPads);
  const steps = Array.from({ length }, (_, step) => {
    const pads = rawSteps[step];
    const kept = Array.isArray(pads)
      ? pads.filter((pad): pad is number =>
          typeof pad === "number" && Number.isInteger(pad) && pad >= 0 && pad < 512
          && !owned.has(pad) && step < padLength(pad))
      : [];
    const starts = (roll ?? [])
      .filter((note) => note.step === step)
      .map(rackRollNotePad)
      .filter((pad) => step < padLength(pad));
    return [...new Set([...kept, ...starts])].sort((a, b) => a - b);
  });
  const djSync = normalizeDjSync(value.djSync);
  const clockRate = normalizeClockRate(value.clockRate);
  const euclid = normalizeRackEuclid(value.euclid, padLength);
  const groove = normalizeGroove(value.groove, length);
  const timing = normalizeTiming(value.timing);
  // An empty groove is no groove (unless DJ sync is armed on it, a
  // non-default length was chosen, a pad length was set, or a roll
  // division was picked — those choices must survive painting
  // every step off).
  return steps.some((pads) => pads.length) || djSync || clockRate || euclid || groove || timing || roll
    || rollPads.length || padRollDivisions || rollDivision
    || length !== defaultStepLength || padLengths
    ? { length, steps, ...(padLengths && { padLengths }), ...(djSync && { djSync }),
      ...(clockRate && { clockRate }),
      ...(euclid && { euclid }), ...(groove && { groove }), ...(timing && { timing }),
      ...(roll && { roll }), ...(rollPads.length && { rollPads }),
      ...(padRollDivisions && { padRollDivisions }),
      ...(rollDivision && { rollDivision }) } : undefined;
}

function normalizePadRollDivisions(value: unknown): Record<number, RollDivision> | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).flatMap(([pad, division]) => {
    const index = Number(pad);
    const normalized = normalizeRollDivision(division);
    return Number.isInteger(index) && index >= 0 && index < 512 && normalized
      ? [[index, normalized] as const] : [];
  });
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function normalizeRackPadLengths(value: unknown): Record<number, number> | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).flatMap(([pad, length]) => {
    const index = Number(pad);
    return Number.isInteger(index) && index >= 0 && index < 512
      && typeof length === "number" && (stepLengths as readonly number[]).includes(length)
      ? [[index, length] as const] : [];
  });
  // Entries at the default carry no information once per-pad lengths
  // exist (absence already means 16); drop them, and the whole record
  // when nothing non-default remains.
  const kept = entries.filter(([, length]) => length !== defaultStepLength);
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/** One pad's cycle length: its own when set, 16 once per-pad lengths
 * exist, otherwise the shared legacy length. */
export function rackPadLength(sequence: RackSequence | undefined, pad: number): number {
  if (!sequence) return defaultStepLength;
  if (sequence.padLengths) return sequence.padLengths[pad] ?? defaultStepLength;
  return sequence.length;
}

/** Does this pad own a piano roll (even an empty one)? Pads without
 * one play their groove steps; roll pads play their notes. */
export function rackPadHasRoll(sequence: RackSequence | undefined, pad: number): boolean {
  return Boolean(sequence?.rollPads?.includes(pad)
    || sequence?.roll?.some((note) => rackRollNotePad(note) === pad));
}

/** One pad's own roll notes. A pad without a roll yet shows its
 * steps as seed notes, so opening its roll matches its steps and
 * the first edit makes the roll its own. */
export function rackPadRoll(sequence: RackSequence | undefined, pad: number): PianoRollNote[] {
  if (!sequence) return [];
  if (rackPadHasRoll(sequence, pad)) {
    return (sequence.roll ?? []).filter((note) => rackRollNotePad(note) === pad)
      .map((note) => ({ ...note, midi: rackRollNotePitch(note), pad }));
  }
  return seedRackPadRoll(sequence, pad);
}

/** One pad's own roll division (legacy shared division as fallback). */
export function rackPadRollDivision(sequence: RackSequence | undefined,
  pad: number): RollDivision | undefined {
  return sequence?.padRollDivisions?.[pad] ?? sequence?.rollDivision;
}

/** Pads sounding on a global step: each pad loops at its own length. */
export function rackPadsAtStep(sequence: RackSequence, step: number): number[] {
  const pads = new Set<number>();
  for (const at of sequence.steps) for (const pad of at) pads.add(pad);
  return [...pads].filter((pad) =>
    sequence.steps[step % rackPadLength(sequence, pad)]?.includes(pad)).sort((a, b) => a - b);
}

function normalizeRackEuclid(value: unknown, padLength: (pad: number) => number): Record<number, EuclideanSettings> | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).flatMap(([pad, settings]) => {
    const index = Number(pad);
    const normalized = normalizeEuclidean(settings, padLength(index));
    return Number.isInteger(index) && index >= 0 && index < 512 && normalized
      ? [[index, normalized] as const] : [];
  });
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function isRackSequence(value: unknown): value is RackSequence {
  if (!isRecord(value) || !Array.isArray(value.steps)) return false;
  if (!(stepLengths as readonly number[]).includes(value.length as number)) return false;
  if (value.steps.length !== value.length) return false;
  if (value.padLengths !== undefined) {
    if (!isRecord(value.padLengths)) return false;
    const entries = Object.entries(value.padLengths);
    if (!entries.length || !entries.every(([pad, length]) =>
      Number.isInteger(Number(pad)) && Number(pad) >= 0 && Number(pad) < 512
      && (stepLengths as readonly number[]).includes(length as number)
      && length !== defaultStepLength)) return false;
    if (value.length !== Math.max(defaultStepLength,
      ...entries.map(([, length]) => length as number))) return false;
  }
  const padLength = (pad: number) => value.padLengths
    ? (value.padLengths as Record<number, number>)[pad] ?? defaultStepLength
    : value.length as number;
  if (value.djSync !== undefined && !isDjSync(value.djSync)) return false;
  if (value.clockRate !== undefined && !(isClockRate(value.clockRate) && value.clockRate !== 1)) return false;
  if (value.timing !== undefined && !isTiming(value.timing)) return false;
  if (value.groove !== undefined && !isGroove(value.groove, value.length as number)) return false;
  if (value.roll !== undefined && !isPianoRoll(value.roll, value.length as number)) return false;
  if (value.rollPads !== undefined && (!Array.isArray(value.rollPads) || !value.rollPads.length
    || !value.rollPads.every((pad) => typeof pad === "number" && Number.isInteger(pad)
      && pad >= 0 && pad < 512)
    || new Set(value.rollPads).size !== value.rollPads.length)) return false;
  if (value.rollDivision !== undefined && !isRollDivision(value.rollDivision)) return false;
  if (value.padRollDivisions !== undefined && (!isRecord(value.padRollDivisions)
    || !Object.entries(value.padRollDivisions).length
    || !Object.entries(value.padRollDivisions).every(([pad, division]) =>
      Number.isInteger(Number(pad)) && Number(pad) >= 0 && Number(pad) < 512
      && isRollDivision(division)))) return false;
  if (value.euclid !== undefined && (!isRecord(value.euclid)
    || !Object.entries(value.euclid).every(([pad, settings]) =>
      Number.isInteger(Number(pad)) && Number(pad) >= 0 && Number(pad) < 512
      && isEuclidean(settings, padLength(Number(pad)))))) return false;
  return value.steps.every((pads, step) => Array.isArray(pads)
    && pads.every((pad) => typeof pad === "number" && Number.isInteger(pad) && pad >= 0 && pad < 512
      && step < padLength(pad))
    && new Set(pads).size === pads.length);
}

export function emptyRackSequence(length = defaultStepLength): RackSequence {
  const normalized = normalizeStepLength(length);
  return { length: normalized, steps: Array.from({ length: normalized }, () => []) };
}

export function toggleRackStep(sequence: RackSequence | undefined, step: number, pad: number): RackSequence | undefined {
  const current = sequence ?? emptyRackSequence();
  const on = current.steps[step]?.includes(pad) ?? false;
  return setRackStep(sequence, step, pad, !on);
}

/**
 * Set one pad's cycle length, independently of every other pad.
 * Extending adds empty steps — the existing pattern is never tiled
 * into the new space; shortening drops only that pad's steps past
 * the new end. Other pads keep their own lengths and steps.
 */
export function resizeRackPadSequence(sequence: RackSequence | undefined, pad: number,
  length: number): RackSequence | undefined {
  const current = sequence ?? emptyRackSequence();
  const next = normalizeStepLength(length);
  if (pad < 0 || rackPadLength(current, pad) === next) return sequence;
  const padLengths: Record<number, number> = { ...current.padLengths };
  if (!current.padLengths && current.length !== defaultStepLength) {
    // First per-pad resize on a legacy shared-length groove: pads
    // with steps or a generator keep the old shared length.
    const present = new Set<number>([
      ...current.steps.flat(), ...Object.keys(current.euclid ?? {}).map(Number)]);
    for (const other of present) if (other !== pad) padLengths[other] = current.length;
  }
  if (next === defaultStepLength) delete padLengths[pad];
  else padLengths[pad] = next;
  const maxLength = Math.max(defaultStepLength, ...Object.values(padLengths));
  const steps = Array.from({ length: maxLength }, (_, step) =>
    (current.steps[step] ?? []).filter((entry) => entry !== pad || step < next));
  const euclid = current.euclid && Object.fromEntries(Object.entries(current.euclid)
    .map(([entry, settings]) => [entry, Number(entry) === pad
      ? normalizeEuclidean(settings, next) ?? settings : settings]));
  const groove = current.groove && normalizeGroove({ ...current.groove,
    offsets: Array.from({ length: maxLength }, (_, step) => current.groove!.offsets[step] ?? 0) },
    maxLength);
  // The roll is the same pattern: shortening a pad drops/clamps
  // its roll notes past the new end too.
  const roll = current.roll?.flatMap((note) => rackRollNotePad(note) !== pad ? [note]
    : note.step >= next ? []
    : [{ ...note, length: Math.min(note.length, next - note.step) }]);
  return normalizeRackSequence({ ...current, length: maxLength, steps, roll,
    padLengths: Object.keys(padLengths).length ? padLengths : undefined, euclid, groove });
}

/** Pads at/after `from` move one slot up (slice insert): groove follows. */
export function shiftRackSequencePads(sequence: RackSequence | undefined, from: number): RackSequence | undefined {
  if (!sequence) return sequence;
  const shift = (pad: number) => pad >= from ? pad + 1 : pad;
  const euclid = sequence.euclid && Object.fromEntries(
    Object.entries(sequence.euclid).map(([pad, settings]) => [shift(Number(pad)), settings]));
  const padLengths = sequence.padLengths && Object.fromEntries(
    Object.entries(sequence.padLengths).map(([pad, length]) => [shift(Number(pad)), length]));
  return normalizeRackSequence({ ...sequence,
    steps: sequence.steps.map((pads) => pads.map(shift)), euclid, padLengths,
    rollPads: sequence.rollPads?.map(shift),
    padRollDivisions: sequence.padRollDivisions && Object.fromEntries(
      Object.entries(sequence.padRollDivisions).map(([pad, division]) => [shift(Number(pad)), division])),
    roll: sequence.roll?.map((note) => ({ ...note, midi: rackRollNotePitch(note),
      pad: shift(rackRollNotePad(note)) })) });
}

/** Pad slots swapped (pad move): the groove follows the sounds. */
export function swapRackSequencePads(sequence: RackSequence | undefined, from: number, to: number): RackSequence | undefined {
  if (!sequence || from === to) return sequence;
  const swap = (pad: number) => pad === from ? to : pad === to ? from : pad;
  const euclid = sequence.euclid && Object.fromEntries(
    Object.entries(sequence.euclid).map(([pad, settings]) => [swap(Number(pad)), settings]));
  const padLengths = sequence.padLengths && Object.fromEntries(
    Object.entries(sequence.padLengths).map(([pad, length]) => [swap(Number(pad)), length]));
  return normalizeRackSequence({ ...sequence, euclid, padLengths,
    steps: sequence.steps.map((pads) => pads.map(swap)),
    rollPads: sequence.rollPads?.map(swap),
    padRollDivisions: sequence.padRollDivisions && Object.fromEntries(
      Object.entries(sequence.padRollDivisions).map(([pad, division]) => [swap(Number(pad)), division])),
    roll: sequence.roll?.map((note) => ({ ...note, midi: rackRollNotePitch(note),
      pad: swap(rackRollNotePad(note)) })) });
}

const lockPosition = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;

export function normalizeSequencerEffectRow(value: unknown, length: number): SequencerEffectRow | undefined {
  if (!isRecord(value) || !effectRowModes.includes(value.mode as EffectRowMode)) return undefined;
  const mode = value.mode as EffectRowMode;
  const parameter = typeof value.parameter === "string" && Object.hasOwn(parameterRegistry, value.parameter)
    ? value.parameter as ParameterId : undefined;
  const lockValue = lockPosition(value.lockValue);
  const rawLocks = Array.isArray(value.locks) ? value.locks : [];
  const locks = Array.from({ length }, (_, step) => lockPosition(rawLocks[step]));
  const sendSourceId = typeof value.sendSourceId === "string" && value.sendSourceId
    ? value.sendSourceId : undefined;
  return {
    mode,
    ...(mode === "send" && sendSourceId && { sendSourceId }),
    ...(parameter && { parameter }),
    ...(lockValue !== null && lockValue !== 75 && { lockValue }),
    ...(locks.some((lock) => lock !== null) && { locks }),
  };
}

export function isSequencerEffectRow(value: unknown, length: number): value is SequencerEffectRow {
  if (!isRecord(value) || !effectRowModes.includes(value.mode as EffectRowMode)) return false;
  if (value.parameter !== undefined
    && (typeof value.parameter !== "string" || !Object.hasOwn(parameterRegistry, value.parameter))) return false;
  if (value.lockValue !== undefined
    && (typeof value.lockValue !== "number" || !(value.lockValue >= 0 && value.lockValue <= 100))) return false;
  if (value.sendSourceId !== undefined
    && (typeof value.sendSourceId !== "string" || !value.sendSourceId)) return false;
  return value.locks === undefined || (Array.isArray(value.locks) && value.locks.length === length
    && value.locks.every((lock) => lock === null
      || (typeof lock === "number" && lock >= 0 && lock <= 100)));
}

export function normalizePianoRoll(value: unknown, length: number): PianoRollNote[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const notes = value.flatMap((entry): PianoRollNote[] => {
    if (!isRecord(entry)) return [];
    const step = typeof entry.step === "number" && Number.isInteger(entry.step) ? entry.step : -1;
    const midi = typeof entry.midi === "number" && Number.isInteger(entry.midi) ? entry.midi : -1;
    if (step < 0 || step >= length || midi < 0 || midi > 127) return [];
    const pad = typeof entry.pad === "number" && Number.isInteger(entry.pad)
      && entry.pad >= 0 && entry.pad < 512 ? entry.pad : undefined;
    const key = `${step}:${midi}:${pad ?? ""}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const noteLength = typeof entry.length === "number" && Number.isFinite(entry.length)
      ? Math.max(1, Math.min(length - step, Math.round(entry.length))) : 1;
    const velocity = typeof entry.velocity === "number" && Number.isFinite(entry.velocity)
      ? Math.max(0.05, Math.min(1, entry.velocity)) : undefined;
    return [{ step, midi, length: noteLength, ...(pad !== undefined && { pad }),
      ...(velocity !== undefined && velocity !== 1 && { velocity }) }];
  }).sort((a, b) => a.step - b.step || (a.pad ?? -1) - (b.pad ?? -1) || a.midi - b.midi)
    // Same pitch never overlaps itself (FL): an earlier note is
    // truncated where the next same-pitch note starts.
    .map((note, index, all) => {
      const next = all.slice(index + 1).find((other) =>
        other.midi === note.midi && other.pad === note.pad);
      return next && next.step < note.step + note.length
        ? { ...note, length: Math.max(1, next.step - note.step) } : note;
    }).slice(0, 512);
  return notes.length ? notes : undefined;
}
export function isPianoRoll(value: unknown, length: number): value is PianoRollNote[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 512
    && value.every((entry) => isRecord(entry)
      && typeof entry.step === "number" && Number.isInteger(entry.step) && entry.step >= 0 && entry.step < length
      && typeof entry.midi === "number" && Number.isInteger(entry.midi) && entry.midi >= 0 && entry.midi <= 127
      && typeof entry.length === "number" && Number.isInteger(entry.length) && entry.length >= 1
      && entry.step + entry.length <= length
      && (entry.pad === undefined || (typeof entry.pad === "number" && Number.isInteger(entry.pad)
        && entry.pad >= 0 && entry.pad < 512))
      && (entry.velocity === undefined || (typeof entry.velocity === "number" && entry.velocity >= 0.05 && entry.velocity <= 1)))
    && new Set(value.map((entry) => `${(entry as PianoRollNote).step}:${(entry as PianoRollNote).midi}:${(entry as PianoRollNote).pad ?? ""}`)).size === value.length;
}
/** Step view of a roll: a step is on exactly where a note starts
 * (FL-style — one pattern, two views). Held-over steps stay off
 * here and draw as ties. */
export function rollStepStarts(roll: PianoRollNote[] | undefined, length: number): boolean[] {
  const steps = Array.from({ length }, () => false);
  for (const note of roll ?? []) if (note.step < length) steps[note.step] = true;
  return steps;
}
/** Per-step velocity view of a roll (loudest note starting there). */
function rollStepVelocities(roll: PianoRollNote[] | undefined,
  length: number): (number | null)[] | undefined {
  const velocities = Array.from({ length }, () => null as number | null);
  for (const note of roll ?? []) {
    if (note.step >= length || note.velocity === undefined || note.velocity >= 1) continue;
    velocities[note.step] = Math.max(velocities[note.step] ?? 0, note.velocity);
  }
  return velocities.some((velocity) => velocity !== null) ? velocities : undefined;
}
/** Roll notes for a step pattern, keeping the pitch/length/velocity
 * of notes already starting on steps that stay on (Euclid/Invert). */
function rollForSteps(steps: boolean[], existing: PianoRollNote[] | undefined,
  baseMidi: number): PianoRollNote[] {
  const midi = existing?.[0]?.midi ?? baseMidi;
  return steps.flatMap((on, step) => {
    if (!on) return [];
    const kept = (existing ?? []).filter((note) => note.step === step);
    return kept.length ? kept : [{ step, midi, length: 1 }];
  });
}
/** Rack roll notes for groove steps: each pad's note at natural
 * pitch (C4), tagged with its pad. */
export function rackRollFromSteps(steps: number[][]): PianoRollNote[] {
  return steps.flatMap((pads, step) =>
    pads.map((pad) => ({ step, midi: 60, pad, length: 1 })));
}
/** Seed a roll from the row's on-steps at its note (or middle C),
 * carrying per-step velocity. A pad row seeds at C4 (the pad
 * as-is) tagged with its pad; a whole-rack row passes 36 + pad
 * for its pad columns. An empty row seeds an empty roll —
 * opening the editor never invents a note. */
export function seedPianoRoll(row: SequencerRow, baseMidi?: number): PianoRollNote[] {
  const midi = baseMidi ?? row.note ?? 60;
  return row.steps.flatMap((on, step) => on ? [{
    step, midi, length: 1, ...(row.pad !== undefined && { pad: row.pad }),
    ...(row.velocities?.[step] != null && { velocity: row.velocities[step]! }),
  }] : []);
}
/**
 * Replace a row's roll and mirror it into the steps, so both views
 * always show the same pattern. `roll: []` clears notes and steps
 * together; `roll: undefined` drops the roll view data only (the
 * synced steps stay and keep playing at the root/pad).
 */
export function updateSequencerRoll(settings: SequencerSettings, rowIndex: number,
  roll: PianoRollNote[] | undefined, division?: RollDivision): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row || row.effect) return settings;
  const length = sequencerRowLength(settings, row);
  const rollDivision = normalizeRollDivision(division ?? row.rollDivision);
  if (roll === undefined) {
    return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry
      : { ...entry, roll: undefined, rollDivision }) };
  }
  const pad = row.pad;
  const normalized = normalizePianoRoll(
    pad === undefined ? roll : roll
      .filter((note) => note.pad === undefined || note.pad === pad)
      .map((note) => note.pad !== undefined ? note
        : { ...note, pad, midi: note.midi === 36 + pad ? 60 : note.midi }), length);
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry
    : { ...entry, roll: normalized, rollDivision,
        steps: rollStepStarts(normalized, length),
        velocities: rollStepVelocities(normalized, length) }) };
}
/** Seed a rack roll from its groove steps, each pad inside its own
 * cycle (no tiling — pads loop at their own lengths in playback). */
export function seedRackRoll(sequence: RackSequence | undefined): PianoRollNote[] {
  if (!sequence) return [];
  return rackRollFromSteps(sequence.steps);
}
/** Seed one pad's own roll from just that pad's groove steps. */
export function seedRackPadRoll(sequence: RackSequence | undefined, pad: number): PianoRollNote[] {
  if (!sequence || pad < 0) return [];
  const length = rackPadLength(sequence, pad);
  return sequence.steps.flatMap((pads, step) =>
    step < length && pads.includes(pad) ? [{ step, midi: 60, pad, length: 1 }] : []);
}
/**
 * Replace one pad's own roll (and its division); that pad's groove
 * steps mirror its note starts, every other pad is untouched.
 * `roll: []` clears just this pad's notes and steps, keeping its
 * empty roll so painting a step recreates its note.
 */
export function updateRackPadRoll(sequence: RackSequence | undefined, pad: number,
  roll: PianoRollNote[], division?: RollDivision): RackSequence | undefined {
  const current = sequence ?? emptyRackSequence();
  if (pad < 0) return sequence;
  const length = rackPadLength(current, pad);
  const mine = normalizePianoRoll(
    roll.filter((note) => note.pad === undefined || note.pad === pad)
      .map((note) => note.pad !== undefined ? note
        : { ...note, pad, midi: note.midi === 36 + pad ? 60 : note.midi }), length) ?? [];
  const others = (current.roll ?? []).filter((note) => rackRollNotePad(note) !== pad);
  const nextDivision = normalizeRollDivision(division ?? rackPadRollDivision(current, pad));
  const padRollDivisions = { ...current.padRollDivisions };
  if (nextDivision) padRollDivisions[pad] = nextDivision;
  else delete padRollDivisions[pad];
  return normalizeRackSequence({ ...current,
    roll: [...others, ...mine],
    rollPads: [...new Set([...(current.rollPads ?? []), pad])],
    padRollDivisions: Object.keys(padRollDivisions).length ? padRollDivisions : undefined,
    // The legacy shared division now belongs to this pad alone.
    rollDivision: undefined });
}
/**
 * Replace the whole rack roll (legacy/shared entry point); groove
 * steps mirror its note starts (via normalize). `roll: []` clears
 * notes and steps together; `roll: undefined` drops the rolls
 * only, synced steps stay.
 */
export function updateRackRoll(sequence: RackSequence | undefined,
  roll: PianoRollNote[] | undefined, division?: RollDivision): RackSequence | undefined {
  const current = sequence ?? emptyRackSequence();
  const rollDivision = normalizeRollDivision(division ?? current.rollDivision);
  if (roll === undefined) {
    return normalizeRackSequence({ ...current, roll: undefined, rollPads: undefined,
      padRollDivisions: undefined, rollDivision });
  }
  const normalized = normalizePianoRoll(roll, current.length);
  return normalizeRackSequence({ ...current, roll: normalized, rollDivision,
    rollPads: normalized?.map(rackRollNotePad),
    padRollDivisions: undefined,
    ...(normalized ? {} : { steps: current.steps.map(() => []) }) });
}

export function normalizeSequencerSettings(value: unknown): SequencerSettings {
  if (!isRecord(value)) return { rows: [], length: defaultStepLength };
  const sharedLength = isRowStepLength(value.length) ? value.length : defaultStepLength;
  const rows = (Array.isArray(value.rows) ? value.rows : []).flatMap((row): SequencerRow[] => {
    if (!isRecord(row) || typeof row.cardId !== "string" || !row.cardId || !Array.isArray(row.steps)) return [];
    const length = isRowStepLength(row.length) ? row.length : sharedLength;
    const rawSteps = row.steps as unknown[];
    const effect = normalizeSequencerEffectRow(row.effect, length);
    const euclid = normalizeEuclidean(row.euclid, length);
    const rollDivision = normalizeRollDivision(row.rollDivision);
    const note = typeof row.note === "number" && Number.isInteger(row.note) && row.note >= 0 && row.note <= 127
      ? row.note : undefined;
    const pad = typeof row.pad === "number" && Number.isInteger(row.pad) && row.pad >= 0 && row.pad < 512
      ? row.pad : undefined;
    // A row targeting one drum pad has that pad's own pitch roll:
    // notes for other pads don't belong in it, and legacy notes
    // (pad stored as MIDI 36 + pad) become natural pitch C4.
    const roll = effect ? undefined : normalizePianoRoll(
      pad === undefined || !Array.isArray(row.roll) ? row.roll
        : row.roll.flatMap((entry) => {
            if (!isRecord(entry)) return [];
            if (entry.pad !== undefined && entry.pad !== pad) return [];
            return [{ ...entry, pad,
              midi: entry.pad === undefined && entry.midi === 36 + pad ? 60 : entry.midi }];
          }), length);
    const velocities = Array.isArray(row.velocities)
      ? Array.from({ length }, (_, step) => stepVelocity((row.velocities as unknown[])[step])) : undefined;
    const offsets = Array.isArray(row.offsets)
      ? Array.from({ length }, (_, step) => {
          const raw = (row.offsets as unknown[])[step];
          return typeof raw === "number" && Number.isFinite(raw)
            ? Math.max(-0.5, Math.min(0.5, raw)) : null;
        }) : undefined;
    const durations = Array.isArray(row.durations)
      ? Array.from({ length }, (_, step) => {
          const raw = (row.durations as unknown[])[step];
          return typeof raw === "number" && Number.isFinite(raw) && raw > 0
            ? Math.min(16, raw) : null;
        }) : undefined;
    const gates = Array.isArray(row.gates)
      ? Array.from({ length }, (_, step) => {
          const raw = (row.gates as unknown[])[step];
          return typeof raw === "number" && Number.isFinite(raw)
            ? Math.max(5, Math.min(100, Math.round(raw))) : null;
        }) : undefined;
    const chance = typeof row.chance === "number" && Number.isFinite(row.chance)
      ? Math.max(0, Math.min(100, Math.round(row.chance))) : undefined;
    const every = typeof row.every === "number" && Number.isFinite(row.every)
      ? Math.max(1, Math.min(8, Math.round(row.every))) : undefined;
    const seed = typeof row.seed === "number" && Number.isFinite(row.seed) && row.seed >= 1
      ? Math.min(9999, Math.round(row.seed)) : undefined;
    return [{
      cardId: row.cardId,
      length,
      // One pattern, two views: with a roll present the steps are
      // exactly its note starts (old unsynced files match up here).
      steps: roll ? rollStepStarts(roll, length)
        : Array.from({ length }, (_, step) => rawSteps[step] === true),
      ...(gates?.some((gate) => gate !== null && gate < 100) && { gates }),
      ...(chance !== undefined && chance < 100 && { chance }),
      ...(every !== undefined && every > 1 && { every }),
      ...(seed !== undefined && { seed }),
      ...((roll ? rollStepVelocities(roll, length) : velocities)
        ?.some((velocity) => velocity !== null)
        && { velocities: roll ? rollStepVelocities(roll, length) : velocities }),
      ...(offsets?.some((offset) => offset !== null && offset !== 0) && { offsets }),
      ...(durations?.some((duration) => duration !== null) && { durations }),
      ...(row.muted === true && { muted: true }),
      ...(row.solo === true && { solo: true }),
      ...(note !== undefined && pad === undefined && { note }),
      ...(pad !== undefined && { pad }),
      ...(effect && { effect }),
      ...(euclid && { euclid }),
      ...(roll && { roll }),
      ...(rollDivision && { rollDivision }),
    }];
  }).slice(0, maxSequencerRows);
  const djSync = normalizeDjSync(value.djSync);
  // Shared length is just the longest row cycle (groove/current-step
  // span); each row loops at its own length inside it.
  const length = rows.length ? Math.max(...rows.map((row) => row.length!)) : sharedLength;
  // Canonical form: a row at the shared (longest) length carries no
  // length of its own, so uniform sequencers save exactly as before.
  for (const row of rows) if (row.length === length) delete row.length;
  const groove = normalizeGroove(value.groove, length);
  const timing = normalizeTiming(value.timing);
  const clockRate = normalizeClockRate(value.clockRate);
  return { rows, length, ...(djSync && { djSync }), ...(clockRate && { clockRate }),
    ...(groove && { groove }), ...(timing && { timing }) };
}

export function isSequencerSettings(value: unknown): value is SequencerSettings {
  if (!isRecord(value) || !Array.isArray(value.rows)) return false;
  if (!isRowStepLength(value.length)) return false;
  if (value.rows.length > maxSequencerRows) return false;
  if (value.djSync !== undefined && !isDjSync(value.djSync)) return false;
  if (value.clockRate !== undefined && !(isClockRate(value.clockRate) && value.clockRate !== 1)) return false;
  if (value.groove !== undefined && !isGroove(value.groove, value.length as number)) return false;
  if (value.timing !== undefined && !isTiming(value.timing)) return false;
  return value.rows.every((row) => {
    if (!isRecord(row)) return false;
    const length = isRowStepLength(row.length) ? row.length
      : row.length === undefined ? value.length as number : -1;
    return typeof row.cardId === "string" && row.cardId.length > 0
    && Array.isArray(row.steps) && row.steps.length === length
    && row.steps.every((step) => typeof step === "boolean")
    && (row.muted === undefined || typeof row.muted === "boolean")
    && (row.solo === undefined || typeof row.solo === "boolean")
    && (row.chance === undefined || (typeof row.chance === "number" && row.chance >= 0 && row.chance < 100))
    && (row.every === undefined || (typeof row.every === "number" && Number.isInteger(row.every) && row.every >= 2 && row.every <= 8))
    && (row.seed === undefined || (typeof row.seed === "number" && Number.isInteger(row.seed) && row.seed >= 1 && row.seed <= 9999))
    && (row.gates === undefined || (Array.isArray(row.gates) && row.gates.length === length
      && row.gates.every((gate) => gate === null
        || (typeof gate === "number" && gate >= 5 && gate <= 100))))
    && (row.note === undefined || (typeof row.note === "number" && Number.isInteger(row.note) && row.note >= 0 && row.note <= 127))
    && (row.pad === undefined || (typeof row.pad === "number" && Number.isInteger(row.pad) && row.pad >= 0 && row.pad < 512))
    && !(row.note !== undefined && row.pad !== undefined)
    && (row.velocities === undefined || (Array.isArray(row.velocities) && row.velocities.length === length
      && row.velocities.every((velocity) => velocity === null
        || (typeof velocity === "number" && velocity >= 0.05 && velocity <= 1))))
    && (row.offsets === undefined || (Array.isArray(row.offsets) && row.offsets.length === length
      && row.offsets.every((offset) => offset === null
        || (typeof offset === "number" && offset >= -0.5 && offset <= 0.5))))
    && (row.durations === undefined || (Array.isArray(row.durations) && row.durations.length === length
      && row.durations.every((duration) => duration === null
        || (typeof duration === "number" && duration > 0 && duration <= 16))))
    && (row.effect === undefined || isSequencerEffectRow(row.effect, length))
    && (row.euclid === undefined || isEuclidean(row.euclid, length))
    && (row.roll === undefined || isPianoRoll(row.roll, length))
    && (row.rollDivision === undefined || isRollDivision(row.rollDivision));
  });
}

export function addSequencerRow(settings: SequencerSettings, cardId: string, effect?: SequencerEffectRow): SequencerSettings {
  // Same card may appear in several rows; each row keeps its own
  // steps/mute, so one rack/instrument can be chopped several ways.
  if (!cardId || settings.rows.length >= maxSequencerRows) return settings;
  return { ...settings, rows: [...settings.rows, {
    cardId,
    length: settings.length,
    // New rows start on the beat so adding one is audible immediately.
    steps: Array.from({ length: settings.length }, (_, step) => step % 4 === 0),
    ...(effect && { effect }),
  }] };
}

/** Independent copy of a row, inserted right after it. */
export function duplicateSequencerRow(settings: SequencerSettings, rowIndex: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row || settings.rows.length >= maxSequencerRows) return settings;
  const copy = structuredClone(row);
  return { ...settings, rows: [...settings.rows.slice(0, rowIndex + 1), copy,
    ...settings.rows.slice(rowIndex + 1)] };
}

export function removeSequencerRow(settings: SequencerSettings, rowIndex: number): SequencerSettings {
  if (!settings.rows[rowIndex]) return settings;
  return { ...settings, rows: settings.rows.filter((_, index) => index !== rowIndex) };
}

export function toggleSequencerStep(settings: SequencerSettings, rowIndex: number, step: number,
  baseMidi?: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row || step < 0 || step >= sequencerRowLength(settings, row)) return settings;
  return setSequencerStep(settings, rowIndex, step, !row.steps[step], baseMidi);
}

/** Mode/parameter/paint-value edits for an effect row; steps and locks stay. */
export function updateSequencerEffectRow(settings: SequencerSettings, rowIndex: number,
  update: Partial<SequencerEffectRow>): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row?.effect) return settings;
  const effect = normalizeSequencerEffectRow({ ...row.effect, ...update }, sequencerRowLength(settings, row));
  if (!effect || JSON.stringify(effect) === JSON.stringify(row.effect)) return settings;
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry
    : { ...entry, effect }) };
}

export function toggleSequencerRowMuted(settings: SequencerSettings, rowIndex: number): SequencerSettings {
  if (!settings.rows[rowIndex]) return settings;
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry
    : { ...entry, muted: entry.muted ? undefined : true }) };
}

export function toggleSequencerRowSolo(settings: SequencerSettings, rowIndex: number): SequencerSettings {
  if (!settings.rows[rowIndex]) return settings;
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry
    : { ...entry, solo: entry.solo ? undefined : true }) };
}

/** Chance/Every/Seed knobs for a row (defaults clear the field). */
export function updateSequencerRowControl(settings: SequencerSettings, rowIndex: number,
  control: "chance" | "every" | "seed", value: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row) return settings;
  const next = { ...row };
  if (control === "chance") {
    const v = Math.max(0, Math.min(100, Math.round(value)));
    if (v < 100) next.chance = v; else delete next.chance;
  } else if (control === "every") {
    const v = Math.max(1, Math.min(8, Math.round(value)));
    if (v > 1) next.every = v; else delete next.every;
  } else {
    const v = Math.max(0, Math.min(9999, Math.round(value)));
    if (v >= 1) next.seed = v; else delete next.seed;
  }
  if (JSON.stringify(next) === JSON.stringify(row)) return settings;
  return { ...settings, rows: settings.rows.map((entry, index) => index === rowIndex ? next : entry) };
}

/** Visible per-step velocity (0..1) / gate (%): null clears to full. */
export function setSequencerStepMeta(settings: SequencerSettings, rowIndex: number, step: number,
  meta: { velocity?: number | null; gate?: number | null }): SequencerSettings {
  const row = settings.rows[rowIndex];
  const length = row ? sequencerRowLength(settings, row) : 0;
  if (!row || step < 0 || step >= length) return settings;
  const velocity = meta.velocity === undefined || meta.velocity === null || meta.velocity >= 1
    ? undefined : Math.max(0.05, Math.min(1, meta.velocity));
  const patch = <T,>(values: (T | null)[] | undefined, value: T | null) => {
    const next = Array.from({ length }, (_, at) => at === step ? value : values?.[at] ?? null);
    return next.some((entry) => entry !== null) ? next : undefined;
  };
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry : {
    ...entry,
    // Velocity is the same note in both views: the step slider and
    // the roll Vel slider write the same value.
    ...(meta.velocity !== undefined && entry.roll && { roll: entry.roll.map((note) =>
      note.step !== step ? note : { ...note, velocity }) }),
    ...(meta.velocity !== undefined && { velocities: patch(entry.velocities, velocity ?? null) }),
    ...(meta.gate !== undefined && { gates: patch(entry.gates,
      meta.gate === null || meta.gate >= 100 ? null
        : Math.max(5, Math.min(100, Math.round(meta.gate)))) }),
  }) };
}

const rotate = <T,>(values: T[] | undefined, by: number): T[] | undefined => {
  if (!values?.length) return values;
  const shift = ((by % values.length) + values.length) % values.length;
  return values.map((_, at) => values[(at - shift + values.length) % values.length]);
};

/** Shift a row's pattern (steps + feel + locks + roll) by one step. */
export function rotateSequencerRow(settings: SequencerSettings, rowIndex: number,
  direction: -1 | 1): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row) return settings;
  const length = sequencerRowLength(settings, row);
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry : {
    ...entry,
    steps: rotate(entry.steps, direction)!,
    velocities: rotate(entry.velocities, direction),
    offsets: rotate(entry.offsets, direction),
    durations: rotate(entry.durations, direction),
    gates: rotate(entry.gates, direction),
    ...(entry.effect && { effect: { ...entry.effect, locks: rotate(entry.effect.locks, direction) } }),
    ...(entry.roll && { roll: entry.roll.map((note) => ({
      ...note, step: (note.step + direction + length) % length,
      length: Math.min(note.length, length - ((note.step + direction + length) % length)) })) }),
  }) };
}

/** Empty a row's steps (and roll/locks/feel); the row itself stays. */
export function clearSequencerRow(settings: SequencerSettings, rowIndex: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row) return settings;
  const length = sequencerRowLength(settings, row);
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry : {
    ...entry, steps: Array.from({ length }, () => false), roll: undefined,
    velocities: undefined, offsets: undefined, durations: undefined, gates: undefined,
    ...(entry.effect && { effect: { ...entry.effect,
      locks: entry.effect.locks?.map(() => null) } }),
  }) };
}

/** Flip every step; locks paint onto the new on-steps. */
export function invertSequencerRow(settings: SequencerSettings, rowIndex: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row) return settings;
  const steps = row.steps.map((on) => !on);
  const paint = row.effect?.lockValue ?? 75;
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry : {
    ...entry, steps,
    ...(entry.roll && { roll: rollForSteps(steps, entry.roll,
      entry.note ?? 60) }),
    ...(entry.effect?.mode === "lock" && { effect: { ...entry.effect,
      locks: steps.map((on) => on ? paint : null) } }),
  }) };
}

/**
 * Set one row's cycle length, independently of every other row.
 * Extending adds empty steps (never tiled); shortening drops only
 * that row's tail. Other rows keep their lengths and steps.
 */
export function resizeSequencerRow(settings: SequencerSettings, rowIndex: number,
  length: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  const next = normalizeRowStepLength(length);
  if (!row || sequencerRowLength(settings, row) === next) return settings;
  const rows = settings.rows.map((entry, index) => {
    const entryLength = sequencerRowLength(settings, entry);
    if (index !== rowIndex) return { ...entry, length: entryLength };
    const extend = <T,>(values: T[] | undefined, empty: T) => values
      ? Array.from({ length: next }, (_, step) => values[step] ?? empty) : undefined;
    return {
      ...entry,
      length: next,
      steps: extend(entry.steps, false)!,
      ...(entry.velocities && { velocities: extend(entry.velocities, null) }),
      ...(entry.offsets && { offsets: extend(entry.offsets, null) }),
      ...(entry.durations && { durations: extend(entry.durations, null) }),
      ...(entry.gates && { gates: extend(entry.gates, null) }),
      ...(entry.effect && { effect: normalizeSequencerEffectRow({
        ...entry.effect, locks: extend(entry.effect.locks, null),
      }, next) }),
      ...(entry.euclid && { euclid: normalizeEuclidean(entry.euclid, next) }),
      ...(entry.roll && { roll: normalizePianoRoll(entry.roll, next) }),
    };
  });
  const shared = Math.max(...rows.map((entry) => entry.length!));
  const resized = { ...settings, rows, length: shared,
    ...(settings.groove && { groove: normalizeGroove({ ...settings.groove,
      offsets: Array.from({ length: shared }, (_, step) =>
        settings.groove!.offsets[step % settings.length] ?? 0) }, shared) }) };
  // A generator-owned row refills at its new length, so "5 over 24"
  // is what actually plays instead of the old 16-step hits.
  if (rows[rowIndex].euclid) return fillSequencerRowEuclidean(resized, rowIndex);
  return resized;
}

export function resizeSequencer(settings: SequencerSettings, length: number): SequencerSettings {
  const next = normalizeRowStepLength(length);
  if (next === settings.length
    && settings.rows.every((row) => sequencerRowLength(settings, row) === next)) return settings;
  return {
    ...settings,
    length: next,
    ...(settings.groove && { groove: normalizeGroove({ ...settings.groove,
      offsets: Array.from({ length: next }, (_, step) =>
        settings.groove!.offsets[step % settings.length] ?? 0) }, next) }),
    rows: settings.rows.map((row) => {
      const rowLength = sequencerRowLength(settings, row);
      return {
      ...row,
      length: next,
      steps: Array.from({ length: next }, (_, step) => row.steps[step % rowLength] ?? false),
      ...(row.velocities && { velocities: Array.from({ length: next }, (_, step) =>
        row.velocities![step % rowLength] ?? null) }),
      ...(row.offsets && { offsets: Array.from({ length: next }, (_, step) =>
        row.offsets![step % rowLength] ?? null) }),
      ...(row.durations && { durations: Array.from({ length: next }, (_, step) =>
        row.durations![step % rowLength] ?? null) }),
      ...(row.gates && { gates: Array.from({ length: next }, (_, step) =>
        row.gates![step % rowLength] ?? null) }),
      ...(row.effect && { effect: normalizeSequencerEffectRow({
        ...row.effect,
        locks: Array.from({ length: next }, (_, step) => row.effect?.locks?.[step % rowLength] ?? null),
      }, next) }),
      ...(row.euclid && { euclid: normalizeEuclidean(row.euclid, next) }),
      // Roll tiles/truncates with the steps it mirrors.
      ...(row.roll && { roll: normalizePianoRoll(
        Array.from({ length: Math.ceil(next / rowLength) }, (_, cycle) =>
          row.roll!.map((note) => ({ ...note, step: note.step + cycle * rowLength })))
          .flat().filter((note) => note.step < next), next) }),
      };
    }),
  };
}

export function setRackStep(sequence: RackSequence | undefined, step: number, pad: number, on: boolean): RackSequence | undefined {
  const current = sequence ?? emptyRackSequence();
  if (step < 0 || step >= rackPadLength(current, pad) || pad < 0) return sequence;
  const owned = rackPadHasRoll(current, pad);
  const hasNote = current.roll?.some((note) => note.step === step && rackRollNotePad(note) === pad);
  if (current.steps[step]?.includes(pad) === on && (!owned || hasNote === on)) {
    return sequence;
  }
  const steps = current.steps.map((pads, index) => index !== step ? pads
    : on ? [...new Set([...pads, pad])].sort((a, b) => a - b)
    : pads.filter((entry) => entry !== pad));
  // Painting a step paints the same note in that pad's own roll
  // (and back); a pad without a roll just paints its step.
  const roll = !owned ? current.roll
    : on ? (hasNote ? current.roll : [...(current.roll ?? []), { step, midi: 60, pad, length: 1 }])
    : (current.roll ?? []).filter((note) => !(note.step === step && rackRollNotePad(note) === pad));
  return normalizeRackSequence({ ...current, steps, roll });
}

export function setSequencerStep(settings: SequencerSettings, rowIndex: number, step: number, on: boolean,
  baseMidi?: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row || step < 0 || step >= sequencerRowLength(settings, row)) return settings;
  // Lock rows paint the current lock value onto on-steps and clear it
  // from off-steps, so drag-paint writes per-step values in one pass.
  const locking = row.effect?.mode === "lock";
  const lockAt = row.effect?.locks?.[step] ?? null;
  const paint = row.effect?.lockValue ?? 75;
  const hasNote = row.roll?.some((note) => note.step === step);
  if (row.steps[step] === on && (!row.roll?.length || hasNote === on)
    && (!locking || (on ? lockAt === paint : lockAt === null))) return settings;
  return { ...settings, rows: settings.rows.map((entry, index) => {
    if (index !== rowIndex) return entry;
    const steps = entry.steps.map((was, at) => at === step ? on : was);
    // Painting a captured step off drops its hidden velocity/offset/
    // duration, so painting it back on doesn't resurrect them.
    const clearAt = <T,>(values: T[] | undefined) => !on && values
      ? values.map((value, at) => at === step ? null : value) as T[] : values;
    const meta = { velocities: clearAt(entry.velocities),
      offsets: clearAt(entry.offsets), durations: clearAt(entry.durations) };
    // Painting a step paints the same note in the roll: on adds a
    // root/pad note (unless one already starts there), off removes
    // every note starting there. The views never disagree.
    const roll = !entry.roll?.length ? entry.roll
      : on ? (entry.roll.some((note) => note.step === step) ? entry.roll
          : [...entry.roll, { step, length: 1,
              midi: baseMidi ?? entry.note ?? 60,
              ...(entry.pad !== undefined && { pad: entry.pad }),
              ...(entry.velocities?.[step] != null && { velocity: entry.velocities[step]! }) }])
      : entry.roll.filter((note) => note.step !== step);
    if (!locking || !entry.effect) {
      return { ...entry, steps, ...meta, ...(entry.roll && { roll: roll?.length ? roll : undefined }) };
    }
    const locks = Array.from({ length: sequencerRowLength(settings, entry) }, (_, at) =>
      at === step ? (on ? paint : null) : entry.effect?.locks?.[at] ?? null);
    return { ...entry, steps, ...meta, effect: normalizeSequencerEffectRow({ ...entry.effect, locks }, sequencerRowLength(settings, entry)) };
  }) };
}

/**
 * Store Euclidean settings on a row. Once a row is generator-owned
 * (settings already present), tweaking hits/rotation/probability/seed
 * refills live; the first Fill is what opts a hand-painted row in.
 */
export function updateSequencerEuclid(settings: SequencerSettings, rowIndex: number,
  update: Partial<EuclideanSettings>): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row) return settings;
  const euclid = normalizeEuclidean({ ...row.euclid, ...update }, sequencerRowLength(settings, row));
  if (!euclid) return settings;
  const next: SequencerSettings = { ...settings, rows: settings.rows.map((entry, index) =>
    index !== rowIndex ? entry : { ...entry, euclid }) };
  return row.euclid ? fillSequencerRowEuclidean(next, rowIndex) : next;
}

/** Fill a row's steps from its Euclidean settings (lock rows paint locks). */
export function fillSequencerRowEuclidean(settings: SequencerSettings, rowIndex: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row?.euclid) return settings;
  const steps = euclideanSteps(row.euclid, sequencerRowLength(settings, row));
  const locking = row.effect?.mode === "lock";
  const paint = row.effect?.lockValue ?? 75;
  return { ...settings, rows: settings.rows.map((entry, index) => {
    if (index !== rowIndex) return entry;
    const cleared = { velocities: undefined, offsets: undefined, durations: undefined };
    if (!locking || !entry.effect) {
      // Euclid fills the same pattern the roll shows.
      return { ...entry, steps, ...cleared,
        ...(entry.roll && { roll: rollForSteps(steps, entry.roll,
          entry.note ?? 60) }) };
    }
    const locks = steps.map((on) => on ? paint : null);
    return { ...entry, steps, ...cleared, effect: normalizeSequencerEffectRow({ ...entry.effect, locks }, sequencerRowLength(settings, entry)) };
  }) };
}

/** Store Euclidean settings for one rack pad; live-refill once owned. */
export function updateRackEuclid(sequence: RackSequence | undefined, pad: number,
  update: Partial<EuclideanSettings>): RackSequence | undefined {
  const current = sequence ?? emptyRackSequence();
  if (pad < 0) return sequence;
  const euclid = normalizeEuclidean({ ...current.euclid?.[pad], ...update }, rackPadLength(current, pad));
  if (!euclid) return sequence;
  const next = normalizeRackSequence({
    ...current, euclid: { ...current.euclid, [pad]: euclid },
  }) ?? { ...current, euclid: { ...current.euclid, [pad]: euclid } };
  return current.euclid?.[pad] ? fillRackPadEuclidean(next, pad) : next;
}

/** Fill one pad's groove steps from its Euclidean settings; other pads stay. */
export function fillRackPadEuclidean(sequence: RackSequence | undefined, pad: number): RackSequence | undefined {
  const settings = sequence?.euclid?.[pad];
  if (!sequence || !settings) return sequence;
  const pattern = euclideanSteps(settings, rackPadLength(sequence, pad));
  const steps = sequence.steps.map((pads, step) => pattern[step]
    ? [...new Set([...pads, pad])].sort((a, b) => a - b)
    : pads.filter((entry) => entry !== pad));
  // Euclid fills the same pattern this pad's roll shows (keeping
  // length/velocity where a hit stays); other pads are untouched,
  // and a pad without a roll just gets its steps filled.
  const roll = !rackPadHasRoll(sequence, pad) ? sequence.roll : [
    ...(sequence.roll ?? []).filter((note) => rackRollNotePad(note) !== pad),
    ...pattern.flatMap((on, step) => {
      if (!on) return [];
      const kept = sequence.roll?.find((note) => note.step === step && rackRollNotePad(note) === pad);
      return [kept ? { ...kept, midi: rackRollNotePitch(kept), pad } : { step, midi: 60, pad, length: 1 }];
    }),
  ];
  return normalizeRackSequence({ ...sequence, steps, roll });
}
