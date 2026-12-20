import { useContext, useId, useState } from "react";
import { loopCaptureContext } from "./loopCaptureContext";
import type { CaptureStatus } from "./useLoopCapture";
import { isOverdubSource, type OverdubSource } from "../audio/overdub";
import { defaultBlankLoop, isBlankLoopSettings, loopBarCounts, type BlankLoopSettings } from "../audio/loopRecordingSettings";
import type { LoopMidiBindings } from "../audio/loopMidi";
import LoopMidiControl, { loopMidiContext } from "./LoopMidiControl";
import RecordingPreview from "./RecordingPreview";

function ActiveLoopCapture({ capture }: { capture: CaptureStatus }) {
  const { cancel, stop, retry } = useContext(loopCaptureContext);
  const labels = capture.padIndex !== undefined
    ? {
        preparing: "Preparing input…", waiting: "Waiting…", recording: `Recording pad ${capture.padIndex + 1}…`,
        finishing: "Saving pad…", retry: "Pad take ready",
      }
    : capture.overdub
    ? {
        preparing: "Preparing input…", waiting: "Armed · starts on the next loop", recording: "Recording layer · one loop",
        finishing: "Adding layer…", retry: "Layer ready to save",
      }
    : {
        preparing: "Preparing input…", waiting: capture.countIn ? `Count-in · ${capture.countIn} ${capture.countIn === 1 ? "bar" : "bars"}…` : "Waiting for the bar…", recording: "Recording loop…",
        finishing: "Saving loop…", retry: "Loop ready",
      };
  return <div className="loop-capture-row" data-phase={capture.phase}>
      <span role="status">{labels[capture.phase]}</span>
      {capture.phase === "recording" && !capture.fixed &&
        <button type="button" className="card-action loop-record-active" onClick={stop}>
          {capture.padIndex !== undefined ? "Stop and save pad" : capture.resample ? "Stop and save" : "Stop and loop"}</button>}
      {capture.phase === "retry" && <button type="button" className="card-action" onClick={retry}>Keep take</button>}
      {capture.phase !== "finishing" &&
        <button type="button" className="card-action" onClick={cancel}>Cancel take</button>}
      {capture.preview && <RecordingPreview source={capture.preview} />}
  </div>;
}

export type LoopCaptureControlProps = {
  id: string;
  settings?: BlankLoopSettings;
  bindings?: LoopMidiBindings;
  defaultOpen?: boolean;
  onSettingsChange: (settings: BlankLoopSettings) => void;
};

export default function LoopCaptureControl({ id, settings = defaultBlankLoop, bindings, defaultOpen, onSettingsChange }: LoopCaptureControlProps) {
  const { status, start } = useContext(loopCaptureContext);
  const { cancel } = useContext(loopMidiContext);
  if (status?.cardId === id) return <ActiveLoopCapture capture={status} />;

  const { source, bars } = settings;
  return <details className="loop-capture" open={defaultOpen} onToggle={(event) => {
    if (!event.currentTarget.open) cancel(id);
  }}>
    <summary>Record loop</summary>
    <div className="source-options">
      <label>Input <select aria-label="Loop input" value={source} onChange={(event) =>
        onSettingsChange({ ...settings, source: event.target.value === "mic" ? "mic" : event.target.value === "resample" ? "resample" : "master" })}>
        <option value="master">SoundThing mix</option>
        <option value="resample">Resample master (WAV)</option>
        <option value="mic">Mic / audio input</option>
      </select></label>
      <label>Length <select aria-label="Loop length" value={bars} onChange={(event) => {
        const choice = { ...settings, bars: Number(event.target.value) };
        if (isBlankLoopSettings(choice)) onSettingsChange(choice);
      }}>
        {loopBarCounts.map((count) => <option key={count} value={count}>
          {count === 0 ? "Manual" : `${count} ${count === 1 ? "bar" : "bars"}`}
        </option>)}
      </select></label>
      <button type="button" className="card-action" disabled={status !== null} onClick={() => void start(id, { source, bars })}>
        {source === "resample" ? (bars ? "Arm resample" : "Start resampling") : bars ? "Arm loop" : "Start loop recording"}
      </button>
    </div>
    <LoopMidiControl id={id} bindings={bindings} blank />
  </details>;
}

