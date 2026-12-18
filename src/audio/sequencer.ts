// Step sequencing (S4 hybrid): a drum rack owns a groove (steps trigger
// pads, pads stay playable live over it) and a Sequencer card is an
// FL-style channel rack whose rows trigger racks/instruments. Pattern
// cards stay the DJ/multilooper launcher; this is the step layer.
// Steps are 16th notes on the master BPM clock.
import { isDjSync, normalizeDjSync, type DjSync } from "./tempo";
export type { DjSync };

export const stepLengths = [4, 8, 12, 16, 24, 32, 48, 64] as const;
export const defaultStepLength = 16;
export const maxSequencerRows = 16;

/** Rack-owned groove: steps[step] = pad indices triggered on that step. */
export type RackSequence = {
  length: number;
  steps: number[][];
  djSync?: DjSync;
};

export type SequencerRow = {
  cardId: string;
  steps: boolean[];
  muted?: boolean;
};

export type SequencerSettings = {
  rows: SequencerRow[];
  length: number;
  djSync?: DjSync;
};

export const defaultSequencerSettings: SequencerSettings = { rows: [], length: defaultStepLength };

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
  const length = normalizeStepLength(value.length);
  const rawSteps = value.steps as unknown[];
  const steps = Array.from({ length }, (_, step) => {
    const pads = rawSteps[step];
    if (!Array.isArray(pads)) return [];
    return [...new Set(pads.filter((pad): pad is number =>
      typeof pad === "number" && Number.isInteger(pad) && pad >= 0 && pad < 512))].sort((a, b) => a - b);
  });
  const djSync = normalizeDjSync(value.djSync);
  // An empty groove is no groove (unless DJ sync is armed on it, or a
  // non-default length was chosen — that choice must survive painting
  // every step off).
  return steps.some((pads) => pads.length) || djSync || length !== defaultStepLength
    ? { length, steps, ...(djSync && { djSync }) } : undefined;
}

export function isRackSequence(value: unknown): value is RackSequence {
  if (!isRecord(value) || !Array.isArray(value.steps)) return false;
  if (!(stepLengths as readonly number[]).includes(value.length as number)) return false;
  if (value.steps.length !== value.length) return false;
  if (value.djSync !== undefined && !isDjSync(value.djSync)) return false;
  return value.steps.every((pads) => Array.isArray(pads)
    && pads.every((pad) => typeof pad === "number" && Number.isInteger(pad) && pad >= 0 && pad < 512)
    && new Set(pads).size === pads.length);
}

export function emptyRackSequence(length = defaultStepLength): RackSequence {
  const normalized = normalizeStepLength(length);
  return { length: normalized, steps: Array.from({ length: normalized }, () => []) };
}

export function toggleRackStep(sequence: RackSequence | undefined, step: number, pad: number): RackSequence | undefined {
  const current = sequence ?? emptyRackSequence();
  if (step < 0 || step >= current.length || pad < 0) return sequence;
  const steps = current.steps.map((pads, index) => index !== step ? pads
    : pads.includes(pad) ? pads.filter((entry) => entry !== pad) : [...pads, pad].sort((a, b) => a - b));
  return normalizeRackSequence({ length: current.length, steps, djSync: current.djSync });
}

export function resizeRackSequence(sequence: RackSequence | undefined, length: number): RackSequence | undefined {
  const current = sequence ?? emptyRackSequence(length);
  const next = normalizeStepLength(length);
  const steps = Array.from({ length: next }, (_, step) => current.steps[step % current.length] ?? []);
  return normalizeRackSequence({ length: next, steps, djSync: current.djSync });
}

/** Pad slots swapped (pad move): the groove follows the sounds. */
export function swapRackSequencePads(sequence: RackSequence | undefined, from: number, to: number): RackSequence | undefined {
  if (!sequence || from === to) return sequence;
  const swap = (pad: number) => pad === from ? to : pad === to ? from : pad;
  return normalizeRackSequence({
    length: sequence.length,
    steps: sequence.steps.map((pads) => pads.map(swap)),
    djSync: sequence.djSync,
  });
}

