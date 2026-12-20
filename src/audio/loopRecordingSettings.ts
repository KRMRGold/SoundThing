export const loopBarCounts = [0, 1, 2, 4, 8] as const;
export type BlankLoopSettings = { source: "mic" | "master" | "resample"; bars: typeof loopBarCounts[number] };
export const defaultBlankLoop: BlankLoopSettings = { source: "master", bars: 0 };

export function isBlankLoopSettings(value: unknown): value is BlankLoopSettings {
  if (!value || typeof value !== "object") return false;
  const { source, bars } = value as Partial<BlankLoopSettings>;
  return (source === "mic" || source === "master" || source === "resample") && loopBarCounts.some((count) => count === bars);
}
