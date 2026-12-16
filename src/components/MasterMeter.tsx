import { useEffect, useState } from "react";
import { observeMasterPeak } from "../audio/masterMeter";
import LiveScope, { type ScopeCard } from "./LiveScope";

export default function MasterMeter({ selected }: { selected?: ScopeCard }) {
  const [peakDb, setPeakDb] = useState(-Infinity);
  const [clipped, setClipped] = useState(false);
  useEffect(() => observeMasterPeak((peak) => {
    const db = peak > 0 ? Math.round(200 * Math.log10(peak)) / 10 : -Infinity;
    setPeakDb(db);
    if (peak >= 1) setClipped(true);
  }), []);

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
    <LiveScope selected={selected} />
  </div>;
}