export function normalizeSequencerSettings(value: unknown): SequencerSettings {
  if (!isRecord(value)) return { rows: [], length: defaultStepLength };
  const length = normalizeStepLength(value.length);
  const rows = (Array.isArray(value.rows) ? value.rows : []).flatMap((row): SequencerRow[] => {
    if (!isRecord(row) || typeof row.cardId !== "string" || !row.cardId || !Array.isArray(row.steps)) return [];
    const rawSteps = row.steps as unknown[];
    return [{
      cardId: row.cardId,
      steps: Array.from({ length }, (_, step) => rawSteps[step] === true),
      ...(row.muted === true && { muted: true }),
    }];
  }).slice(0, maxSequencerRows);
  const djSync = normalizeDjSync(value.djSync);
  return { rows, length, ...(djSync && { djSync }) };
}

export function isSequencerSettings(value: unknown): value is SequencerSettings {
  if (!isRecord(value) || !Array.isArray(value.rows)) return false;
  if (!(stepLengths as readonly number[]).includes(value.length as number)) return false;
  if (value.rows.length > maxSequencerRows) return false;
  if (value.djSync !== undefined && !isDjSync(value.djSync)) return false;
  return value.rows.every((row) => isRecord(row)
    && typeof row.cardId === "string" && row.cardId.length > 0
    && Array.isArray(row.steps) && row.steps.length === value.length
    && row.steps.every((step) => typeof step === "boolean")
    && (row.muted === undefined || typeof row.muted === "boolean"));
}

export function addSequencerRow(settings: SequencerSettings, cardId: string): SequencerSettings {
  // Same card may appear in several rows; each row keeps its own
  // steps/mute, so one rack/instrument can be chopped several ways.
  if (!cardId || settings.rows.length >= maxSequencerRows) return settings;
  return { ...settings, rows: [...settings.rows, {
    cardId,
    // New rows start on the beat so adding one is audible immediately.
    steps: Array.from({ length: settings.length }, (_, step) => step % 4 === 0),
  }] };
}

export function removeSequencerRow(settings: SequencerSettings, rowIndex: number): SequencerSettings {
  if (!settings.rows[rowIndex]) return settings;
  return { ...settings, rows: settings.rows.filter((_, index) => index !== rowIndex) };
}

export function toggleSequencerStep(settings: SequencerSettings, rowIndex: number, step: number): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row || step < 0 || step >= settings.length) return settings;
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry
    : { ...entry, steps: entry.steps.map((on, at) => at === step ? !on : on) }) };
}

export function toggleSequencerRowMuted(settings: SequencerSettings, rowIndex: number): SequencerSettings {
  if (!settings.rows[rowIndex]) return settings;
  return { ...settings, rows: settings.rows.map((entry, index) => index !== rowIndex ? entry
    : { ...entry, muted: entry.muted ? undefined : true }) };
}

export function resizeSequencer(settings: SequencerSettings, length: number): SequencerSettings {
  const next = normalizeStepLength(length);
  if (next === settings.length) return settings;
  return {
    ...settings,
    length: next,
    rows: settings.rows.map((row) => ({
      ...row,
      steps: Array.from({ length: next }, (_, step) => row.steps[step % settings.length] ?? false),
    })),
  };
}

export function setRackStep(sequence: RackSequence | undefined, step: number, pad: number, on: boolean): RackSequence | undefined {
  const current = sequence ?? emptyRackSequence();
  if (step < 0 || step >= current.length || pad < 0) return sequence;
  if (current.steps[step]?.includes(pad) === on) return sequence;
  return toggleRackStep(sequence, step, pad);
}

export function setSequencerStep(settings: SequencerSettings, rowIndex: number, step: number, on: boolean): SequencerSettings {
  const row = settings.rows[rowIndex];
  if (!row || step < 0 || step >= settings.length || row.steps[step] === on) return settings;
  return toggleSequencerStep(settings, rowIndex, step);
}
