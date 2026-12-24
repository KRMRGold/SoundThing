import { useEffect, useRef, useState } from "react";
import { observeMasterStats } from "../audio/masterMeter";
import { emergencyMuteState, masterLimiterReduction, setEmergencyMute, subscribeEmergencyMute, type EmergencyMuteState } from "../audio/masterLimiter";
import { dbText, levelDb, silentSafetyStats, type MasterSafetyStats } from "../audio/audioSafety";
import type { MasterLimiterSettings } from "../audio/dynamics";
import LiveScope, { type ScopeCard } from "./LiveScope";
import RangeSlider from "./RangeSlider";
import CardKnob from "./CardKnob";
import { maxMasterVolumeDb, minMasterVolumeDb } from "../audio/dynamics";
import { masterEqIsDefault, type EqSettings } from "../audio/eq";
import { EqEditor } from "./EqCard";
import { visualRefreshInterval } from "../adaptivePerformance";

export default function MasterMeter({ selected, limiter, onLimiterChange, eq, onEqChange }: {
  selected?: ScopeCard;
  limiter: MasterLimiterSettings;
  onLimiterChange: (settings: MasterLimiterSettings) => void;
  eq: EqSettings;
  onEqChange: (settings: EqSettings) => void;
}) {
  const [eqOpen, setEqOpen] = useState(false);
  const eqWrap = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!eqOpen) return;
    const close = (event: PointerEvent) => {
      if (!eqWrap.current?.contains(event.target as Node)) setEqOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setEqOpen(false); };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", escape); };
  }, [eqOpen]);
  const [stats, setStats] = useState<MasterSafetyStats>(silentSafetyStats);
  const [clipped, setClipped] = useState(false);
  const [reduction, setReduction] = useState(0);
  const [mute, setMute] = useState<EmergencyMuteState>(emergencyMuteState);
  const [metersOpen, setMetersOpen] = useState(false);
  const metersWrap = useRef<HTMLSpanElement>(null);
  useEffect(() => subscribeEmergencyMute(setMute), []);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === ".") {
        event.preventDefault();
        setEmergencyMute(!emergencyMuteState().muted);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (!metersOpen) return;
    const close = (event: PointerEvent) => {
      if (!metersWrap.current?.contains(event.target as Node)) setMetersOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setMetersOpen(false); };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", escape); };
  }, [metersOpen]);
  useEffect(() => {
    let lastPaint = -Infinity;
    return observeMasterStats((next) => {
      if (next.truePeak >= 1) setClipped(true);
      const now = performance.now();
      // Never throttle the transition to silence: dropping the zero
      // report freezes the meter at its last level (CI #308).
      if (next.peak > 0 && now - lastPaint < visualRefreshInterval(50)) return;
      lastPaint = now;
      setStats(next);
      setReduction(Math.round(masterLimiterReduction() * 10) / 10);
    });
  }, []);
  const peakDb = Math.round(levelDb(stats.peak) * 10) / 10;

  const barDb = Math.max(-60, Math.min(peakDb, 0));
  const value = Number.isFinite(peakDb) ? `${peakDb > 0 ? "+" : ""}${peakDb.toFixed(1)} dBFS` : "Silence";
  const meterSummary = `Peak ${dbText(levelDb(stats.peak), "dBFS")} · True peak ${dbText(levelDb(stats.truePeak), "dBTP")} · RMS ${dbText(levelDb(stats.rms), "dBFS")} · ${dbText(stats.lufs, "LUFS-M")}`;
  return <div className="master-meter">
    <span>Master</span>
    <div className="master-meter-track" role="meter" aria-label="Master peak" aria-valuemin={-60}
      aria-valuemax={0} aria-valuenow={barDb} aria-valuetext={value} title={value}>
      <span style={{ width: `${(barDb + 60) / 60 * 100}%` }} />
    </div>
    <button type="button" className="clip-indicator" aria-label="Reset clip indicator" title={clipped ? "Peak reached 0 dBFS. Click to reset." : "Clip indicator"}
      data-clipped={clipped} disabled={!clipped} onClick={() => setClipped(false)}>Clip</button>
    <span className="master-meters-wrap" ref={metersWrap}>
      <button type="button" className="master-meters-readout" aria-expanded={metersOpen}
        aria-label="Master meters" title={`${meterSummary}. Click for meter details.`}
        onClick={() => setMetersOpen(open => !open)}>
        {dbText(levelDb(stats.truePeak), "dBTP")} · {dbText(stats.lufs, "LUFS-M")}
      </button>
      {metersOpen && <div className="master-meters-panel" role="dialog" aria-label="Master meter details">
        <strong>Master meters</strong>
        <dl>
          <div><dt>Peak</dt><dd>{dbText(levelDb(stats.peak), "dBFS")}</dd></div>
          <div><dt>True peak</dt><dd>{dbText(levelDb(stats.truePeak), "dBTP")}</dd></div>
          <div><dt>RMS</dt><dd>{dbText(levelDb(stats.rms), "dBFS")}</dd></div>
          <div><dt>Loudness</dt><dd>{dbText(stats.lufs, "LUFS-M")} (400 ms)</dd></div>
          <div><dt>Limiter reduction</dt><dd>{reduction.toFixed(1)} dB</dd></div>
        </dl>
        <p>Digital levels only — actual listening volume depends on your hardware. Keep monitoring low with feedback patches.</p>
      </div>}
    </span>
    <button type="button" className="emergency-mute" aria-pressed={mute.muted}
      aria-label="Emergency mute"
      title={mute.muted
        ? mute.trip
          ? mute.hot
            ? "Safety mute: runaway output detected and still hot; all sound was stopped. Click to unmute once calm. (Ctrl/⌘ + .)"
            : "Safety mute: runaway output was detected and all sound stopped. Click to unmute. (Ctrl/⌘ + .)"
          : "Muted — all sound stopped. Click to unmute. (Ctrl/⌘ + .)"
        : "Mute: stop everything now — loops, Chains, held notes, tails, metronome — and silence the output. (Ctrl/⌘ + .)"}
      onClick={() => setEmergencyMute(!mute.muted)}>
      {mute.muted ? (mute.trip ? "Muted — feedback" : "Muted") : "Mute"}
    </button>
    <span className="master-volume">
      <CardKnob label="Volume" title="Master volume. Drag up or down; double-click or press 0 to reset to 0 dB."
        min={minMasterVolumeDb} max={maxMasterVolumeDb} step={0.5} resetValue={0}
        value={limiter.volumeDb ?? 0} display={(value) => `${value > 0 ? "+" : ""}${Number(value.toFixed(1))} dB`}
        onChange={(volumeDb) => onLimiterChange({ ...limiter, volumeDb })} />
    </span>
    <span className="master-eq-wrap" ref={eqWrap}>
      <button type="button" className="scope-toggle master-eq-toggle" aria-expanded={eqOpen}
        aria-pressed={!masterEqIsDefault(eq)}
        title="Master EQ: 4-band EQ before the master limiter"
        onClick={() => setEqOpen(open => !open)}>EQ</button>
      {eqOpen && <div className="master-eq-panel" role="dialog" aria-label="Master EQ">
        <div className="master-eq-head">
          <strong>Master EQ</strong>
          <button type="button" className="bypass-button master-eq-bypass" aria-pressed={eq.bypass}
            onClick={() => onEqChange({ ...eq, bypass: !eq.bypass })}>Bypass</button>
        </div>
        <EqEditor settings={eq} onChange={onEqChange} showGain />
      </div>}
    </span>
    <button type="button" className="scope-toggle master-limiter-toggle" aria-pressed={limiter.enabled}
      title="Master limiter: true-peak limiting with lookahead at the ceiling. Digital ceiling only, not a hearing-safety guarantee."
      onClick={() => onLimiterChange({ ...limiter, enabled: !limiter.enabled })}>Limiter</button>
    <label className="master-limiter-ceiling">Ceiling
      <RangeSlider aria-label="Master limiter ceiling" min={-12} max={0} step={0.5} value={limiter.ceiling}
        disabled={!limiter.enabled}
        onChange={(event) => onLimiterChange({ ...limiter, ceiling: event.currentTarget.valueAsNumber })} />
      <output>{limiter.ceiling} dBTP</output>
    </label>
    {/* Always rendered so toggling the limiter never shifts the footer. */}
    <span className="master-limiter-reduction" title="Limiter gain reduction"
      aria-hidden={!limiter.enabled} data-active={limiter.enabled}>
      {limiter.enabled && reduction < -0.05 ? `${reduction.toFixed(1)} dB` : "0 dB"}</span>
    <LiveScope selected={selected} />
  </div>;
}
