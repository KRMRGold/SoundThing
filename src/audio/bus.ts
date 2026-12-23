// Mixer bus: many cards wire in (summed), one Level/Pan/Width shapes
// the group, and the bus wires onward — parallel sends are just more
// wires out of the bus (or into several buses).
import { validEffectGainDb } from "./effectGain";

export type BusSettings = {
  type: "bus";
  /** Group level, dB. */
  levelDb: number;
  /** -100..100. */
  pan: number;
  /** Stereo width percent, 100 = unchanged. */
  width: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultBus: BusSettings = { type: "bus", levelDb: 0, pan: 0, width: 100, bypass: false };

const bounded = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
export function isBusSettings(value: unknown): value is BusSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<BusSettings>;
  return s.type === "bus" && bounded(s.levelDb, -60, 12) && bounded(s.pan, -100, 100)
    && bounded(s.width, 0, 200) && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
