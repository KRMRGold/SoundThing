import { useState } from "react";
import { eventsToSequencer, type PlayedEvent } from "../audio/eventHistory";
import { performanceWindow, type PerformanceEvent } from "../audio/performanceCapture";
import { midiNoteName } from "../audio/noteInputFeedback";

type Props = {
  events: PlayedEvent[];
  nowBeat: number;
  names: ReadonlyMap<string, string>;
  close: () => void;
  refresh: () => void;
  disabled: boolean;
  onCapture: (bars: number) => void;
  performance: PerformanceEvent[];
  onReplayPerformance: (bars: number) => void;
  onStopPerformance: () => void;
  replaying: boolean;
  onDeletePerformance: (id: string) => void;
  onShiftPerformance: (id: string, steps: number) => void;
  onClearPerformance: () => void;
};

/**
 * Recent events: the notes/pads played in the last minute, captured
 * after the fact into an editable Sequencer pattern (quantized to
 * 16ths, one row per card+note/pad).
 */
export default function EventHistoryPanel({ events, nowBeat, names, close, refresh, disabled, onCapture, performance, onReplayPerformance, onStopPerformance, replaying, onDeletePerformance, onShiftPerformance, onClearPerformance }: Props) {
  const [bars, setBars] = useState(2);
  const captured = eventsToSequencer(events, nowBeat, bars);
  const timeline = performanceWindow(performance, nowBeat, bars);
  const label = (row: (typeof captured.settings.rows)[number]) =>
    `${names.get(row.cardId) ?? "Missing card"}${row.pad !== undefined ? ` · Pad ${row.pad + 1}` : row.note !== undefined ? ` · ${midiNoteName(row.note)}` : ""}`;
  return <section className="mix-history event-history" aria-label="Recent events">
    <header>
      <strong>Recent events · performance capture</strong>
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
    <div className="performance-timeline" aria-label="Performance timeline">
      <header>
        <strong>Performance timeline</strong>
        <span>{timeline.length} {timeline.length === 1 ? "action" : "actions"} · notes, knobs, mutes, scenes</span>
        {replaying
          ? <button className="toolbar-button" onClick={onStopPerformance}>■ Stop replay</button>
          : <button className="toolbar-button primary" disabled={disabled || !timeline.length}
              onClick={() => onReplayPerformance(bars)}>▶ Replay performance</button>}
        <button className="toolbar-button" disabled={!timeline.length} onClick={onClearPerformance}>Clear</button>
      </header>
      {timeline.length ? <ol>
        {timeline.map((event) => <li key={event.id}>
          <span className="performance-beat">bar {Math.floor(event.beat / 4) + 1} · {(event.beat % 4).toFixed(2)}</span>
          <span className="performance-kind">{event.kind}</span>
          <span className="performance-label">{event.label}</span>
          <button className="toolbar-button" aria-label={`Shift ${event.label} earlier`}
            title="Move one 16th earlier" onClick={() => onShiftPerformance(event.id, -1)}>◀</button>
          <button className="toolbar-button" aria-label={`Shift ${event.label} later`}
            title="Move one 16th later" onClick={() => onShiftPerformance(event.id, 1)}>▶</button>
          <button className="toolbar-button" aria-label={`Delete ${event.label}`}
            title="Delete this action" onClick={() => onDeletePerformance(event.id)}>×</button>
        </li>)}
      </ol> : <p>Play, turn knobs, mute cards or launch a scene — the last minute lands here, editable before replay.</p>}
    </div>
  </section>;
}
