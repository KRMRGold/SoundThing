import { useState } from "react";
import { maxSilenceMs, type AudioRegion, type SilenceEdit } from "../audio/sampleEditing";

// Compact edit controls (design A): Silence / Keep sit in the same row as
// Trim silence, and the Gap button beside Keep toggles the Make gap strip
// under that row (Alex: revealed on demand, not always taking card height).
export default function SilenceControls({ start, end, duration = end, parts, readPlayhead, onApply, onKeepSelection, pad = false }: {
  start: number;
  end: number;
  duration?: number;
  parts?: AudioRegion[];
  readPlayhead?: () => number | null;
  onApply: (edit: SilenceEdit) => void;
  onKeepSelection?: () => void;
  pad?: boolean;
}) {
  const [time, setTime] = useState<string | undefined>();
  const [position, setPosition] = useState<string>();
  const [length, setLength] = useState("50");
  const [smoothEdges, setSmoothEdges] = useState(true);
  const [gapOpen, setGapOpen] = useState(false);
  const gapStart = pad ? start : 0;
  const gapEnd = pad ? end : duration;
  const trimmed = !pad && (start > 0 || end < duration);
  const joins = parts?.slice(0, -1) ?? [];
  const positions = [
    { value: "-1", label: "At a time" },
    ...(trimmed ? [{ value: "before", label: "Before selection" }, { value: "after", label: "After selection" }] : []),
    ...joins.map((part, index) => ({ value: String(index), label: `After region ${index + 1} · ${part.name}` })),
  ];
  const mode = positions.some(({ value }) => value === position) ? position! : joins.length ? "0" : trimmed ? "after" : "-1";
  const afterRegion = Number(mode);
  const timeValue = time ?? ((start + end) / 2).toFixed(4);
  const at = mode === "before" ? start : mode === "after" ? end : timeValue === "" ? NaN : Number(timeValue);
  const lengthMs = Number(length);
  const valid = Number.isInteger(lengthMs) && lengthMs >= 1 && lengthMs <= maxSilenceMs && (afterRegion >= 0 || (at >= gapStart && at <= gapEnd));
  const insertAt = afterRegion >= 0 ? gapStart + (parts ?? []).slice(0, afterRegion + 1).reduce((total, part) => total + part.end - part.start, 0) : at;
  const seconds = (value: number) => Number(value.toFixed(3)).toString();
  const stepGap = (delta: number) => {
    const current = Number.isFinite(lengthMs) ? lengthMs : 50;
    setLength(String(Math.max(1, Math.min(maxSilenceMs, current + delta))));
  };

  return <>
    <span className="edit-divider" aria-hidden="true" />
    <button type="button" className="card-action nodrag nopan nowheel" disabled={end <= start}
      aria-label={pad ? "Silence pad" : "Silence selection"}
      title={pad ? "Silence this pad, keeping its timing" : "Silence the selected audio, keeping its timing"}
      onClick={() => onApply({ silenceSelection: true, smoothEdges })}>Silence</button>
    {onKeepSelection && <button type="button" className="card-action nodrag nopan nowheel" disabled={!trimmed || end <= start}
      aria-label="Keep selection"
      title="Keep only the selected range; Undo restores the original"
      onClick={onKeepSelection}>Keep</button>}
    <button type="button" className="card-action nodrag nopan nowheel" aria-label="Gap" aria-expanded={gapOpen}
      title="Insert silence without deleting audio. Audio after the insertion moves later."
      onClick={() => setGapOpen((open) => !open)}>Gap {gapOpen ? "▴" : "▾"}</button>
    {gapOpen && <div className="make-gap nodrag nopan nowheel" role="group" aria-label="Make gap">
      <span className="make-gap-label" title="Insert silence without deleting audio. Audio after the insertion moves later.">Make gap</span>
      {positions.length > 1 && <select aria-label="Position" value={mode} onChange={(event) => setPosition(event.target.value)}>
        {positions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>}
      {mode === "-1" && <>
        <label className="make-gap-at">At <input aria-label="At (s)" type="number" min={gapStart} max={gapEnd} step="any" value={timeValue}
          onChange={(event) => setTime(event.target.value)} /> s</label>
        {readPlayhead && <button type="button" className="card-action" onClick={() => {
          const position = readPlayhead();
          if (position !== null && position >= gapStart && position <= gapEnd) setTime(position.toFixed(4));
        }}>Use playhead</button>}
      </>}
      <span className="gap-stepper" role="group" aria-label="Gap length">
        <button type="button" className="card-action" aria-label="Decrease gap" onClick={() => stepGap(-10)}>−</button>
        <input aria-label="Gap (ms)" type="number" min="1" max={maxSilenceMs} value={length}
          onChange={(event) => setLength(event.target.value)} />
        <span aria-hidden="true">ms</span>
        <button type="button" className="card-action" aria-label="Increase gap" onClick={() => stepGap(10)}>+</button>
      </span>
      <button type="button" className="card-action" aria-label="Insert gap" disabled={!valid} onClick={() =>
        onApply(afterRegion >= 0 ? { lengthMs, smoothEdges, afterRegion } : { lengthMs, smoothEdges, at })}>Insert</button>
      <label className="smooth-edges"><input type="checkbox" checked={smoothEdges}
        onChange={(event) => setSmoothEdges(event.target.checked)} /> Smooth edges</label>
      {valid && <span className="gap-readout" aria-live="polite"
        title={`At ${seconds(insertAt)} s · ${seconds(lengthMs / 1000)} s of silence`}>
        → {seconds(gapEnd - gapStart + lengthMs / 1000)} s</span>}
    </div>}
  </>;
}
