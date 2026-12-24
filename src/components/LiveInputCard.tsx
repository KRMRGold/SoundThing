import { useEffect, useRef, useState } from "react";
import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import CardKnob from "./CardKnob";
import ModeSegmented from "./ModeSegmented";
import {
  defaultLiveInput, type LiveInputChannel, type LiveInputSettings, type LiveInputSource,
} from "../audio/liveInput";
import {
  isLiveInputRunning, readLiveInputLevel, startLiveInput, stopLiveInput, updateLiveInput,
} from "../audio/liveInputEngine";

// Live Input: any mic/line/interface audio or tab audio as a wireable card.
// Start opens the stream (meter only); Monitor lets it through the
// wires — off by default so speakers do not feed back on open.
// Record loop / Print to Sound work with Monitor off: the capture
// feeds the downstream chain silently (Master sends held muted).
// The device choice is local to this browser, never saved in projects.
export default function LiveInputCard({ settings, onChange, onCapture, ...ports }: EffectCardPorts & {
  settings: LiveInputSettings;
  onChange: (changes: Partial<LiveInputSettings>) => void;
  /** Record loop (1 bar) / Print to Sound (4 bars) of the processed output. */
  onCapture?: (bars: number) => void;
}) {
  const id = ports.id;
  const [running, setRunning] = useState(() => isLiveInputRunning(id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [level, setLevel] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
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

  // Knobs/monitor/bypass reach the running stream immediately.
  useEffect(() => { updateLiveInput(id, settings); }, [id, settings]);

  // Meter while running; also notices a stream the browser ended.
  useEffect(() => {
    if (!running) { setLevel(0); return; }
    const timer = window.setInterval(() => {
      if (!isLiveInputRunning(id)) { setRunning(false); setLevel(0); return; }
      setLevel(readLiveInputLevel(id));
    }, 100);
    return () => window.clearInterval(timer);
  }, [id, running]);

  // Card deleted / device closed: release the mic.
  useEffect(() => () => stopLiveInput(id), [id]);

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

  const state = error ? error
    : !running ? "stopped — Start opens the input, Monitor lets it through"
    : settings.monitor ? "live through the wires — headphones recommended"
    : "input open, meter only — Record/Print capture silently, Monitor lets it through";

  return <EffectCard {...ports} kind="liveInput" bypass={settings.bypass}
    gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="live-input-top nodrag nopan nowheel">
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
    </div>
    <div className="live-input-meter nodrag nopan nowheel" role="meter" aria-label="Live input level"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
      <span style={{ width: `${Math.round(level * 100)}%` }} />
    </div>
    <div className="live-input-actions nodrag nopan nowheel">
      <button type="button" className="card-action" aria-pressed={running} disabled={busy}
        title={running ? "Close this input" : "Open this input (meter only until Monitor)"}
        onClick={() => {
          if (running) { stopLiveInput(id); setRunning(false); }
          else void start(settings, deviceId);
        }}>
        {busy ? "Opening…" : running ? "Stop input" : "Start input"}
      </button>
      <button type="button" className="card-action" aria-pressed={settings.monitor}
        title="Let the live signal through the wires. Feedback risk on speakers — headphones recommended. Mute turns this off."
        onClick={() => onChange({ monitor: !settings.monitor })}>
        Monitor
      </button>
      <button type="button" className="card-action" disabled={!running}
        title="Capture one bar of the processed live output into a new sound card — works with Monitor off (silent capture)"
        onClick={() => onCapture?.(1)}>
        Record loop
      </button>
      <button type="button" className="card-action" disabled={!running}
        title="Capture four bars of the processed live output, downstream effects included — works with Monitor off (silent capture)"
        onClick={() => onCapture?.(4)}>
        Print to Sound
      </button>
    </div>
    <div className="delay-time nodrag nopan nowheel">
      <output aria-label="Live input state">{state}</output>
    </div>
    <EffectKnobs>
      <CardKnob label="Trim" modulationParameter="liveGain" resetValue={defaultLiveInput.gainDb}
        min={-24} max={24} step={1} value={settings.gainDb}
        display={`${settings.gainDb > 0 ? "+" : ""}${settings.gainDb} dB`}
        title="Input trim before the gate and wires"
        onChange={(gainDb) => onChange({ gainDb: Math.round(gainDb) })} />
      <CardKnob label="Gate" modulationParameter="liveGate" resetValue={defaultLiveInput.gateDb}
        min={-60} max={-6} step={1} value={settings.gateDb}
        display={settings.gateDb <= -60 ? "Off" : `${settings.gateDb} dB`}
        title="Noise gate threshold — below this the input closes"
        onChange={(gateDb) => onChange({ gateDb: Math.round(gateDb) })} />
      <CardKnob label="Monitor" modulationParameter="liveMonitor" resetValue={defaultLiveInput.monitorDb}
        min={-24} max={0} step={1} value={settings.monitorDb}
        display={`${settings.monitorDb} dB`}
        title="Level through the wires while Monitor is on, and the silent Record/Print capture level while it is off"
        onChange={(monitorDb) => onChange({ monitorDb: Math.round(monitorDb) })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
