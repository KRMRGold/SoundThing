// Macro XY control card.
//
// Unlike Morph (which blends four captured snapshots of many knobs), a
// Macro XY card directly drives the knobs assigned to each axis: X
// left→right, Y bottom→top. Each target stores the normalized 0..100
// knob-position range the axis sweeps (min at axis 0, max at axis 100,
// swapped when inverted), so log-scale knobs move in their musical
// scale and assigning a target never makes it jump — the range is
// seeded around the knob's current position at the current axis value.
import { parameterRegistry, type ParameterId } from "./modulation";

export type MacroAxis = "x" | "y";
export type MacroTarget = {
  cardId: string;
  parameter: ParameterId;
  /** Normalized knob positions at axis 0 and axis 100. */
  min: number;
  max: number;
  invert?: boolean;
};
export type MacroXySettings = {
  x: number;
  y: number;
  xTargets: MacroTarget[];
  yTargets: MacroTarget[];
};

export const defaultMacroXy: MacroXySettings = { x: 50, y: 50, xTargets: [], yTargets: [] };
export const maxMacroTargets = 16;

export type MacroXyAction =
  | { kind: "xy"; x: number; y: number; group?: symbol }
  // `fresh` marks targets just (re)assigned in the picker; App seeds
  // their range around the knob's current position and strips the flag.
  | { kind: "targets"; axis: MacroAxis; targets: (MacroTarget & { fresh?: boolean })[] };

const clamp100 = (value: number) => Math.max(0, Math.min(100, value));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function bounded(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

export function validMacroTarget(value: unknown): value is MacroTarget {
  if (!isRecord(value)) return false;
  const { cardId, parameter, min, max, invert } = value;
  return typeof cardId === "string" && cardId.length > 0 && cardId.length <= 200
    && typeof parameter === "string" && Object.hasOwn(parameterRegistry, parameter)
    && bounded(min, 0, 100) && bounded(max, 0, 100)
    && (invert === undefined || typeof invert === "boolean");
}

export function validMacroXy(value: unknown): value is MacroXySettings {
  if (!isRecord(value)) return false;
  const { x, y, xTargets, yTargets } = value;
  const targets = (list: unknown) => Array.isArray(list) && list.length <= maxMacroTargets
    && list.every(validMacroTarget);
  return bounded(x, 0, 100) && bounded(y, 0, 100) && targets(xTargets) && targets(yTargets);
}

/** Normalized knob position a target takes at an axis value. */
export function macroTargetPosition(target: MacroTarget, axisValue: number): number {
  const axis = clamp100(target.invert ? 100 - axisValue : axisValue) / 100;
  return Math.round((target.min + (target.max - target.min) * axis) * 100) / 100;
}

/** Every (card, parameter, position) a pad position drives. Later
 * targets win when the same knob is assigned twice. */
export function macroAssignments(
  settings: MacroXySettings, x = settings.x, y = settings.y,
): { cardId: string; parameter: ParameterId; position: number }[] {
  return [
    ...settings.xTargets.map((target) => ({
      cardId: target.cardId, parameter: target.parameter,
      position: macroTargetPosition(target, x),
    })),
    ...settings.yTargets.map((target) => ({
      cardId: target.cardId, parameter: target.parameter,
      position: macroTargetPosition(target, y),
    })),
  ];
}

/** Remap target card ids (duplicate / paste / device copy). Targets
 * keep only cards the remap knows when `known` is given. */
export function remapMacroXy(
  settings: MacroXySettings, remap: (id: string) => string, known?: ReadonlySet<string>,
): MacroXySettings {
  const remapTargets = (targets: MacroTarget[]) => targets
    .filter((target) => !known || known.has(target.cardId))
    .map((target) => ({ ...target, cardId: remap(target.cardId) }));
  return { ...settings, xTargets: remapTargets(settings.xTargets), yTargets: remapTargets(settings.yTargets) };
}
