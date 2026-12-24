import { flushSync } from "react-dom";
import { captureCards } from "../audio/cardMixer";
import { createRecordingMonitor, type RecordingPreviewSource } from "../audio/recordingMonitor";
import { useContext, useEffect, useId, useRef, useState } from "react";
import { loopCaptureContext } from "./loopCaptureContext";
import type { CaptureStatus } from "./useLoopCapture";
import { isOverdubMode, isOverdubSource, overdubModeLabels, overdubModes, type OverdubMode, type OverdubSource } from "../audio/overdub";
import { defaultBlankLoop, isBlankLoopSettings, loopBarCounts, type BlankLoopSettings } from "../audio/loopRecordingSettings";
import type { LoopMidiBindings } from "../audio/loopMidi";
import LoopMidiControl from "./LoopMidiControl";
import RecordingPreview from "./RecordingPreview";
import type { LiveInputChannel } from "../audio/liveInput";

function ActiveLoopCapture({ capture, blank = false }: { capture: CaptureStatus; blank?: boolean }) {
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
  if (blank) {
    // Blank sound card recorder (Alex): the live waveform is the card's
    // waveform area and one button toggles Record/Stop; the take lands
    // on this same card.
    return <div className="blank-recorder active" data-phase={capture.phase}>
      {capture.preview
        ? <RecordingPreview source={capture.preview} />
        : <div className="blank-recorder-wave" role="img" aria-label="Recording waveform" />}
      <div className="blank-recorder-row">
        <span role="status">{labels[capture.phase]}</span>
        {capture.phase === "recording" && !capture.fixed &&
          <button type="button" className="card-action blank-record-button loop-record-active"
            aria-label={capture.resample ? "Stop and save" : "Stop and loop"} onClick={stop}>■ Stop</button>}
        {capture.phase === "retry" && <button type="button" className="card-action" onClick={retry}>Keep take</button>}
        {capture.phase !== "finishing" &&
          <button type="button" className="card-action" onClick={cancel}>Cancel take</button>}
      </div>
    </div>;
  }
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
  onSettingsChange: (settings: BlankLoopSettings) => void;
};

