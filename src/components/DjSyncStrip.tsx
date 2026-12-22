import { useEffect, useRef, useState } from "react";
import { defaultDjSync, type DjSync } from "../audio/tempo";

/**
 * DJ sync strip (D4): SYNC toggle, quantized launch (beat/bar, bar
 * default), hold-to-bend −/+. Beat offset knob
 * covers phase nudge.
 * Always visible, fixed height — nothing hidden, no layout shift.
 */
export default function DjSyncStrip({ sync, onChange, onBend, disabled, title }: {
  sync?: DjSync;
  onChange: (sync: DjSync | undefined) => void;
  onNudge?: (direction: -1 | 1) => void;
  onBend?: (factor: number) => void;
  disabled?: boolean;
  title?: string;
}) {
  const bend = (factor: number) => ({
    onPointerDown: () => onBend?.(factor),
    onPointerUp: () => onBend?.(1),
    onPointerLeave: () => onBend?.(1),
    onPointerCancel: () => onBend?.(1),
  });
  return <div className="dj-sync nodrag nopan nowheel" role="group" aria-label="DJ sync">
    <button type="button" className={`card-action dj-sync-toggle${sync ? " dj-sync-on" : ""}`}
      aria-pressed={Boolean(sync)} disabled={disabled}
      title={title ?? "DJ sync: beatmatch to master BPM, launch quantized, phase locked"}
      onClick={() => onChange(sync ? undefined : defaultDjSync)}>SYNC</button>
    <select aria-label="Sync launch quantize" value={sync?.quantize ?? "bar"} disabled={!sync}
      title="Launch on the next beat or bar"
      onChange={(event) => onChange({ quantize: event.currentTarget.value as DjSync["quantize"] })}>
      <option value="beat">Beat</option>
      <option value="bar">Bar</option>
    </select>
    <button type="button" className="card-action" aria-label="Bend tempo down" disabled={!sync || !onBend}
      title="Hold to bend tempo down" {...bend(0.98)}>−</button>
    <button type="button" className="card-action" aria-label="Bend tempo up" disabled={!sync || !onBend}
      title="Hold to bend tempo up" {...bend(1.02)}>+</button>
  </div>;
}

/** Phase meter: needle shows loop-vs-master beat error (-0.5..0.5
 * beats); centered = locked. Polls via rAF, updates at ~15fps. */
export function SyncPhaseMeter({ read }: { read: () => number | undefined }) {
  const [error, setError] = useState<number>();
  const readRef = useRef(read);
  readRef.current = read;
  useEffect(() => {
    let frame = 0; let last = 0;
    const tick = (time: number) => {
      frame = requestAnimationFrame(tick);
      if (time - last < 66) return;
      last = time;
      setError(readRef.current());
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  const percent = error === undefined ? 50 : 50 + Math.max(-0.5, Math.min(0.5, error)) * 100;
  return <span className="sync-phase" role="meter" aria-label="Sync phase"
    aria-valuemin={-0.5} aria-valuemax={0.5} aria-valuenow={error === undefined ? undefined : Number(error.toFixed(3))}
    title={error === undefined ? "Phase vs master beat (play the loop)" : `Phase error ${error >= 0 ? "+" : ""}${error.toFixed(2)} beats vs master`}>
    <span className="sync-phase-center" aria-hidden="true" />
    <span className="sync-phase-needle" aria-hidden="true" style={{ left: `${percent}%` }} />
  </span>;
}
