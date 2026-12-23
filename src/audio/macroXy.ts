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
/** One macro knob on the card: a single control driving every knob
 * assigned to it, each over its own Min-Max range. */
export type MacroKnob = {
  name: string;
  value: number;
  targets: MacroTarget[];
};
export type MacroXySettings = {
  x: number;
  y: number;
  xTargets: MacroTarget[];
  yTargets: MacroTarget[];
  /** Four macro knobs beside the pad. Optional so projects saved
   * before the knobs existed still load; normalize fills them in. */
  knobs?: MacroKnob[];
};

export const macroKnobCount = 4;
export const defaultMacroKnobs = (): MacroKnob[] =>
  Array.from({ length: macroKnobCount }, (_, index) =>
    ({ name: `Macro ${index + 1}`, value: 50, targets: [] }));
export const defaultMacroXy: MacroXySettings =
  { x: 50, y: 50, xTargets: [], yTargets: [], knobs: defaultMacroKnobs() };

/** Settings with the four knobs guaranteed present. */
export function normalizeMacroXy(settings: MacroXySettings): MacroXySettings & { knobs: MacroKnob[] } {
  const knobs = settings.knobs?.length === macroKnobCount ? settings.knobs : defaultMacroKnobs();
  return { ...settings, knobs };
}
export const maxMacroTargets = 16;

export type MacroXyAction =
  | { kind: "xy"; x: number; y: number; group?: symbol }
  // `fresh` marks targets just (re)assigned in the picker; App seeds
  // their range around the knob's current position and strips the flag.
  | { kind: "targets"; axis: MacroAxis; targets: (MacroTarget & { fresh?: boolean })[] }
  | { kind: "knob"; index: number; value: number; group?: symbol }
  | { kind: "knobTargets"; index: number; targets: (MacroTarget & { fresh?: boolean })[] }
  | { kind: "knobName"; index: number; name: string };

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

export function validMacroKnob(value: unknown): value is MacroKnob {
  if (!isRecord(value)) return false;
  const { name, value: knobValue, targets } = value;
  return typeof name === "string" && name.length > 0 && name.length <= 40
    && bounded(knobValue, 0, 100)
    && Array.isArray(targets) && targets.length <= maxMacroTargets
    && targets.every(validMacroTarget);
}

export function validMacroXy(value: unknown): value is MacroXySettings {
  if (!isRecord(value)) return false;
  const { x, y, xTargets, yTargets, knobs } = value;
  const targets = (list: unknown) => Array.isArray(list) && list.length <= maxMacroTargets
    && list.every(validMacroTarget);
  return bounded(x, 0, 100) && bounded(y, 0, 100) && targets(xTargets) && targets(yTargets)
    && (knobs === undefined
      || (Array.isArray(knobs) && knobs.length === macroKnobCount && knobs.every(validMacroKnob)));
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
    ...(settings.knobs ?? []).flatMap((knob) => knob.targets.map((target) => ({
      cardId: target.cardId, parameter: target.parameter,
      position: macroTargetPosition(target, knob.value),
    }))),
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
  return { ...settings, xTargets: remapTargets(settings.xTargets), yTargets: remapTargets(settings.yTargets),
    ...(settings.knobs && { knobs: settings.knobs.map((knob) =>
      ({ ...knob, targets: remapTargets(knob.targets) })) }) };
}
