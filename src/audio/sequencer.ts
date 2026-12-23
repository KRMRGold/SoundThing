// Step sequencing (S4 hybrid): a drum rack owns a groove (steps trigger
// pads, pads stay playable live over it) and a Sequencer card is an
// FL-style channel rack whose rows trigger racks/instruments. Pattern
// cards stay the DJ/multilooper launcher; this is the step layer.
// Steps are 16th notes on the master BPM clock.
import { isDjSync, normalizeDjSync, type DjSync } from "./tempo";
import { parameterRegistry, type ParameterId } from "./modulation";
import {
  euclideanSteps, isEuclidean, normalizeEuclidean, type EuclideanSettings,
} from "./euclidean";
export type { EuclideanSettings };
export type EffectRowMode = "gate" | "toggle" | "lock" | "send";
export const effectRowModes: readonly EffectRowMode[] = ["gate", "toggle", "lock", "send"];
export type { DjSync };

export const stepLengths = [4, 8, 12, 16, 24, 32, 48, 64] as const;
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
  /** Euclidean generator settings per pad, kept for re-fill/live tweak. */
  euclid?: Record<number, EuclideanSettings>;
  groove?: GrooveSettings;
  timing?: TimingSettings;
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
export const defaultTiming: TimingSettings = { tightness: 0, swing: 0 };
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
export type PianoRollNote = { step: number; midi: number; length: number; velocity?: number };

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
  /** Captured-event rows: trigger this MIDI note (instrument/Synth/
   * Resonator) or this pad (drum rack) instead of root/groove. */
  note?: number;
  pad?: number;
  effect?: SequencerEffectRow;
  /** Top-down piano roll; when present it replaces step triggering
   * for this row (steps stay stored for returning to step view). */
  roll?: PianoRollNote[];
  /** Euclidean generator settings for this row, kept for re-fill. */
  euclid?: EuclideanSettings;
};

