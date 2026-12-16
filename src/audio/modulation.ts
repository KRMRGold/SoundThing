import { maxReverbPreDelay } from "./reverb";
import { isCardColor, validBookmarks, type CardPresentation } from "./cardPresentation";

export type ParameterTarget = "sound" | "filter" | "delay" | "reverb" | "ducker";

type ParameterSpec = {
  label: string;
  min: number;
  max: number;
  scale: "linear" | "log";
  unit: string;
  targets: readonly ParameterTarget[];
};

export const parameterRegistry = {
  level: { label: "Level", min: -60, max: 6, scale: "linear", unit: "dB", targets: ["sound"] },
  pan: { label: "Pan", min: -1, max: 1, scale: "linear", unit: "", targets: ["sound"] },
  width: { label: "Width", min: 0, max: 200, scale: "linear", unit: "%", targets: ["sound"] },
  cutoff: { label: "Cutoff", min: 20, max: 20_000, scale: "log", unit: "Hz", targets: ["filter"] },
  resonance: { label: "Resonance", min: 0.1, max: 20, scale: "linear", unit: "Q", targets: ["filter"] },
  feedback: { label: "Feedback", min: 0, max: 85, scale: "linear", unit: "%", targets: ["delay"] },
  mix: { label: "Mix", min: 0, max: 100, scale: "linear", unit: "%", targets: ["delay", "reverb"] },
  preDelay: { label: "Pre-delay", min: 0, max: maxReverbPreDelay, scale: "linear", unit: "ms", targets: ["reverb"] },
  amount: { label: "Amount", min: 0, max: 100, scale: "linear", unit: "%", targets: ["ducker"] },
  release: { label: "Release", min: 30, max: 1_000, scale: "linear", unit: "ms", targets: ["ducker"] },
} satisfies Record<string, ParameterSpec>;

export type ParameterId = keyof typeof parameterRegistry;

export function acceptsModulation(target: ParameterTarget | undefined, parameter: unknown): parameter is ParameterId {
  if (!target || typeof parameter !== "string" || !Object.hasOwn(parameterRegistry, parameter)) return false;
  const spec: ParameterSpec = parameterRegistry[parameter as ParameterId];
  return spec.targets.includes(target);
}

export function targetParameters(target: ParameterTarget) {
  return (Object.keys(parameterRegistry) as ParameterId[]).filter((parameter) => acceptsModulation(target, parameter));
}

export const legacyLfoShapes = ["sine", "triangle", "square", "saw"] as const;
export const lfoShapes = [...legacyLfoShapes, "random", "sampleHold"] as const;
export function lfoSeed(id: string) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return hash >>> 0;
}
// Keep this integer hash identical to modulation.worklet.js. All mappings from
// one source share the same signal; different source IDs get different streams.
export function randomLfoValue(cycle: number, seed: number) {
  let n = (cycle | 0) ^ seed;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 2147483647.5 - 1;
}
export function lfoWave(shape: typeof lfoShapes[number], cycles: number, seed: number) {
  const cycle = Math.floor(cycles), phase = cycles - cycle;
  if (shape === "sampleHold") return randomLfoValue(cycle, seed);
  if (shape === "random") {
    const from = randomLfoValue(cycle, seed), to = randomLfoValue(cycle + 1, seed);
    return from + (to - from) * phase * phase * (3 - 2 * phase);
  }
  if (shape === "square") return phase < 0.5 ? 1 : -1;
  if (shape === "triangle") return 1 - 4 * Math.abs(phase - 0.5);
  if (shape === "saw") return 2 * phase - 1;
  return Math.sin(2 * Math.PI * phase);
}
export const lfoDivisions = [
  { beats: 0.25, name: "1/16 note" }, { beats: 0.5, name: "1/8 note" }, { beats: 1, name: "1 beat" },
  { beats: 2, name: "2 beats" }, { beats: 4, name: "1 bar" }, { beats: 8, name: "2 bars" }, { beats: 16, name: "4 bars" },
] as const;
export const maxLfoHz = 20;
export const minLfoHz = 0.05;
export const patternBars = [1, 2, 4] as const;
export const patternSteps = 8;
export const patternResolutions = [4, 8, 16, 32] as const;

