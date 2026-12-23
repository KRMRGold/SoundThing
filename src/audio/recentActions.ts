import type { ParameterId } from "./modulation";
import { maxSequencerRows, type SequencerRow, type SequencerSettings } from "./sequencer";

/**
 * Recent actions (0.243.0): one store for the last minute of what Alex
 * actually did — played notes/pads, knob moves, mutes and scene
 * launches — on the master clock. This merges the old Recent events
 * (notes/pads → Sequencer capture) and performance capture (editable
 * replay timeline) stores, which recorded the same notes twice and
 * could diverge: replayed notes polluted Recent events, Clear only
 * cleared one store, and shifting/deleting a note in the timeline did
 * not change the Sequencer-capture rows. Now the Sequencer capture is
 * just the note/pad kinds filtered from this list, one Clear clears
 * everything, and replay suppression covers the whole store.
 * Sequencer/Chain/groove playback itself is not recorded.
 */
export type RecentAction = {
  id: string;
  kind: "note" | "pad" | "knob" | "mute" | "scene";
  cardId?: string;
  label: string;
  /** Master-clock beat when it happened. */
  beat: number;
  at: number;
  /** MIDI note for instrument/Synth/Resonator events. */
  note?: number;
  /** Pad index for drum-rack events. */
  pad?: number;
  parameter?: ParameterId;
  /** Normalized 0..100 knob position. */
  position?: number;
  muted?: boolean;
  sceneName?: string;
  /** How hard it was played, 0..1 (MIDI/keyboard/piano). */
  velocity?: number;
  /** How long it was held, in beats, filled in on note-off. */
  durationBeats?: number;
};

const maxEvents = 2048;
const maxAgeMs = 60_000;
let events: RecentAction[] = [];
let sequence = 0;

function prune(now = Date.now()) {
  events = events.filter((event) => now - event.at <= maxAgeMs);
}

export function recordRecentAction(event: Omit<RecentAction, "id" | "at">) {
  if ((event.kind === "note" || event.kind === "pad")
    && (!event.cardId || (event.note === undefined && event.pad === undefined))) return;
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
  events.push({ ...event, id: `action-${++sequence}`, at: now });
  if (events.length > maxEvents) events = events.slice(-maxEvents);
}

export function recentActions(): RecentAction[] {
  prune();
  return [...events];
}

export function clearRecentActions() { events = []; }

/** Note-off: stamp the held length onto the matching open note/pad. */
export function finishRecentAction(cardId: string, played: { note?: number; pad?: number }, beat: number) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.cardId !== cardId || event.durationBeats !== undefined) continue;
    if (played.pad !== undefined ? event.pad !== played.pad : event.note !== played.note) continue;
    const duration = beat - event.beat;
    if (duration > 0) events[index] = { ...event, durationBeats: Math.min(16, duration) };
    return;
  }
}

export function deleteRecentAction(id: string) {
  events = events.filter((event) => event.id !== id);
}

/** Shift one action by 16th steps (negative = earlier). Note/pad
 * shifts also move the Sequencer-capture rows — same list. */
export function shiftRecentAction(id: string, steps: number) {
  events = events.map((event) => event.id === id
    ? { ...event, beat: event.beat + steps / 4 } : event)
    .sort((a, b) => a.beat - b.beat);
}

/** Actions in the last `bars` bars (current bar last), with beats made
 * relative to the window start — the replay/edit timeline. */
export function recentActionsWindow(all: readonly RecentAction[], nowBeat: number, bars: number, beatsPerBar = 4) {
  const end = (Math.floor(nowBeat / beatsPerBar) + 1) * beatsPerBar;
  const start = end - bars * beatsPerBar;
  return all.filter((event) => event.beat >= start && event.beat < end)
    .map((event) => ({ ...event, beat: event.beat - start }))
    .sort((a, b) => a.beat - b.beat);
}

export type CapturedPattern = {
  settings: SequencerSettings;
  /** Note/pad actions inside the captured window. */
  eventCount: number;
  /** Distinct card+note/pad rows before the Sequencer row cap. */
  rowCount: number;
};

/**
 * Place the note/pad actions in the last `bars` bars (the current
 * bar is the last one) on 16th steps: one Sequencer row per
 * card+note/pad. The raw feel is kept alongside the grid — per-step
 * offset (fraction of a step, early/late), velocity and held length —
 * and the Sequencer's Tightness dial scales offsets back to the grid
 * without destroying them. Steps stay editable like any painted row.
 */
export function actionsToSequencer(all: readonly RecentAction[], nowBeat: number, bars: number, beatsPerBar = 4): CapturedPattern {
  const end = (Math.floor(nowBeat / beatsPerBar) + 1) * beatsPerBar;
  return actionsToSequencerWindow(all, end - bars * beatsPerBar, end);
}

/** Same capture over an explicit beat window — paired audio+MIDI
 * capture uses it so the pattern covers exactly the audio slice. */
export function actionsToSequencerWindow(all: readonly RecentAction[], start: number, end: number): CapturedPattern {
  const length = Math.max(1, Math.round((end - start) * 4));
  const inside = all.filter((event) => (event.kind === "note" || event.kind === "pad")
    && event.cardId && event.beat >= start && event.beat < end);
  const rows = new Map<string, SequencerRow>();
  for (const event of inside) {
    const key = `${event.cardId}:${event.pad !== undefined ? `pad${event.pad}` : `note${event.note}`}`;
    let row = rows.get(key);
    if (!row) {
      row = {
        cardId: event.cardId!,
        steps: Array.from({ length }, () => false),
        ...(event.pad !== undefined ? { pad: event.pad } : { note: event.note }),
      };
      rows.set(key, row);
    }
    const exact = (event.beat - start) * 4;
    const step = ((Math.round(exact) % length) + length) % length;
    row.steps[step] = true;
    const offset = exact - Math.round(exact);
    if (Math.abs(offset) > 0.01) {
      row.offsets ??= Array.from({ length }, () => null);
      row.offsets[step] = offset;
    }
    if (event.velocity !== undefined && event.velocity < 0.99) {
      row.velocities ??= Array.from({ length }, () => null);
      row.velocities[step] = Math.max(0.05, Math.min(1, event.velocity));
    }
    if (event.durationBeats !== undefined) {
      row.durations ??= Array.from({ length }, () => null);
      row.durations[step] = event.durationBeats;
    }
  }
  return {
    settings: { rows: [...rows.values()].slice(0, maxSequencerRows), length },
    eventCount: inside.length,
    rowCount: rows.size,
  };
}