export default function LoopCaptureControl({ id, settings = defaultBlankLoop, bindings, onSettingsChange }: LoopCaptureControlProps) {
  const { status, start } = useContext(loopCaptureContext);
  // Chosen recording device is a local browser preference (ids mean
  // nothing on another machine), like Live Input's device choice.
  const storageKey = `soundthing-blank-record-device:${id}`;
  const [deviceId, setDeviceId] = useState(() => {
    try { return localStorage.getItem(storageKey) ?? ""; } catch { return ""; }
  });
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    const refresh = () => {
      navigator.mediaDevices?.enumerateDevices()
        .then((all) => setDevices(all.filter((device) => device.kind === "audioinput")))
        .catch(() => {});
    };
    refresh();
    navigator.mediaDevices?.addEventListener?.("devicechange", refresh);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refresh);
  }, []);
  if (status?.cardId === id) return <ActiveLoopCapture capture={status} blank />;

  const { source, bars } = settings;
  const channel = settings.channel ?? "stereo";
  const action = source === "resample" ? (bars ? "Arm resample" : "Start resampling") : bars ? "Arm loop" : "Start loop recording";
  // One Record button on the blank sound card (Alex): press to record,
  // the live waveform draws above it, Stop lands the take on this card.
  // Input/length stay beside it; no separate recorder card or disclosure.
  return <div className="blank-recorder">
    <div className="blank-recorder-wave" role="img" aria-label="Recording waveform" />
    <div className="blank-recorder-row">
      <button type="button" className="card-action blank-record-button" disabled={status !== null}
        aria-label={action}
        title={bars ? `Record ${bars} ${bars === 1 ? "bar" : "bars"} starting on the next bar, into this card`
          : "Record into this card; press Stop when done"}
        onClick={() => void start(id, { source, bars, channel, ...(source === "mic" && deviceId ? { deviceId } : {}) })}>● Record</button>
      <label>Input <select aria-label="Loop input" value={source} onChange={(event) =>
        onSettingsChange({ ...settings, source: event.target.value as BlankLoopSettings["source"] })}>
        <option value="master">SoundThing mix</option>
        <option value="resample">Resample master (WAV)</option>
        <option value="mic">Mic / audio input</option>
        <option value="tab">Browser tab audio</option>
      </select></label>
      <label>Length <select aria-label="Loop length" value={bars} onChange={(event) => {
        const choice = { ...settings, bars: Number(event.target.value) };
        if (isBlankLoopSettings(choice)) onSettingsChange(choice);
      }}>
        {loopBarCounts.map((count) => <option key={count} value={count}>
          {count === 0 ? "Manual" : `${count} ${count === 1 ? "bar" : "bars"}`}
        </option>)}
      </select></label>
    </div>
    {source === "mic" && <div className="blank-recorder-row">
      <label>Device <select aria-label="Recording device" value={deviceId}
        title="Which input to record from. Enabled inputs mixes the inputs enabled in Settings; a named device records that input alone."
        onChange={(event) => {
          setDeviceId(event.target.value);
          try { localStorage.setItem(storageKey, event.target.value); } catch { /* private mode */ }
        }}>
        <option value="">Enabled inputs / default</option>
        {devices.filter((device) => device.deviceId && device.deviceId !== "default")
          .map((device, index) => <option key={device.deviceId} value={device.deviceId}>
            {device.label || `Input ${index + 1}`}
          </option>)}
      </select></label>
      <label>Channel <select aria-label="Recording channel" value={channel}
        title="Which channels of the chosen device feed the take"
        onChange={(event) => onSettingsChange({ ...settings, channel: event.target.value as LiveInputChannel })}>
        <option value="stereo">Stereo 1–2</option>
        <option value="left">Input 1</option>
        <option value="right">Input 2</option>
        <option value="input3">Input 3</option>
        <option value="input4">Input 4</option>
        <option value="input5">Input 5</option>
        <option value="input6">Input 6</option>
        <option value="input7">Input 7</option>
        <option value="input8">Input 8</option>
        <option value="pair34">Stereo 3–4</option>
        <option value="pair56">Stereo 5–6</option>
        <option value="pair78">Stereo 7–8</option>
      </select></label>
    </div>}
    {source === "tab" && <small className="blank-recorder-note">
      Press Record, then pick a tab and tick “Share tab audio” — what's playing there records into this card.
    </small>}
    <LoopMidiControl id={id} bindings={bindings} blank />
  </div>;
}

// Tap exactly the signal used by overdub. Never request microphone access
// for a meter. The recorder supplies its own monitor once capture begins.
function InputLevel({ id, card, preview }: { id: string; card?: string; preview?: RecordingPreviewSource }) {
  const ref = useRef<HTMLMeterElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || (!card && !preview)) return;
    const tap = !preview && card ? captureCards(id, card) : undefined;
    const monitor = tap && createRecordingMonitor(tap.input.context);
    if (tap && monitor) tap.input.connect(monitor.input);
    const source = preview ?? monitor;
    const timer = window.setInterval(() => {
      if (!document.hidden && source) element.value = Math.sqrt(source.readPeak());
    }, 80);
    return () => { window.clearInterval(timer); tap?.dispose(); monitor?.dispose(); };
  }, [id, card, preview]);
  return <meter ref={ref} min={0} max={1} aria-label="Recording input level" title="Incoming audio level" />;
}

// Keep the selected source mounted. Large sessions otherwise create a full
// copy of the input list in every card, even when no picker is in use.
function useRecordingChoices(id: string, source: OverdubSource) {
  const { inputs } = useContext(loopCaptureContext);
  const [expanded, setExpanded] = useState(false);
  const selected = source.startsWith("card:")
    ? inputs.find(input => input.id !== id && input.id === source.slice(5)) : undefined;
  const large = inputs.length > 16;
  const choices = !large || expanded ? inputs.filter(input => input.id !== id) : selected ? [selected] : [];
  // Native menus may snapshot options before the subsequent focus event.
  const picker = large ? {
    onPointerDown: () => { if (!expanded) flushSync(() => setExpanded(true)); },
    onFocus: () => setExpanded(true),
    onBlur: () => setExpanded(false),
  } : {};
  return { choices, selected, picker, inputMissing: source.startsWith("card:") && !selected };
}

