import { useCallback, useEffect, useRef, useState } from "react";
import { visualRefreshInterval } from "../adaptivePerformance";
import {
  loadAudioInputDevices, openAudioInputDevice, saveAudioInputDevices,
} from "../audio/audioInput";

type InputDevice = { deviceId: string; label: string };
type Phase = "loading" | "needs-permission" | "ready" | "denied" | "none" | "unavailable";

/**
 * I1 inputs panel: every audio input with a live level meter while the
 * panel is open. Several inputs can be enabled at once (checkboxes);
 * mic recording mixes the enabled ones together. Streams stop when the
 * panel closes (the component unmounts with Settings).
 */
export default function AudioInputsPanel() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [devices, setDevices] = useState<InputDevice[]>([]);
  const [enabled, setEnabled] = useState<string[]>(loadAudioInputDevices);
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [unavailable, setUnavailable] = useState<Record<string, boolean>>({});
  const cleanup = useRef<(() => void) | null>(null);
  const generation = useRef(0);

  const stopMeters = useCallback(() => {
    cleanup.current?.();
    cleanup.current = null;
  }, []);

  const startMeters = useCallback(async (inputs: InputDevice[], gen: number) => {
    stopMeters();
    const context = new AudioContext();
    void context.resume().catch(() => {});
    const streams: MediaStream[] = [];
    const analysers = new Map<string, AnalyserNode>();
    let frame = 0;
    let last = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      streams.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
      void context.close().catch(() => {});
    };
    cleanup.current = stop;

    const failed: Record<string, boolean> = {};
    await Promise.all(inputs.map(async (device) => {
      try {
        const stream = await openAudioInputDevice(device.deviceId);
        if (gen !== generation.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streams.push(stream);
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        context.createMediaStreamSource(stream).connect(analyser);
        analysers.set(device.deviceId, analyser);
      } catch {
        failed[device.deviceId] = true;
      }
    }));
    if (gen !== generation.current) return;
    setUnavailable(failed);

    const samples = new Float32Array(512);
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < visualRefreshInterval(90)) return;
      last = now;
      const next: Record<string, number> = {};
      analysers.forEach((analyser, deviceId) => {
        analyser.getFloatTimeDomainData(samples);
        let peak = 0;
        for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
        next[deviceId] = Math.min(1, peak);
      });
      setLevels(next);
    };
    frame = requestAnimationFrame(tick);
  }, [stopMeters]);

  const refresh = useCallback(async () => {
    const gen = ++generation.current;
    if (!navigator.mediaDevices?.enumerateDevices) {
      setPhase("unavailable");
      return;
    }
    let found: MediaDeviceInfo[];
    try {
      found = await navigator.mediaDevices.enumerateDevices();
    } catch {
      if (gen === generation.current) setPhase("unavailable");
      return;
    }
    if (gen !== generation.current) return;
    const inputs = found
      .filter((device) => device.kind === "audioinput")
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Audio input ${index + 1}`,
      }));
    setDevices(inputs);
    if (!inputs.length) {
      stopMeters();
      setPhase("none");
      return;
    }
    // Labels are blank until the user grants mic permission once; don't
    // prompt just for opening Settings — ask from the button instead.
    if (found.every((device) => device.kind !== "audioinput" || !device.label)) {
      setPhase("needs-permission");
      return;
    }
    setPhase("ready");
    await startMeters(inputs, gen);
  }, [startMeters, stopMeters]);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    navigator.mediaDevices?.addEventListener?.("devicechange", onChange);
    return () => {
      generation.current++;
      navigator.mediaDevices?.removeEventListener?.("devicechange", onChange);
      stopMeters();
    };
  }, [refresh, stopMeters]);

  async function enable() {
    try {
      const stream = await openAudioInputDevice("");
      stream.getTracks().forEach((track) => track.stop());
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      setPhase(name === "NotFoundError" ? "none" : "denied");
      return;
    }
    await refresh();
  }

  function toggle(deviceId: string, on: boolean) {
    const next = on ? [...enabled, deviceId] : enabled.filter((id) => id !== deviceId);
    setEnabled(next);
    saveAudioInputDevices(next);
  }

  const enabledMissing = phase === "ready"
    && enabled.some((id) => !devices.some((device) => device.deviceId === id));

  return <section aria-label="Audio inputs">
    <h2>Audio inputs</h2>
    {phase === "loading" && <p role="status">Checking audio inputs…</p>}
    {phase === "unavailable" && <p role="status">Audio input is unavailable in this browser.</p>}
    {phase === "none" && <p role="status">No audio input found. Connect a microphone or interface, then reopen Settings.</p>}
    {phase === "denied" && <>
      <p role="status">Microphone permission was denied. Allow it in the browser site settings, then try again.</p>
      <button type="button" className="toolbar-button" onClick={() => void enable()}>Enable inputs</button>
    </>}
    {phase === "needs-permission" && <>
      <p>Allow microphone access to see input names and live levels.</p>
      <button type="button" className="toolbar-button" onClick={() => void enable()}>Enable inputs</button>
    </>}
    {(phase === "ready" || phase === "needs-permission") && devices.length > 0 && (
      <div className="audio-inputs" role="group" aria-label="Recording inputs">
        {devices.map((device) => {
          const level = levels[device.deviceId] ?? 0;
          const percent = Math.round(level * 100);
          return <label key={device.deviceId || device.label}
            className={`audio-input${enabled.includes(device.deviceId) ? " selected" : ""}`}>
            <span className="audio-input-head">
              <input type="checkbox" name="audio-input" value={device.deviceId}
                checked={enabled.includes(device.deviceId)}
                onChange={(event) => toggle(device.deviceId, event.target.checked)} />
              <span className="audio-input-name">{device.label}</span>
              {enabled.includes(device.deviceId) && <span className="audio-input-badge">Recording</span>}
            </span>
            {unavailable[device.deviceId]
              ? <span className="audio-input-note">Unavailable</span>
              : <span className="audio-input-meter" role="meter" aria-label={`${device.label} level`}
                  aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} data-level={level.toFixed(3)}>
                  <span className="audio-input-fill" style={{ width: `${percent}%` }} />
                </span>}
          </label>;
        })}
      </div>
    )}
    {phase === "ready" && <p>Enabled inputs are mixed together for mic recording, overdub, and New Sound record. With none enabled, recording uses the system default. Meters run only while Settings is open.</p>}
    {enabledMissing && <p role="status">An enabled input is not connected; recording uses the remaining enabled inputs, or the system default if none are connected.</p>}
  </section>;
}
