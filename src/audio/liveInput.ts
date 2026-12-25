// Live Input card settings: any mic/line/interface audio or tab/system
// audio source that wires into effects like any other card. The chosen
// device id is a local browser preference (kept in localStorage by
// the card), never project data — ids mean nothing on another machine.
import { validEffectGainDb } from "./effectGain";

export const liveInputSources = ["mic", "tab"] as const;
export type LiveInputSource = typeof liveInputSources[number];
export const liveInputChannels = ["stereo", "left", "right", "input3", "input4", "input5", "input6",
  "input7", "input8", "pair34", "pair56", "pair78"] as const;
export type LiveInputChannel = typeof liveInputChannels[number];

export type LiveInputSettings = {
  type: "liveInput";
  source: LiveInputSource;
  channel: LiveInputChannel;
  /** Input trim, dB. */
  gainDb: number;
  /** Noise-gate threshold, dBFS. -60 = gate off. */
  gateDb: number;
  /** Monitor level, dB, applied only while monitor is on. */
  monitorDb: number;
  /** Let the live signal through the wires. Off by default:
   * feedback guard — start the input, watch the meter, then monitor
   * (headphones recommended). Mute turns this back off. */
  monitor: boolean;
  outputGainDb?: number;
  bypass: boolean;
};

export const defaultLiveInput: LiveInputSettings = {
  type: "liveInput", source: "mic", channel: "stereo",
  gainDb: 0, gateDb: -60, monitorDb: 0, monitor: false, bypass: false,
};

const bounded = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

export function isLiveInputSettings(value: unknown): value is LiveInputSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<LiveInputSettings>;
  return s.type === "liveInput"
    && (liveInputSources.includes(s.source as LiveInputSource) || (s.source as string) === "guitar")
    && liveInputChannels.includes(s.channel as LiveInputChannel)
    && bounded(s.gainDb, -24, 24) && bounded(s.gateDb, -60, -6)
    && bounded(s.monitorDb, -24, 0) && typeof s.monitor === "boolean"
    && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}

/** Sound/blank-card Live strip settings: same shape, monitor always
 * off when stored/loaded (feedback guard), legacy guitar -> mic. */
export function normalizeLiveSettings(value: unknown): LiveInputSettings | undefined {
  if (!isLiveInputSettings(value)) return undefined;
  return { ...value, source: value.source === "tab" ? "tab" : "mic", monitor: false };
}

// Mixer-side sync registry: the EffectChannel knows its input node
// but not the card id, and Sequencer locks / modulation overrides
// reach it as settings. The engine registers its apply callback
// against the destination node it feeds.
const channelAppliers = new Map<object, (settings: LiveInputSettings) => void>();
export function registerLiveInputChannel(destination: object,
  apply: (settings: LiveInputSettings) => void) {
  channelAppliers.set(destination, apply);
}
export function unregisterLiveInputChannel(destination: object) {
  channelAppliers.delete(destination);
}
export function syncLiveInputChannel(destination: object, settings: LiveInputSettings) {
  channelAppliers.get(destination)?.(settings);
}

/** Gate decision with hysteresis so a signal hovering at the
 * threshold does not chatter. Peak is linear 0..1. */
export function liveGateOpen(peak: number, gateDb: number, wasOpen: boolean): boolean {
  if (gateDb <= -60) return true;
  const threshold = 10 ** (gateDb / 20);
  return wasOpen ? peak > threshold * 0.7 : peak > threshold;
}

/** Zero-based device channels feeding left/right. Mono inputs are
 * duplicated; stereo pairs keep their sides. Several Live Input
 * cards can therefore take different inputs from one interface. */
export function liveInputChannelRoute(channel: LiveInputChannel): [number, number] {
  switch (channel) {
    case "left": return [0, 0];
    case "right": return [1, 1];
    case "input3": return [2, 2];
    case "input4": return [3, 3];
    case "input5": return [4, 4];
    case "input6": return [5, 5];
    case "input7": return [6, 6];
    case "input8": return [7, 7];
    case "pair34": return [2, 3];
    case "pair56": return [4, 5];
    case "pair78": return [6, 7];
    default: return [0, 1];
  }
}