export function OverdubControl({ id, loop, playing, layerCount, source = "otherCards", onSourceChange, onRecord, onUndo }: {
  id: string; loop: boolean; playing: boolean; layerCount: number; source?: OverdubSource;
  onSourceChange: (source: OverdubSource) => void; onRecord: () => void; onUndo: () => void;
}) {
  const { status, inputs, notice } = useContext(loopCaptureContext);
  const hintId = useId();
  const choices = inputs.filter((input) => input.id !== id);
  const selected = choices.find((input) => source === `card:${input.id}`);
  const inputMissing = source.startsWith("card:") && !selected;

  const capture = status?.cardId === id ? status : null;
  const hint = !loop ? "Set Mode to Loop to record layers."
    : inputMissing ? "Choose a recording source." : status ? "A take is in progress."
    : !playing ? "Rec starts playback and adds one layer on the next pass." : notice?.cardId === id ? notice.text : "Starts on the next loop and records one pass.";
  // R3 transport strip: Rec + From sit inline in the card transport row
  // (display:contents via .transport-strip .loop-overdub); hint/history and
  // active-capture rows wrap to a reserved full-width line below, so
  // toggling Mode/SYNC or starting a take never shifts the row.
  return <div className="loop-overdub nodrag nopan nowheel" role="group" aria-label="Overdub layers">
    <button type="button" className="card-action transport-rec" aria-label="Add layer"
      title={playing ? "Record one layer on the next loop" : "Start playback and record one layer on the next loop"}
      disabled={!loop || status !== null || inputMissing}
      aria-describedby={hintId} onClick={onRecord}>● Rec</button>
    <label className="overdub-source">From
      <select aria-label="Record from" disabled={!loop || status !== null} value={source} onChange={(event) => {
        if (isOverdubSource(event.target.value)) onSourceChange(event.target.value);
      }}>
        {inputMissing && <option value={source} disabled>Input removed</option>}
        <option value="otherCards">Other cards</option>
        <option value="mic">Mic / audio input</option>
        {choices.length > 0 && <optgroup label="Choose a card">
          {choices.map((input) => <option key={input.id} value={`card:${input.id}`}>{input.label}</option>)}
        </optgroup>}
      </select>
    </label>
    <div className="transport-strip-note">
      <small id={hintId} className="overdub-hint" role={notice?.cardId === id ? "status" : undefined}>{hint}</small>
      {layerCount > 0 && <span className="overdub-history">
        <span role="status">{layerCount} {layerCount === 1 ? "layer" : "layers"}</span>
        <button type="button" className="card-action" disabled={status !== null} onClick={onUndo}>Undo last layer</button>
      </span>}
    </div>
    {capture && <ActiveLoopCapture capture={capture} />}
  </div>;
}

// Per-pad recording: every pad, empty ones included. Manual start/stop;
// the take replaces the selected pad's sound (voice settings kept).
export function PadRecordControl({ id, padIndex, filled }: { id: string; padIndex: number; filled: boolean }) {
  const { status, start, inputs, notice } = useContext(loopCaptureContext);
  const [source, setSource] = useState<OverdubSource>("mic");
  const choices = inputs.filter((input) => input.id !== id);
  const inputMissing = source.startsWith("card:") && !choices.some((input) => source === `card:${input.id}`);
  const capture = status?.cardId === id ? status : null;
  return <div className="pad-record nodrag nopan nowheel" role="group" aria-label={`Record pad ${padIndex + 1}`}>
    <button type="button" className="card-action transport-rec" aria-label={`Record pad ${padIndex + 1}`}
      title={filled ? "Record over this pad" : "Record onto this empty pad"}
      disabled={status !== null || inputMissing}
      onClick={() => void start(id, source.startsWith("card:")
        ? { source: "card", padIndex, rackId: id, sourceCardId: source.slice(5) }
        : { source: source === "mic" ? "mic" : "otherCards", padIndex, rackId: id })}>● Rec pad {padIndex + 1}</button>
    <label className="overdub-source">From
      <select aria-label="Record pad from" disabled={status !== null} value={source} onChange={(event) => {
        if (isOverdubSource(event.target.value)) setSource(event.target.value);
      }}>
        {inputMissing && <option value={source} disabled>Input removed</option>}
        <option value="mic">Mic / audio input</option>
        <option value="otherCards">Other cards</option>
        {choices.length > 0 && <optgroup label="Choose a card">
          {choices.map((input) => <option key={input.id} value={`card:${input.id}`}>{input.label}</option>)}
        </optgroup>}
      </select>
    </label>
    {capture && <ActiveLoopCapture capture={capture} />}
    {!capture && notice?.cardId === id && <small role="status">{notice.text}</small>}
  </div>;
}
