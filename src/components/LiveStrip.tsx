import { useEffect, useRef, useState } from "react";
import ModeSegmented from "./ModeSegmented";
import type { LiveInputChannel, LiveInputSettings, LiveInputSource } from "../audio/liveInput";
import {
  isLiveInputRunning, readLiveInputLevel, startLiveInput, stopLiveInput, updateLiveInput,
} from "../audio/liveInputEngine";

// Live strip and Live tool on a sound card, Live tool on a blank
// card:
// the same live source as the Live Input card, feeding this card's
// own channel so it mixes with the sample and goes through the
// card's wires/effects. Start opens the stream (meter only);
// Monitor lets it through — off by default, Mute turns it off.
// Record loop / Print capture the processed output, silent capture
// with Monitor off included. Device choice is browser-local.
// A blank card recording a Live take becomes a sample card: the strip
// unmounts and remounts on the same card id. Only stop the stream if
// no strip for this card remounts right away (toggle close / delete).
const mountedStrips = new Set<string>();

// Loop-takes state lives outside the component: the first capture
// turns the blank card into a sound card and remounts the strip, and
// the recording loop must survive that.
type LoopTakesState = { enabled: boolean; recording: boolean; recorded: number; stop: boolean };
const loopTakesByCard = new Map<string, LoopTakesState>();
function loopTakesState(id: string): LoopTakesState {
  let state = loopTakesByCard.get(id);
  if (!state) {
    state = { enabled: false, recording: false, recorded: 0, stop: false };
    loopTakesByCard.set(id, state);
  }
  return state;
}

