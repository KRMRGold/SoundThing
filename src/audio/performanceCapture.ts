import type { ParameterId } from "./modulation";

/** Editable performance capture: the last minute of what Alex actually
 * did — notes/pads, knob moves, mutes and scene launches — on the
 * master clock, so it can be trimmed/shifted and replayed as a local
 * performance instead of a global arrangement timeline. Replay is
 * suppressed at the call site so it never records itself. */
export type PerformanceEvent = {
  id: string;
  kind: "note" | "pad" | "knob" | "mute" | "scene";
  cardId?: string;
  label: string;
  beat: number;
  at: number;
  note?: number;
  pad?: number;
  parameter?: ParameterId;
  /** Normalized 0..100 knob position. */
  position?: number;
  muted?: boolean;
  sceneName?: string;
};

const maxEvents = 2048;
const maxAgeMs = 60_000;
let events: PerformanceEvent[] = [];
let sequence = 0;

function prune(now = Date.now()) {
  events = events.filter((event) => now - event.at <= maxAgeMs);
}

export function recordPerformanceEvent(event: Omit<PerformanceEvent, "id" | "at">) {
  const now = Date.now();
  prune(now);
  // A knob drag is one gesture, not hundreds of events: coalesce
  // same-card/same-parameter moves inside a 16th into the latest value.
  if (event.kind === "knob") {
    const last = events.at(-1);
    if (last?.kind === "knob" && last.cardId === event.cardId
      && last.parameter === event.parameter && event.beat - last.beat < 0.25) {
      events[events.length - 1] = { ...last, position: event.position, label: event.label, at: now };
      return;
    }
  }
  events.push({ ...event, id: `perf-${++sequence}`, at: now });
  if (events.length > maxEvents) events = events.slice(-maxEvents);
}

export function performanceEvents(): PerformanceEvent[] {
  prune();
  return [...events];
}

export function clearPerformanceEvents() { events = []; }

export function deletePerformanceEvent(id: string) {
  events = events.filter((event) => event.id !== id);
}

/** Shift one event by 16th steps (negative = earlier). */
export function shiftPerformanceEvent(id: string, steps: number) {
  events = events.map((event) => event.id === id
    ? { ...event, beat: event.beat + steps / 4 } : event)
    .sort((a, b) => a.beat - b.beat);
}

/** Events in the last `bars` bars (current bar last), with beats made
 * relative to the window start — the replay/edit timeline. */
export function performanceWindow(all: readonly PerformanceEvent[], nowBeat: number, bars: number) {
  const end = (Math.floor(nowBeat / 4) + 1) * 4;
  const start = end - bars * 4;
  return all.filter((event) => event.beat >= start && event.beat < end)
    .map((event) => ({ ...event, beat: event.beat - start }))
    .sort((a, b) => a.beat - b.beat);
}
