// Preset morph + musical mutation.
//
// A Morph card captures four states (A top-left, B top-right, C
// bottom-left, D bottom-right) of the continuous knob positions of other
// cards, stored as normalized 0..100 parameter positions so log-scale
// knobs (cutoff, rates, times) morph in their musical scale. The XY pad
// bilinearly blends whichever corners are captured; missing corners are
// skipped and the remaining weights renormalize, so two captures make a
// one-dimensional morph and one capture is a recall button.
//
// Mutation is the seeded counterpart: from the stored original state it
// nudges knob positions and toggles Sequencer / rack-groove steps by an
// amount, deterministically for a given seed + generation, so the same
// seed replays the same evolution and Return restores the original.
// Discrete settings (routing, modes, root notes) are never captured.
import { parameterRegistry, type ParameterId } from "./modulation";

export type MorphCardState = {
  params: Partial<Record<ParameterId, number>>;
  /** Sequencer rows' steps, for mutation / return (not XY-blended). */
  steps?: boolean[][];
  /** Rack groove steps (pad indexes per step), same deal. */
  rackSteps?: number[][];
};
export type MorphState = Record<string, MorphCardState>;
export type MorphCorner = 0 | 1 | 2 | 3;
export type MorphSettings = {
  x: number;
  y: number;
  states: [MorphState | null, MorphState | null, MorphState | null, MorphState | null];
  mutationAmount: number;
  mutationSeed: number;
  mutationGeneration: number;
  /** Pre-mutation baseline; Return restores it exactly. */
  original?: MorphState;
  /** Auto-mutate at loop/bar boundaries (format 92). */
  autoMutate?: boolean;
  /** Bars between auto-mutations, 1..16. */
  autoMutateBars?: number;
};

export const defaultMorph: MorphSettings = {
  x: 50, y: 50, states: [null, null, null, null],
  mutationAmount: 35, mutationSeed: 1, mutationGeneration: 0,
};

export type MorphAction =
  | { kind: "xy"; x: number; y: number; group?: symbol }
  | { kind: "capture"; corner: MorphCorner }
  | { kind: "mutate" }
  | { kind: "return" }
  | { kind: "settings"; mutationAmount?: number; mutationSeed?: number; autoMutate?: boolean; autoMutateBars?: number };

const clamp100 = (value: number) => Math.max(0, Math.min(100, value));
const round2 = (value: number) => Math.round(value * 100) / 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function bounded(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

export function validMorphState(value: unknown): value is MorphState {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  if (entries.length > 128) return false;
  return entries.every(([id, card]) => {
    if (!id || id.length > 200 || !isRecord(card) || !isRecord(card.params)) return false;
    const params = Object.entries(card.params);
    if (params.length > 64) return false;
    if (!params.every(([parameter, position]) =>
      Object.hasOwn(parameterRegistry, parameter) && bounded(position, 0, 100))) return false;
    if (card.steps !== undefined && (!Array.isArray(card.steps) || card.steps.length > 32
      || !card.steps.every((row) => Array.isArray(row) && row.length >= 1 && row.length <= 256
        && row.every((step) => typeof step === "boolean")))) return false;
    if (card.rackSteps !== undefined && (!Array.isArray(card.rackSteps) || card.rackSteps.length > 256
      || !card.rackSteps.every((step) => Array.isArray(step) && step.length <= 32
        && step.every((pad) => Number.isInteger(pad) && (pad as number) >= 0 && (pad as number) <= 31)))) return false;
    return true;
  });
}

export function validMorph(value: unknown): value is MorphSettings {
  if (!isRecord(value)) return false;
  const { x, y, states, mutationAmount, mutationSeed, mutationGeneration, original, autoMutate, autoMutateBars } = value;
  return bounded(x, 0, 100) && bounded(y, 0, 100)
    && Array.isArray(states) && states.length === 4
    && states.every((state) => state === null || validMorphState(state))
    && bounded(mutationAmount, 0, 100)
    && Number.isInteger(mutationSeed) && (mutationSeed as number) >= 0 && (mutationSeed as number) <= 999_999
    && Number.isInteger(mutationGeneration) && (mutationGeneration as number) >= 0
    && (mutationGeneration as number) <= 100_000
    && (original === undefined || validMorphState(original))
    && (autoMutate === undefined || typeof autoMutate === "boolean")
    && (autoMutateBars === undefined || (Number.isInteger(autoMutateBars)
      && (autoMutateBars as number) >= 1 && (autoMutateBars as number) <= 16));
}

/** Bilinear corner weights for an XY position (A/B/C/D). */
export function morphWeights(x: number, y: number): [number, number, number, number] {
  const fx = clamp100(x) / 100, fy = clamp100(y) / 100;
  return [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
}

/** Blend the captured corners at an XY position into one state.
 * A parameter missing from some corners blends only the corners that
 * captured it, so partial captures never drag a knob toward zero. */
export function blendMorphStates(
  states: MorphSettings["states"], x: number, y: number,
): MorphState {
  const weights = morphWeights(x, y);
  const present = states.map((state, index) => ({ state, weight: weights[index] }))
    .filter((entry): entry is { state: MorphState; weight: number } => entry.state !== null);
  if (!present.length) return {};
  const total = present.reduce((sum, entry) => sum + entry.weight, 0);
  // Exactly on a missing corner every captured weight is 0; fall back to
  // an even blend rather than snapping to nothing.
  const weighted = present.map((entry) => ({
    state: entry.state,
    weight: total > 0 ? entry.weight / total : 1 / present.length,
  }));
  const blended: MorphState = {};
  for (const { state, weight } of weighted) {
    if (weight === 0) continue;
    for (const [id, card] of Object.entries(state)) {
      const target = blended[id] ??= { params: {} };
      for (const [parameter, position] of Object.entries(card.params) as [ParameterId, number][]) {
        target.params[parameter] = (target.params[parameter] ?? 0) + position * weight;
      }
    }
  }
  // Renormalize parameters captured by only some corners.
  for (const [id, card] of Object.entries(blended)) {
    for (const parameter of Object.keys(card.params) as ParameterId[]) {
      const captured = weighted.reduce((sum, { state, weight }) =>
        state[id]?.params[parameter] !== undefined ? sum + weight : sum, 0);
      if (captured > 0 && captured < 1) card.params[parameter]! /= captured;
      card.params[parameter] = round2(clamp100(card.params[parameter]!));
    }
  }
  return blended;
}

/** Deterministic 0..1 stream per key, so adding a card or knob never
 * reshuffles the mutations of the others. */
export function morphRandom(seed: number, generation: number, key: string): number {
  let hash = 2166136261 ^ Math.imul(seed + 1, 2654435761) ^ Math.imul(generation + 1, 40503);
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 15), 2246822519);
  hash ^= hash >>> 13;
  return (hash >>> 0) / 4294967296;
}