export default function LiveStrip({ id, settings, onChange, onCapture, previewOnly = false, tool = false }: {
  id: string;
  settings: LiveInputSettings;
  onChange: (changes: Partial<LiveInputSettings>) => void;
  onCapture?: (bars: number) => Promise<void> | void;
  previewOnly?: boolean;
  /** Live tool view: capture lands on this same card. */
  tool?: boolean;
}) {
  const [running, setRunning] = useState(() => isLiveInputRunning(id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [level, setLevel] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  // Loop takes (Live tool): keep capturing one-bar passes, each
  // stacking as a take lane, until Stop or the 16-lane cap.
  const [, setLoopTick] = useState(0);
  const loopState = loopTakesState(id);
  const loopTakes = loopState.enabled;
  const takesRecorded = loopState.recorded;
  const loopRecording = loopState.recording;
  const setLoopTakes = (update: (on: boolean) => boolean) => {
    loopState.enabled = update(loopState.enabled);
    setLoopTick((tick) => tick + 1);
  };
  const storageKey = `soundthing-live-input-device:${id}`;
  const [deviceId, setDeviceId] = useState(() => {
    try { return localStorage.getItem(storageKey) ?? ""; } catch { return ""; }
  });
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const refreshDevices = () => {
    navigator.mediaDevices?.enumerateDevices()
      .then((all) => setDevices(all.filter((device) => device.kind === "audioinput")))
      .catch(() => {});
  };
  useEffect(() => {
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshDevices);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refreshDevices);
  }, []);

  useEffect(() => { updateLiveInput(id, settings); }, [id, settings]);

  useEffect(() => {
    if (!running) { setLevel(0); return; }
    const timer = window.setInterval(() => {
      if (!isLiveInputRunning(id)) { setRunning(false); setLevel(0); return; }
      setLevel(readLiveInputLevel(id));
      if (loopTakesState(id).recording) setLoopTick((tick) => tick + 1);
    }, 100);
    return () => window.clearInterval(timer);
  }, [id, running]);

  useEffect(() => {
    mountedStrips.add(id);
    return () => {
      mountedStrips.delete(id);
      window.setTimeout(() => { if (!mountedStrips.has(id)) stopLiveInput(id); }, 300);
    };
  }, [id]);

  const start = async (next: LiveInputSettings, device: string) => {
    setBusy(true);
    setError("");
    try {
      await startLiveInput(id, next, device);
      setRunning(true);
      refreshDevices();
    } catch (caught) {
      setRunning(false);
      setError(caught instanceof Error ? caught.message : "Could not open that input.");
    } finally {
      setBusy(false);
    }
  };

  const changeSource = (source: LiveInputSource) => {
    const next = { ...settings, source };
    onChange({ source });
    if (running) void start(next, deviceId);
  };
  const changeChannel = (channel: LiveInputChannel) => {
    const next = { ...settings, channel };
    onChange({ channel });
    if (running) void start(next, deviceId);
  };
  const changeDevice = (nextDevice: string) => {
    setDeviceId(nextDevice);
    try { localStorage.setItem(storageKey, nextDevice); } catch { /* private mode */ }
    if (running) void start(settingsRef.current, nextDevice);
  };

  const recordLoopTakes = async () => {
    const state = loopTakesState(id);
    if (state.recording) { state.stop = true; return; }
    state.stop = false;
    state.recording = true;
    state.recorded = 0;
    setLoopTick((tick) => tick + 1);
    try {
      while (!state.stop && state.recorded < 16) {
        await onCapture?.(1);
        state.recorded += 1;
      }
    } finally {
      state.recording = false;
      setLoopTick((tick) => tick + 1);
    }
  };

  const state = error ? error
    : loopRecording ? `loop-recording takes — ${takesRecorded} stacked so far, Stop takes ends after this pass`
    : !running ? "stopped — Start opens the input, Monitor lets it through"
    : settings.monitor ? "live through this card's wires — headphones recommended"
    : "input open, meter only — Record/Print capture silently, Monitor lets it through";

  return <div className="live-strip nodrag nopan nowheel" role="group" aria-label="Live input">
    <div className="live-strip-row">
      <span className="live-strip-label" title={tool
        ? "Live tool: Record loop / Print to Sound land the take on this card"
        : "Play a live source through this card, mixed with its sample and wires"}>{tool ? "Live tool" : "Live"}</span>
      <button type="button" className="card-action" aria-pressed={running} disabled={busy || previewOnly}
        title={running ? "Close this input" : "Open this input (meter only until Monitor)"}
        onClick={() => {
          if (running) { stopLiveInput(id); setRunning(false); }
          else void start(settings, deviceId);
        }}>
        {busy ? "Opening…" : running ? "Stop input" : "Start input"}
      </button>
      <button type="button" className="card-action" aria-pressed={settings.monitor} disabled={previewOnly}
        title="Let the live signal through this card's wires. Feedback risk on speakers — headphones recommended. Mute turns this off."
        onClick={() => onChange({ monitor: !settings.monitor })}>
        Monitor
      </button>
      <ModeSegmented label="Live input source" value={settings.source} onChange={changeSource}
        options={[
          { value: "mic", label: "Mic / Line", title: "Any microphone, instrument, or interface input — raw signal, no browser processing" },
          { value: "tab", label: "Tab audio", title: "Share a tab's audio (what's playing)" },
        ]} />
      {settings.source !== "tab" && <label className="effect-option">Device
        <select aria-label="Live input device" value={deviceId}
          onChange={(event) => changeDevice(event.currentTarget.value)}>
          <option value="">System default</option>
          {devices.filter((device) => device.deviceId && device.deviceId !== "default")
            .map((device, index) => <option key={device.deviceId} value={device.deviceId}>
              {device.label || `Input ${index + 1}`}
            </option>)}
        </select>
      </label>}
      {settings.source !== "tab" && <label className="effect-option">Channel
        <select aria-label="Live input channel" value={settings.channel}
          onChange={(event) => changeChannel(event.currentTarget.value as LiveInputChannel)}>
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
        </select>
      </label>}
      {tool && <button type="button" className="card-action" aria-pressed={loopTakes}
        disabled={previewOnly || loopRecording}
        title="Loop takes: Record loop keeps capturing one-bar passes, each stacking as a take lane for comping, until you stop it (16 max)"
        onClick={() => setLoopTakes((on) => !on)}>
        Loop takes
      </button>}
      <button type="button" className="card-action" aria-pressed={loopRecording}
        disabled={!running || previewOnly}
        title={loopTakes && tool
          ? "Loop-record takes: each one-bar pass stacks as a take lane; press again to stop after the current pass"
          : tool
          ? "Capture one bar of the processed output (live + sample, downstream effects included) onto this card — works with Monitor off (silent capture)"
          : "Capture one bar of the processed output (live + sample, downstream effects included) into a print beside this card — works with Monitor off (silent capture)"}
        onClick={() => { if (loopRecording || (loopTakes && tool)) void recordLoopTakes(); else void onCapture?.(1); }}>
        {loopRecording ? `■ Stop takes (${takesRecorded})` : "Record loop"}
      </button>
      <button type="button" className="card-action" disabled={!running || previewOnly}
        title={tool
          ? "Capture four bars of the processed output, downstream effects included, onto this card — works with Monitor off (silent capture)"
          : "Capture four bars of the processed output, downstream effects included, into a print beside this card — works with Monitor off (silent capture)"}
        onClick={() => onCapture?.(4)}>
        Print to Sound
      </button>
    </div>
    <div className="live-strip-row live-strip-levels">
      <div className="live-input-meter" role="meter" aria-label="Live input level"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
        <span style={{ width: `${Math.round(level * 100)}%` }} />
      </div>
      <label className="live-strip-slider" title="Input trim before the gate and wires">Trim
        <input type="range" aria-label="Live trim" min={-24} max={24} step={1} value={settings.gainDb}
          onChange={(event) => onChange({ gainDb: event.currentTarget.valueAsNumber })} />
        <output>{settings.gainDb > 0 ? "+" : ""}{settings.gainDb} dB</output>
      </label>
      <label className="live-strip-slider" title="Noise gate threshold — below this the input closes">Gate
        <input type="range" aria-label="Live gate" min={-60} max={-6} step={1} value={settings.gateDb}
          onChange={(event) => onChange({ gateDb: event.currentTarget.valueAsNumber })} />
        <output>{settings.gateDb <= -60 ? "Off" : `${settings.gateDb} dB`}</output>
      </label>
      <label className="live-strip-slider" title="Level through the wires while Monitor is on, and the silent Record/Print capture level while it is off">Level
        <input type="range" aria-label="Live monitor level" min={-24} max={0} step={1} value={settings.monitorDb}
          onChange={(event) => onChange({ monitorDb: event.currentTarget.valueAsNumber })} />
        <output>{settings.monitorDb} dB</output>
      </label>
    </div>
    <output className="live-strip-state" aria-label="Live input state">{state}</output>
  </div>;
}
