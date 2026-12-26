export type LoopDrift = {
  enabled: boolean;
  /** How far the rate wanders either side of the set rate, in percent. */
  amountPercent: number;
  /** Rough time for one slow wander cycle, in seconds. */
  periodSeconds: number;
  /** Different seeds drift against each other instead of together. */
  seed: number;
};

export const defaultLoopDrift: LoopDrift = {
  enabled: true, amountPercent: 0.6, periodSeconds: 24, seed: 1,
};

function bounded(value: unknown, low: number, high: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(low, Math.min(high, value)) : fallback;
}

export function normalizeLoopDrift(value: unknown): LoopDrift | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const drift = value as Partial<LoopDrift>;
  if (typeof drift.enabled !== "boolean") return undefined;
  return {
    enabled: drift.enabled,
    amountPercent: bounded(drift.amountPercent, 0.05, 3, defaultLoopDrift.amountPercent),
    periodSeconds: bounded(drift.periodSeconds, 4, 120, defaultLoopDrift.periodSeconds),
    seed: Math.round(bounded(drift.seed, 0, 999_999, 1)),
  };
}

export function validLoopDrift(value: unknown) {
  return value === undefined || normalizeLoopDrift(value) !== undefined;
}

/**
 * Smooth, deterministic wander: three slow sines with seed-derived
 * phases, so two loops with different seeds never drift in step and a
 * reloaded project wanders the same way. Returns a rate multiplier.
 */
export function driftFactor(drift: LoopDrift, elapsedSeconds: number) {
  if (!drift.enabled) return 1;
  const seed = drift.seed;
  const phase = (salt: number) => {
    const raw = Math.sin((seed + 1) * 12.9898 + salt * 78.233) * 43758.5453;
    return (raw - Math.floor(raw)) * Math.PI * 2;
  };
  const base = (elapsedSeconds / drift.periodSeconds) * Math.PI * 2;
  const wander = (
    Math.sin(base + phase(1)) * 0.55
    + Math.sin(base * 0.37 + phase(2)) * 0.3
    + Math.sin(base * 1.73 + phase(3)) * 0.15
  );
  return 1 + wander * (drift.amountPercent / 100);
}