// Sample the existing cyclic curve on the new grid. Step patterns retain
// held values, while ramp patterns retain interpolated values.
export function resizePattern(settings: PatternSettings, count: typeof patternResolutions[number]): PatternSettings {
  if (settings.steps.length === count) return settings;
  const steps = Array.from({ length: count }, (_, index) => {
    const position = index * settings.steps.length / count;
    const slot = Math.floor(position);
    const from = settings.steps[slot];
    const to = settings.steps[(slot + 1) % settings.steps.length];
    return settings.curve === "step" ? from : Math.round(from + (to - from) * (position - slot));
  });
  return { ...settings, steps };
}

export type LfoSettings = {
  type: "lfo";
  shape: typeof lfoShapes[number];
  rateMode: "hz" | "sync";
  hz: number;
  beats: typeof lfoDivisions[number]["beats"];
  depth: number;
  bypass: boolean;
};
export type PatternSettings = {
  type: "pattern";
  bars: typeof patternBars[number];
  curve: "step" | "ramp";
  steps: number[];
  bypass: boolean;
};
export type ModulatorSettings = LfoSettings | PatternSettings;
export type StoredModulator = CardPresentation & { id: string; name: string; position: { x: number; y: number }; settings: ModulatorSettings };
export type ModulationTarget = { targetId: string; parameter: ParameterId; strength?: number; inverted?: boolean };

export function validModulationAmount(target: ModulationTarget) {
  return (target.strength === undefined || (typeof target.strength === "number" && Number.isFinite(target.strength) && target.strength >= 0 && target.strength <= 100))
    && (target.inverted === undefined || typeof target.inverted === "boolean");
}
export type ModulationRoute = ModulationTarget & { sourceId: string };
export type ModulationClock = { time: number; beat: number; bpm: number };

export const defaultLfo: LfoSettings = { type: "lfo", shape: "sine", rateMode: "sync", hz: 1, beats: 4, depth: 30, bypass: false };
export const defaultPattern: PatternSettings = { type: "pattern", bars: 1, curve: "step", steps: [82, 82, 66, 82, 82, 82, 66, 82], bypass: false };

export function modulationTargetKey({ targetId, parameter }: ModulationTarget) {
  return JSON.stringify([targetId, parameter]);
}

function isBounded(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && value >= min && value <= max;
}

export function isStoredModulator(value: unknown): value is StoredModulator {
  if (!value || typeof value !== "object") return false;
  const { id, name, position, settings, color, bookmarks } = value as Partial<StoredModulator>;
  if (typeof id !== "string" || !id.length || typeof name !== "string" || !name.trim()
    || (color !== undefined && !isCardColor(color)) || (bookmarks !== undefined && !validBookmarks(bookmarks))
    || !position || !Number.isFinite(position.x) || !Number.isFinite(position.y)
    || !settings || typeof settings.bypass !== "boolean") return false;
  if (settings.type === "lfo") {
    return lfoShapes.includes(settings.shape) && (settings.rateMode === "hz" || settings.rateMode === "sync")
      && isBounded(settings.hz, minLfoHz, maxLfoHz) && lfoDivisions.some(({ beats }) => beats === settings.beats)
      && isBounded(settings.depth, 0, 100);
  }
  return settings.type === "pattern" && patternBars.includes(settings.bars) && (settings.curve === "step" || settings.curve === "ramp")
    && Array.isArray(settings.steps) && patternResolutions.some((count) => count === settings.steps.length)
    && Array.from(settings.steps).every((value) => isBounded(value, 0, 100));
}
