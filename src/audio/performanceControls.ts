import { parameterRegistry, type ParameterId } from "./modulation";

// Record movement + MIDI Learn (docs idea 4). A gesture is captured
// over one bar into the existing Automation (pattern) modulator, so
// playback, editing, undo and persistence reuse that system. MIDI CC
// bindings map a controller knob onto any modulation parameter of the
// armed card and are stored in the routing graph (format 75).

export type MidiCcBinding = {
  targetId: string;
  parameter: ParameterId;
  channel: number;
  number: number;
};

export function isMidiCcBinding(value: unknown): value is MidiCcBinding {
  if (!value || typeof value !== "object") return false;
  const b = value as Partial<MidiCcBinding>;
  return typeof b.targetId === "string" && b.targetId.length > 0
    && typeof b.parameter === "string" && Object.hasOwn(parameterRegistry, b.parameter)
    && typeof b.channel === "number" && Number.isInteger(b.channel) && b.channel >= 1 && b.channel <= 16
    && typeof b.number === "number" && Number.isInteger(b.number) && b.number >= 0 && b.number <= 127;
}

export const gestureSteps = 16;
export const gestureBars = 1;

/** Normalized 0..1 position of a value in a parameter's registry range. */
export function parameterPosition(parameter: ParameterId, value: number): number {
  const { min, max, scale } = parameterRegistry[parameter];
  if (!(max > min) || !Number.isFinite(value)) return 0;
  const at = scale === "log" && min > 0
    ? Math.log(Math.max(min, value) / min) / Math.log(max / min)
    : (value - min) / (max - min);
  return Math.max(0, Math.min(1, at));
}

/**
 * Sample timestamped normalized positions into one bar of Automation
 * steps (0..100). Steps before the first movement hold the starting
 * position; later steps hold the last movement, so a short wiggle
 * still loops musically.
 */
export function gestureToSteps(samples: readonly { at: number; position: number }[],
  durationMs: number, startPosition: number, steps = gestureSteps): number[] {
  const sorted = [...samples].sort((a, b) => a.at - b.at);
  return Array.from({ length: steps }, (_, index) => {
    const time = (index + 0.5) / steps * durationMs;
    let position = startPosition;
    for (const sample of sorted) {
      if (sample.at > time) break;
      position = sample.position;
    }
    return Math.round(Math.max(0, Math.min(1, position)) * 100);
  });
}

/**
 * MIDI soft takeover (pickup): a controller knob only starts moving
 * the parameter once it crosses the parameter's current position, so
 * touching a knob whose physical position is elsewhere never jumps.
 * `state` is per-binding; returns whether to apply this CC value.
 */
export type SoftTakeoverState = { lastCc?: number; caught: boolean; lastApplied?: number };
export function softTakeover(state: SoftTakeoverState, ccPosition: number, currentPosition: number): boolean {
  // Parameter moved by something else since our last apply: re-arm.
  if (state.caught && state.lastApplied !== undefined
    && Math.abs(currentPosition - state.lastApplied) > 3
    && Math.abs(ccPosition - currentPosition) > 3) {
    state.caught = false;
  }
  const crossed = state.lastCc !== undefined
    && ((state.lastCc <= currentPosition && ccPosition >= currentPosition)
      || (state.lastCc >= currentPosition && ccPosition <= currentPosition));
  if (!state.caught && (crossed || Math.abs(ccPosition - currentPosition) <= 2)) {
    state.caught = true;
  }
  state.lastCc = ccPosition;
  if (state.caught) state.lastApplied = ccPosition;
  return state.caught;
}
