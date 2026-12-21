// Euclidean rhythms (Bjorklund): `hits` spread as evenly as possible
// over the step length, then rotated. Probability thins hits with a
// seeded RNG, so the same hits/steps/rotation/probability/seed always
// fills the same pattern — repeatable randomness, no dice-rolling on
// every loop. The filled steps are ordinary steps; the generator
// settings ride along so the pattern can be re-filled or tweaked live.
export type EuclideanSettings = {
  hits: number;
  rotation: number;
  /** Percent of Euclidean hits kept, 0..100. */
  probability: number;
  seed: number;
};

export const defaultEuclidean: EuclideanSettings = {
  hits: 5, rotation: 0, probability: 100, seed: 1,
};

const clampInt = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value))) : fallback;

export function normalizeEuclidean(value: unknown, length: number): EuclideanSettings | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const steps = Math.max(1, Math.round(length) || 16);
  return {
    hits: clampInt(record.hits, defaultEuclidean.hits, 0, steps),
    rotation: clampInt(record.rotation, 0, 0, steps - 1),
    probability: clampInt(record.probability, 100, 0, 100),
    seed: clampInt(record.seed, 1, 0, 999_999),
  };
}

export function isEuclidean(value: unknown, length: number): value is EuclideanSettings {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const steps = Math.max(1, Math.round(length) || 16);
  const intIn = (entry: unknown, min: number, max: number) =>
    typeof entry === "number" && Number.isInteger(entry) && entry >= min && entry <= max;
  return intIn(record.hits, 0, steps)
    && intIn(record.rotation, 0, steps - 1)
    && intIn(record.probability, 0, 100)
    && intIn(record.seed, 0, 999_999);
}

/** Deterministic PRNG (mulberry32): same seed, same stream, everywhere. */
export function seededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure Euclidean pattern: E(3,8) = x..x..x. (tresillo),
 * E(5,16) = x...x..x..x..x.. Rotation shifts hits later.
 */
export function euclideanPattern(hits: number, steps: number, rotation = 0): boolean[] {
  const length = Math.max(1, Math.round(steps) || 1);
  const count = Math.max(0, Math.min(length, Math.round(hits) || 0));
  const shift = ((Math.round(rotation) % length) + length) % length;
  return Array.from({ length }, (_, step) => {
    const at = (step - shift + length) % length;
    return count > 0 && (at * count) % length < count;
  });
}

/** Euclidean hits thinned by seeded probability. */
export function euclideanSteps(settings: EuclideanSettings, length: number): boolean[] {
  const pattern = euclideanPattern(settings.hits, length, settings.rotation);
  if (settings.probability >= 100) return pattern;
  if (settings.probability <= 0) return pattern.map(() => false);
  const rng = seededRng(settings.seed);
  // One draw per Euclidean hit, in step order: changing probability
  // only adds/removes hits, it never reshuffles which ones survive.
  return pattern.map((hit) => hit && rng() * 100 < settings.probability);
}