export function OverdubControl({ id, loop, playing, layerCount, source = "otherCards", mode = "add", onSourceChange, onModeChange, onRecord, onUndo, onExtract }: {
  id: string; loop: boolean; playing: boolean; layerCount: number; source?: OverdubSource; mode?: OverdubMode;
  onSourceChange: (source: OverdubSource) => void; onModeChange?: (mode: OverdubMode) => void;
  onRecord: () => void; onUndo: () => void; onExtract?: () => void;
}) {
  const { status, notice } = useContext(loopCaptureContext);
  const hintId = useId();
  const { choices, selected, picker, inputMissing } = useRecordingChoices(id, source);

  const capture = status?.cardId === id ? status : null;
  const hint = !loop ? "Set Mode to Loop to record layers."
    : inputMissing ? "Choose a recording source." : status ? "A take is in progress."
    : notice?.cardId === id ? notice.text : selected ? "Play " + selected.label + " to feed the next loop pass."
    : !playing ? "Rec starts playback and adds one layer on the next pass." : "Starts on the next loop and records one pass.";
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
      <select {...picker} aria-label="Record from" title="Choose the input for the next loop layer" disabled={status !== null} value={source} onChange={(event) => {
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
      {loop && (selected || capture?.preview) && <InputLevel id={id} card={selected?.id} preview={capture?.preview} />}
      <small id={hintId} title={hint} className="overdub-hint" role={notice?.cardId === id ? "status" : undefined}>{hint}</small>
      {loop && <label className="overdub-source">Layer
        <select aria-label="Layer combine" title="How the next pass combines: Add stacks, Multiply ×2 doubles the loop with the layer on the second copy, Replace swaps the loop audio, Punch replaces only where the input plays, Feedback decay fades the old loop to 70% under each pass"
          disabled={status !== null} value={mode} onChange={(event) => {
            if (isOverdubMode(event.target.value)) onModeChange?.(event.target.value);
          }}>
          {overdubModes.map((entry) => <option key={entry} value={entry}>{overdubModeLabels[entry]}</option>)}
        </select>
      </label>}
      {layerCount > 0 && <span className="overdub-history">
        <span role="status">{layerCount} {layerCount === 1 ? "layer" : "layers"}</span>
        {onExtract && <button type="button" className="card-action" disabled={status !== null}
          title="Spawn the last recorded layer as its own card; this loop keeps it too" onClick={onExtract}>Extract layer</button>}
        <button type="button" className="card-action" disabled={status !== null} onClick={onUndo}>Undo last layer</button>
      </span>}
    </div>
    {capture && <ActiveLoopCapture capture={capture} />}
  </div>;
}

// Per-pad recording: every pad, empty ones included. Manual start/stop;
// the take replaces the selected pad's sound (voice settings kept).
export function PadRecordControl({ id, padIndex, filled }: { id: string; padIndex: number; filled: boolean }) {
  const { status, start, notice } = useContext(loopCaptureContext);
  const [source, setSource] = useState<OverdubSource>("mic");
  const { choices, picker, inputMissing } = useRecordingChoices(id, source);
  const capture = status?.cardId === id ? status : null;
  return <div className="pad-record nodrag nopan nowheel" role="group" aria-label={`Record pad ${padIndex + 1}`}>
    <button type="button" className="card-action transport-rec" aria-label={`Record pad ${padIndex + 1}`}
      title={filled ? "Record over this pad" : "Record onto this empty pad"}
      disabled={status !== null || inputMissing}
      onClick={() => void start(id, source.startsWith("card:")
        ? { source: "card", padIndex, rackId: id, sourceCardId: source.slice(5) }
        : { source: source === "mic" ? "mic" : "otherCards", padIndex, rackId: id })}>● Rec pad {padIndex + 1}</button>
    <label className="overdub-source">From
      <select {...picker} aria-label="Record pad from" disabled={status !== null} value={source} onChange={(event) => {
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
