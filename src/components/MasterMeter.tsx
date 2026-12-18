import { useEffect, useRef, useState } from "react";
import { observeMasterPeak } from "../audio/masterMeter";
import { masterLimiterReduction } from "../audio/masterLimiter";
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
  const [peakDb, setPeakDb] = useState(-Infinity);
  const [clipped, setClipped] = useState(false);
  const [reduction, setReduction] = useState(0);
  useEffect(() => {
    let lastPaint = -Infinity;
    return observeMasterPeak((peak) => {
      if (peak >= 1) setClipped(true);
      const now = performance.now();
      // Never throttle the transition to silence: the worklet sends one
      // zero report after the last audible peak and then goes quiet, so
      // dropping it freezes the meter at its last level (CI #308).
      if (peak > 0 && now - lastPaint < visualRefreshInterval(50)) return;
      lastPaint = now;
      const db = peak > 0 ? Math.round(200 * Math.log10(peak)) / 10 : -Infinity;
      setPeakDb(db);
      setReduction(Math.round(masterLimiterReduction() * 10) / 10);
    });
  }, []);

  const barDb = Math.max(-60, Math.min(peakDb, 0));
  const value = Number.isFinite(peakDb) ? `${peakDb > 0 ? "+" : ""}${peakDb.toFixed(1)} dBFS` : "Silence";
  return <div className="master-meter">
    <span>Master</span>
    <div className="master-meter-track" role="meter" aria-label="Master peak" aria-valuemin={-60}
      aria-valuemax={0} aria-valuenow={barDb} aria-valuetext={value} title={value}>
      <span style={{ width: `${(barDb + 60) / 60 * 100}%` }} />
    </div>
    <button type="button" className="clip-indicator" aria-label="Reset clip indicator" title={clipped ? "Peak reached 0 dBFS. Click to reset." : "Clip indicator"}
      data-clipped={clipped} disabled={!clipped} onClick={() => setClipped(false)}>Clip</button>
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
      title="Master limiter: catches peaks above the ceiling (no lookahead, so fast transients can overshoot slightly)"
      onClick={() => onLimiterChange({ ...limiter, enabled: !limiter.enabled })}>Limiter</button>
    <label className="master-limiter-ceiling">Ceiling
      <RangeSlider aria-label="Master limiter ceiling" min={-12} max={0} step={0.5} value={limiter.ceiling}
        disabled={!limiter.enabled}
        onChange={(event) => onLimiterChange({ ...limiter, ceiling: event.currentTarget.valueAsNumber })} />
      <output>{limiter.ceiling} dB</output>
    </label>
    {/* Always rendered so toggling the limiter never shifts the footer. */}
    <span className="master-limiter-reduction" title="Limiter gain reduction"
      aria-hidden={!limiter.enabled} data-active={limiter.enabled}>
      {limiter.enabled && reduction < -0.05 ? `${reduction.toFixed(1)} dB` : "0 dB"}</span>
    <LiveScope selected={selected} />
  </div>;
}
