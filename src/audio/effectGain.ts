// Shared output gain for every effect card, separate from any
// type-specific gain (filter shelf/peak gain, distortion output,
// compressor makeup). Bypass means unity: gain included.
export const maxEffectGainDb = 24;
export function validEffectGainDb(value: unknown): value is number | undefined {
  return value === undefined
    || (typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= maxEffectGainDb);
}
export function effectGainLinear(outputGainDb: number | undefined, bypass: boolean) {
  return bypass ? 1 : 10 ** ((outputGainDb ?? 0) / 20);
}
