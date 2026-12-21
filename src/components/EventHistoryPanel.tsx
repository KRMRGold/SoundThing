import { useState } from "react";
import { eventsToSequencer, type PlayedEvent } from "../audio/eventHistory";
import { midiNoteName } from "../audio/noteInputFeedback";

type Props = {
  events: PlayedEvent[];
  nowBeat: number;
  names: ReadonlyMap<string, string>;
  close: () => void;
  refresh: () => void;
  disabled: boolean;
  onCapture: (bars: number) => void;
};

/**
 * Recent events: the notes/pads played in the last minute, captured
 * after the fact into an editable Sequencer pattern (quantized to
 * 16ths, one row per card+note/pad).
 */
export default function EventHistoryPanel({ events, nowBeat, names, close, refresh, disabled, onCapture }: Props) {
  const [bars, setBars] = useState(2);
  const captured = eventsToSequencer(events, nowBeat, bars);
  const label = (row: (typeof captured.settings.rows)[number]) =>
    `${names.get(row.cardId) ?? "Missing card"}${row.pad !== undefined ? ` · Pad ${row.pad + 1}` : row.note !== undefined ? ` · ${midiNoteName(row.note)}` : ""}`;
  return <section className="mix-history event-history" aria-label="Recent events">
    <header>
      <strong>Recent events · played notes &amp; pads</strong>
      <label>Last
        <select aria-label="Capture bars" value={bars} onChange={(event) => setBars(Number(event.currentTarget.value))}>
          {[1, 2, 4].map((value) => <option key={value} value={value}>{value} {value === 1 ? "bar" : "bars"}</option>)}
        </select>
      </label>
      <span>{captured.eventCount} {captured.eventCount === 1 ? "event" : "events"} · {captured.rowCount} {captured.rowCount === 1 ? "row" : "rows"}
        {captured.rowCount > captured.settings.rows.length ? ` (first ${captured.settings.rows.length} kept)` : ""}</span>
      <button className="toolbar-button primary" disabled={disabled || !captured.settings.rows.length}
        onClick={() => onCapture(bars)}>New Sequencer</button>
      <button className="toolbar-button" onClick={refresh} title="Update with the latest playing">Refresh</button>
      <button className="toolbar-button" aria-label="Close recent events" onClick={close}>×</button>
    </header>
    {captured.settings.rows.length ? <div className="event-history-rows">
      {captured.settings.rows.map((row, index) => <div key={index} className="event-history-row">
        <span>{label(row)}</span>
        <span className="event-history-steps" aria-hidden="true">
          {row.steps.map((on, step) => <i key={step} className={on ? "on" : step % 4 === 0 ? "beat" : undefined} />)}
        </span>
      </div>)}
      <p>Quantized to 16ths at the master BPM. The Sequencer rows stay editable — paint steps, mute, resize.</p>
    </div> : <p>Play some notes or pads, then Refresh — the last minute is remembered here.</p>}
  </section>;
}
