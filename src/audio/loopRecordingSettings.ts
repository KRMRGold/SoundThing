import { liveInputChannels, type LiveInputChannel } from "./liveInput";

export const loopBarCounts = [0, 1, 2, 4, 8] as const;
/** Blank-card recorder input: the SoundThing mix, a resample of the
 * master, a chosen mic/interface input (device id is a local browser
 * preference kept by the card, channel saves here), or browser tab /
 * shared audio (Alex: choosing what input to record from, and the
 * browser record). */
export type BlankLoopSettings = {
  source: "mic" | "master" | "resample" | "tab";
  bars: typeof loopBarCounts[number];
  /** Which device channels feed the take when source is "mic". */
  channel?: LiveInputChannel;
};
export const defaultBlankLoop: BlankLoopSettings = { source: "master", bars: 0 };

export function isBlankLoopSettings(value: unknown): value is BlankLoopSettings {
  if (!value || typeof value !== "object") return false;
  const { source, bars, channel } = value as Partial<BlankLoopSettings>;
  return (source === "mic" || source === "master" || source === "resample" || source === "tab")
    && loopBarCounts.some((count) => count === bars)
    && (channel === undefined || liveInputChannels.includes(channel));
}
