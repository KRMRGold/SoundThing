import { maxSequencerRows, type SequencerRow, type SequencerSettings } from "./sequencer";

/**
 * Retrospective event capture: every note/pad the player actually
 * plays (piano keys, pads, computer keys, MIDI, Synth/Resonator keys)
 * is remembered with its master-clock beat for the last minute, so a
 * good take can be turned into an editable Sequencer pattern after
 * the fact — the event twin of Recent audio. Sequencer/Chain/groove
 * playback itself is not recorded.
 */
export type PlayedEvent = {
  cardId: string;
  /** MIDI note for instrument/Synth/Resonator events. */
  note?: number;
  /** Pad index for drum-rack events. */
  pad?: number;
  /** Master-clock beat when played. */
  beat: number;
  at: number;
};

const maxEvents = 1024;
const maxAgeMs = 60_000;
let events: PlayedEvent[] = [];

export function recordPlayedEvent(cardId: string, played: { note?: number; pad?: number }, beat: number) {
  if (!cardId || (played.note === undefined && played.pad === undefined)) return;
  const now = Date.now();
  events = events.filter((event) => now - event.at <= maxAgeMs);
  events.push({ cardId, ...played, beat, at: now });
  if (events.length > maxEvents) events = events.slice(-maxEvents);
}

export function playedEvents(): PlayedEvent[] {
  const now = Date.now();
  events = events.filter((event) => now - event.at <= maxAgeMs);
  return [...events];
}

export function clearPlayedEvents() {
  events = [];
}

export type CapturedPattern = {
  settings: SequencerSettings;
  /** Events inside the captured window. */
  eventCount: number;
  /** Distinct card+note/pad rows before the Sequencer row cap. */
  rowCount: number;
};

/**
 * Quantize the last `bars` bars (the current bar is the last one) to
 * 16th steps: one Sequencer row per card+note/pad, steps where it was
 * played. Velocity/duration are not kept — steps are on/off, editable
 * like any painted row.
 */
export function eventsToSequencer(all: readonly PlayedEvent[], nowBeat: number, bars: number): CapturedPattern {
  const length = bars * 16;
  const end = (Math.floor(nowBeat / 4) + 1) * 4;
  const start = end - bars * 4;
  const inside = all.filter((event) => event.beat >= start && event.beat < end);
  const rows = new Map<string, SequencerRow>();
  for (const event of inside) {
    const key = `${event.cardId}:${event.pad !== undefined ? `pad${event.pad}` : `note${event.note}`}`;
    let row = rows.get(key);
    if (!row) {
      row = {
        cardId: event.cardId,
        steps: Array.from({ length }, () => false),
        ...(event.pad !== undefined ? { pad: event.pad } : { note: event.note }),
      };
      rows.set(key, row);
    }
    const step = Math.round((event.beat - start) * 4) % length;
    row.steps[step] = true;
  }
  return {
    settings: { rows: [...rows.values()].slice(0, maxSequencerRows), length },
    eventCount: inside.length,
    rowCount: rows.size,
  };
}