/** One seeded mutation step away from `original`. Amount 0 returns the
 * original; amount 100 nudges most knobs by up to ±35 position points
 * and toggles roughly a fifth of the steps (downbeats protected). */
export function mutateMorphState(
  original: MorphState, amount: number, seed: number, generation: number,
): MorphState {
  const strength = clamp100(amount) / 100;
  const mutated: MorphState = {};
  for (const [id, card] of Object.entries(original)) {
    const params: MorphCardState["params"] = {};
    for (const [parameter, position] of Object.entries(card.params) as [ParameterId, number][]) {
      const roll = morphRandom(seed, generation, `${id}:${parameter}`);
      const gate = morphRandom(seed, generation, `${id}:${parameter}:gate`);
      params[parameter] = gate < 0.25 + strength * 0.65
        ? round2(clamp100(position + (roll * 2 - 1) * strength * 35))
        : position;
    }
    const steps = card.steps?.map((row, rowIndex) => row.map((step, index) => {
      if (index === 0) return step; // keep the downbeat anchored
      const roll = morphRandom(seed, generation, `${id}:step:${rowIndex}:${index}`);
      return roll < strength * 0.18 ? !step : step;
    }));
    const rackSteps = card.rackSteps?.map((pads, index) => {
      if (index === 0) return [...pads];
      const roll = morphRandom(seed, generation, `${id}:rack:${index}`);
      if (roll >= strength * 0.18) return [...pads];
      // Toggle one pad: drop a random sounding pad, or add one.
      const pad = Math.floor(morphRandom(seed, generation, `${id}:rack:${index}:pad`) * 8);
      return pads.includes(pad) ? pads.filter((entry) => entry !== pad) : [...pads, pad].sort((a, b) => a - b);
    });
    mutated[id] = { params, ...(steps && { steps }), ...(rackSteps && { rackSteps }) };
  }
  return mutated;
}

export function morphStateStats(state: MorphState | null | undefined) {
  if (!state) return { cards: 0, params: 0 };
  const cards = Object.values(state);
  return {
    cards: cards.length,
    params: cards.reduce((sum, card) => sum + Object.keys(card.params).length, 0),
  };
}

/** Remap captured card ids (duplicate / paste / device copy). States
 * keep only cards the remap knows when `known` is given. */
export function remapMorph(
  morph: MorphSettings, remap: (id: string) => string, known?: ReadonlySet<string>,
): MorphSettings {
  const remapState = (state: MorphState | null | undefined) => {
    if (!state) return state ?? null;
    const next: MorphState = {};
    for (const [id, card] of Object.entries(state)) {
      if (known && !known.has(id)) continue;
      next[remap(id)] = structuredClone(card);
    }
    return next;
  };
  return {
    ...morph,
    states: morph.states.map((state) => remapState(state)) as MorphSettings["states"],
    ...(morph.original && { original: remapState(morph.original) ?? undefined }),
  };
}