export type SequencerSettings = {
  rows: SequencerRow[];
  length: number;
  djSync?: DjSync;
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

export const defaultSequencerSettings: SequencerSettings = { rows: [], length: defaultStepLength };

/** One row's cycle length: its own when set, else the shared length. */
/** Absolute step counter wrap: 192 is the LCM of every step length,
 * so polymeter rows (24 against 16, say) keep their phase forever
 * instead of jumping when the longest row wraps. */
export const sequencerStepCycle = 192;
export function advanceSequencerStep(step: number): number {
  return (step + 1) % sequencerStepCycle;
}

export function sequencerRowLength(settings: SequencerSettings, row: SequencerRow): number {
  return row.length && (stepLengths as readonly number[]).includes(row.length)
    ? row.length : settings.length;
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
  const padLengths = normalizeRackPadLengths(value.padLengths);
  const length = padLengths
    ? Math.max(defaultStepLength, ...Object.values(padLengths))
    : normalizeStepLength(value.length);
  const padLength = (pad: number) => padLengths ? padLengths[pad] ?? defaultStepLength : length;
  const rawSteps = value.steps as unknown[];
  const steps = Array.from({ length }, (_, step) => {
    const pads = rawSteps[step];
    if (!Array.isArray(pads)) return [];
    return [...new Set(pads.filter((pad): pad is number =>
      typeof pad === "number" && Number.isInteger(pad) && pad >= 0 && pad < 512
      && step < padLength(pad)))].sort((a, b) => a - b);
  });
  const djSync = normalizeDjSync(value.djSync);
  const euclid = normalizeRackEuclid(value.euclid, padLength);
  const groove = normalizeGroove(value.groove, length);
  const timing = normalizeTiming(value.timing);
  // An empty groove is no groove (unless DJ sync is armed on it, a
  // non-default length was chosen, or a pad length was set — those
  // choices must survive painting every step off).
  return steps.some((pads) => pads.length) || djSync || euclid || groove || timing
    || length !== defaultStepLength || padLengths
    ? { length, steps, ...(padLengths && { padLengths }), ...(djSync && { djSync }),
      ...(euclid && { euclid }), ...(groove && { groove }), ...(timing && { timing }) } : undefined;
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
  if (value.timing !== undefined && !isTiming(value.timing)) return false;
  if (value.groove !== undefined && !isGroove(value.groove, value.length as number)) return false;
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
  if (step < 0 || step >= rackPadLength(current, pad) || pad < 0) return sequence;
  const steps = current.steps.map((pads, index) => index !== step ? pads
    : pads.includes(pad) ? pads.filter((entry) => entry !== pad) : [...pads, pad].sort((a, b) => a - b));
  return normalizeRackSequence({ ...current, steps });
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
  return normalizeRackSequence({ ...current, length: maxLength, steps,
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
    steps: sequence.steps.map((pads) => pads.map(shift)), euclid, padLengths });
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
    steps: sequence.steps.map((pads) => pads.map(swap)) });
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
    const key = `${step}:${midi}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const noteLength = typeof entry.length === "number" && Number.isFinite(entry.length)
      ? Math.max(1, Math.min(length - step, Math.round(entry.length))) : 1;
    const velocity = typeof entry.velocity === "number" && Number.isFinite(entry.velocity)
      ? Math.max(0.05, Math.min(1, entry.velocity)) : undefined;
    return [{ step, midi, length: noteLength, ...(velocity !== undefined && velocity !== 1 && { velocity }) }];
  }).sort((a, b) => a.step - b.step || a.midi - b.midi).slice(0, 512);
  return notes.length ? notes : undefined;
}
export function isPianoRoll(value: unknown, length: number): value is PianoRollNote[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 512
    && value.every((entry) => isRecord(entry)
      && typeof entry.step === "number" && Number.isInteger(entry.step) && entry.step >= 0 && entry.step < length
      && typeof entry.midi === "number" && Number.isInteger(entry.midi) && entry.midi >= 0 && entry.midi <= 127
      && typeof entry.length === "number" && Number.isInteger(entry.length) && entry.length >= 1
      && entry.step + entry.length <= length
      && (entry.velocity === undefined || (typeof entry.velocity === "number" && entry.velocity >= 0.05 && entry.velocity <= 1)))
    && new Set(value.map((entry) => `${(entry as PianoRollNote).step}:${(entry as PianoRollNote).midi}`)).size === value.length;
}
/** Seed a roll from the row's on-steps at its note (or middle C).
 * Drum-rack rows pass 36 + pad: roll columns are pads there. */
export function seedPianoRoll(row: SequencerRow, baseMidi?: number): PianoRollNote[] {
  const midi = baseMidi ?? row.note ?? 60;
  const notes = row.steps.flatMap((on, step) => on ? [{ step, midi, length: 1 }] : []);
  return notes.length ? notes : [{ step: 0, midi, length: 1 }];
}
export function updateSequencerRoll(settings: SequencerSettings, rowIndex: number,
  roll: PianoRollNote[] | undefined): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row) return settings;
  const normalized = roll ? normalizePianoRoll(roll, sequencerRowLength(settings, row)) : undefined;
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry
    : { ...entry, roll: normalized }) };
}

export function normalizeSequencerSettings(value: unknown): SequencerSettings {
  if (!isRecord(value)) return { rows: [], length: defaultStepLength };
  const sharedLength = normalizeStepLength(value.length);
  const rows = (Array.isArray(value.rows) ? value.rows : []).flatMap((row): SequencerRow[] => {
    if (!isRecord(row) || typeof row.cardId !== "string" || !row.cardId || !Array.isArray(row.steps)) return [];
    const length = typeof row.length === "number"
      && (stepLengths as readonly number[]).includes(row.length) ? row.length : sharedLength;
    const rawSteps = row.steps as unknown[];
    const effect = normalizeSequencerEffectRow(row.effect, length);
    const euclid = normalizeEuclidean(row.euclid, length);
    const roll = normalizePianoRoll(row.roll, length);
    const note = typeof row.note === "number" && Number.isInteger(row.note) && row.note >= 0 && row.note <= 127
      ? row.note : undefined;
    const pad = typeof row.pad === "number" && Number.isInteger(row.pad) && row.pad >= 0 && row.pad < 512
      ? row.pad : undefined;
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
    return [{
      cardId: row.cardId,
      length,
      steps: Array.from({ length }, (_, step) => rawSteps[step] === true),
      ...(velocities?.some((velocity) => velocity !== null) && { velocities }),
      ...(offsets?.some((offset) => offset !== null && offset !== 0) && { offsets }),
      ...(durations?.some((duration) => duration !== null) && { durations }),
      ...(row.muted === true && { muted: true }),
      ...(note !== undefined && pad === undefined && { note }),
      ...(pad !== undefined && { pad }),
      ...(effect && { effect }),
      ...(euclid && { euclid }),
      ...(roll && { roll }),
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
  return { rows, length, ...(djSync && { djSync }), ...(groove && { groove }), ...(timing && { timing }) };
}

export function isSequencerSettings(value: unknown): value is SequencerSettings {
  if (!isRecord(value) || !Array.isArray(value.rows)) return false;
  if (!(stepLengths as readonly number[]).includes(value.length as number)) return false;
  if (value.rows.length > maxSequencerRows) return false;
  if (value.djSync !== undefined && !isDjSync(value.djSync)) return false;
  if (value.groove !== undefined && !isGroove(value.groove, value.length as number)) return false;
  if (value.timing !== undefined && !isTiming(value.timing)) return false;
  return value.rows.every((row) => {
    if (!isRecord(row)) return false;
    const length = typeof row.length === "number"
      && (stepLengths as readonly number[]).includes(row.length) ? row.length
      : row.length === undefined ? value.length as number : -1;
    return typeof row.cardId === "string" && row.cardId.length > 0
    && Array.isArray(row.steps) && row.steps.length === length
    && row.steps.every((step) => typeof step === "boolean")
    && (row.muted === undefined || typeof row.muted === "boolean")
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
    && (row.roll === undefined || isPianoRoll(row.roll, length));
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

export function toggleSequencerStep(settings: SequencerSettings, rowIndex: number, step: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row || step < 0 || step >= sequencerRowLength(settings, row)) return settings;
  return setSequencerStep(settings, rowIndex, step, !row.steps[step]);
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

/**
 * Set one row's cycle length, independently of every other row.
 * Extending adds empty steps (never tiled); shortening drops only
 * that row's tail. Other rows keep their lengths and steps.
 */
export function resizeSequencerRow(settings: SequencerSettings, rowIndex: number,
  length: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  const next = normalizeStepLength(length);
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
  const next = normalizeStepLength(length);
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
      ...(row.effect && { effect: normalizeSequencerEffectRow({
        ...row.effect,
        locks: Array.from({ length: next }, (_, step) => row.effect?.locks?.[step % rowLength] ?? null),
      }, next) }),
      ...(row.euclid && { euclid: normalizeEuclidean(row.euclid, next) }),
      ...(row.roll && { roll: normalizePianoRoll(row.roll.map((note) => ({
        ...note, step: note.step % next })), next) }),
      };
    }),
  };
}

export function setRackStep(sequence: RackSequence | undefined, step: number, pad: number, on: boolean): RackSequence | undefined {
  const current = sequence ?? emptyRackSequence();
  if (step < 0 || step >= rackPadLength(current, pad) || pad < 0) return sequence;
  if (current.steps[step]?.includes(pad) === on) return sequence;
  return toggleRackStep(sequence, step, pad);
}

export function setSequencerStep(settings: SequencerSettings, rowIndex: number, step: number, on: boolean): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row || step < 0 || step >= sequencerRowLength(settings, row)) return settings;
  // Lock rows paint the current lock value onto on-steps and clear it
  // from off-steps, so drag-paint writes per-step values in one pass.
  const locking = row.effect?.mode === "lock";
  const lockAt = row.effect?.locks?.[step] ?? null;
  const paint = row.effect?.lockValue ?? 75;
  if (row.steps[step] === on && (!locking || (on ? lockAt === paint : lockAt === null))) return settings;
  return { ...settings, rows: settings.rows.map((entry, index) => {
    if (index !== rowIndex) return entry;
    const steps = entry.steps.map((was, at) => at === step ? on : was);
    // Painting a captured step off drops its hidden velocity/offset/
    // duration, so painting it back on doesn't resurrect them.
    const clearAt = <T,>(values: T[] | undefined) => !on && values
      ? values.map((value, at) => at === step ? null : value) as T[] : values;
    const meta = { velocities: clearAt(entry.velocities),
      offsets: clearAt(entry.offsets), durations: clearAt(entry.durations) };
    if (!locking || !entry.effect) return { ...entry, steps, ...meta };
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
    if (!locking || !entry.effect) return { ...entry, steps, ...cleared };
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
  return normalizeRackSequence({ ...sequence, steps });
}
