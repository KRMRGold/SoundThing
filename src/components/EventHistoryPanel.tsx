import { useState } from "react";
import { actionsToSequencer, recentActionsWindow, type RecentAction } from "../audio/recentActions";
import { midiNoteName } from "../audio/noteInputFeedback";

type Props = {
  actions: RecentAction[];
  nowBeat: number;
  names: ReadonlyMap<string, string>;
  close: () => void;
  refresh: () => void;
  disabled: boolean;
  onCapture: (bars: number) => void;
  onReplay: (bars: number) => void;
  onStopReplay: () => void;
  replaying: boolean;
  onDelete: (id: string) => void;
  onShift: (id: string, steps: number) => void;
  onClear: () => void;
};

/**
 * Recent actions: one list for the last minute — played notes/pads,
 * knob moves, mutes and scene launches. The note/pad rows preview the
 * Sequencer capture (quantized to 16ths, one row per card+note/pad);
 * the timeline below edits and replays the same actions, so shifting
 * or deleting a note changes both views at once.
 */
export default function EventHistoryPanel({ actions, nowBeat, names, close, refresh, disabled, onCapture, onReplay, onStopReplay, replaying, onDelete, onShift, onClear }: Props) {
  const [bars, setBars] = useState(2);
  const captured = actionsToSequencer(actions, nowBeat, bars);
  const timeline = recentActionsWindow(actions, nowBeat, bars);
  const label = (row: (typeof captured.settings.rows)[number]) =>
    `${names.get(row.cardId) ?? "Missing card"}${row.pad !== undefined ? ` · Pad ${row.pad + 1}` : row.note !== undefined ? ` · ${midiNoteName(row.note)}` : ""}`;
  return <section className="mix-history event-history" aria-label="Recent actions">
    <header>
      <strong>Recent actions</strong>
      <label>Last
        <select aria-label="Capture bars" value={bars} onChange={(event) => setBars(Number(event.currentTarget.value))}>
          {[1, 2, 4].map((value) => <option key={value} value={value}>{value} {value === 1 ? "bar" : "bars"}</option>)}
        </select>
      </label>
      <span>{captured.eventCount} {captured.eventCount === 1 ? "note/pad" : "notes/pads"} · {captured.rowCount} {captured.rowCount === 1 ? "row" : "rows"}
        {captured.rowCount > captured.settings.rows.length ? ` (first ${captured.settings.rows.length} kept)` : ""}</span>
      <button className="toolbar-button primary" disabled={disabled || !captured.settings.rows.length}
        onClick={() => onCapture(bars)}>New Sequencer</button>
      <button className="toolbar-button" onClick={refresh} title="Update with the latest playing">Refresh</button>
      <button className="toolbar-button" aria-label="Close recent actions" onClick={close}>×</button>
    </header>
    {captured.settings.rows.length ? <div className="event-history-rows">
      {captured.settings.rows.map((row, index) => <div key={index} className="event-history-row">
        <span>{label(row)}</span>
        <span className="event-history-steps" aria-hidden="true">
          {row.steps.map((on, step) => <i key={step} className={on ? "on" : step % 4 === 0 ? "beat" : undefined} />)}
        </span>
      </div>)}
      <p>Placed on 16ths at the master BPM, raw feel kept: early/late offsets, velocity and held length ride along — dial Tightness/Swing on the Sequencer to straighten or swing it. Rows stay editable.</p>
    </div> : <p>Play some notes or pads, then Refresh — the last minute is remembered here.</p>}
    <div className="performance-timeline" aria-label="Actions timeline">
      <header>
        <strong>Actions timeline</strong>
        <span>{timeline.length} {timeline.length === 1 ? "action" : "actions"} · notes, knobs, mutes, scenes</span>
        {replaying
          ? <button className="toolbar-button" onClick={onStopReplay}>■ Stop replay</button>
          : <button className="toolbar-button primary" disabled={disabled || !timeline.length}
              onClick={() => onReplay(bars)}>▶ Replay actions</button>}
        <button className="toolbar-button" disabled={!actions.length} onClick={onClear}>Clear</button>
      </header>
      {timeline.length ? <ol>
        {timeline.map((event) => <li key={event.id}>
          <span className="performance-beat">bar {Math.floor(event.beat / 4) + 1} · {(event.beat % 4).toFixed(2)}</span>
          <span className="performance-kind">{event.kind}</span>
          <span className="performance-label">{event.label}
            {event.velocity !== undefined && event.velocity < 0.99
              ? ` · vel ${Math.round(event.velocity * 100)}%` : ""}
            {event.durationBeats !== undefined ? ` · ${event.durationBeats.toFixed(2)} beats` : ""}</span>
          <button className="toolbar-button" aria-label={`Shift ${event.label} earlier`}
            title="Move one 16th earlier" onClick={() => onShift(event.id, -1)}>◀</button>
          <button className="toolbar-button" aria-label={`Shift ${event.label} later`}
            title="Move one 16th later" onClick={() => onShift(event.id, 1)}>▶</button>
          <button className="toolbar-button" aria-label={`Delete ${event.label}`}
            title="Delete this action" onClick={() => onDelete(event.id)}>×</button>
        </li>)}
      </ol> : <p>Play, turn knobs, mute cards or launch a scene — the last minute lands here, editable before replay.</p>}
    </div>
  </section>;
}
