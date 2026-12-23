// Shared musical scheduling boundary (light 2+3): Chain lanes, rack
// grooves, Sequencer rows and piano-roll notes all keep their own
// interfaces and event logic, but they schedule through this one
// interface instead of each hand-rolling drift-corrected setTimeout
// math. Swapping the implementation (e.g. an audio-clock scheduler
// later) then touches one place, not every card type. No behavior
// change: the default is the same performance.now + setTimeout chain
// these cards always used.
export interface MusicalScheduler {
  now(): number;
  /** Run fn at an absolute scheduler time (ms); returns a cancel id. */
  scheduleAt(atMs: number, fn: () => void): number;
  /** Run fn after a delay (ms); returns a cancel id. */
  scheduleIn(delayMs: number, fn: () => void): number;
  cancel(id: number | undefined): void;
}

export const timerScheduler: MusicalScheduler = {
  now: () => performance.now(),
  scheduleAt: (atMs, fn) => setTimeout(fn, Math.max(0, atMs - performance.now())) as unknown as number,
  scheduleIn: (delayMs, fn) => setTimeout(fn, Math.max(0, delayMs)) as unknown as number,
  cancel: (id) => { if (id !== undefined) clearTimeout(id); },
};

/** Delay until a drift-corrected tick: grid time + feel offset. */
export function tickDelayMs(nextAtMs: number, offsetMs: number, nowMs: number) {
  return Math.max(0, nextAtMs + offsetMs - nowMs);
}
