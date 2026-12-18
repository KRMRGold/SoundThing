import { useEffect, useState } from "react";
import { masterBeatPhase } from "../audio/engine";
import { defaultDjSync, type DjSync } from "../audio/tempo";

/** Master clock beat dots: 4 beats, downbeat first. */
export function BeatDots({ label = "Master beat" }: { label?: string }) {
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setBeat(masterBeatPhase().beat), 50);
    return () => window.clearInterval(timer);
  }, []);
  const current = ((Math.floor(beat) % 4) + 4) % 4;
  return <span className="beat-dots" role="img" aria-label={`${label} ${current + 1} of 4`} data-beat={current + 1}>
    {[0, 1, 2, 3].map((index) => <span key={index}
      className={`beat-dot${index === current ? " beat-dot-on" : ""}${index === 0 ? " beat-dot-down" : ""}`} />)}
  </span>;
}

/**
 * DJ sync strip (D4): SYNC toggle, quantized launch (beat/bar, bar
 * default), nudge ◀▶ phase shift, hold-to-bend −/+, beat phase dots.
 * Always visible, fixed height — nothing hidden, no layout shift.
 */
export default function DjSyncStrip({ sync, onChange, onNudge, onBend, disabled, title }: {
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
    <button type="button" className="card-action" aria-label="Nudge earlier" disabled={!sync || !onNudge}
      title="Nudge phase earlier" onClick={() => onNudge?.(-1)}>◀</button>
    <button type="button" className="card-action" aria-label="Nudge later" disabled={!sync || !onNudge}
      title="Nudge phase later" onClick={() => onNudge?.(1)}>▶</button>
    <button type="button" className="card-action" aria-label="Bend tempo down" disabled={!sync || !onBend}
      title="Hold to bend tempo down" {...bend(0.98)}>−</button>
    <button type="button" className="card-action" aria-label="Bend tempo up" disabled={!sync || !onBend}
      title="Hold to bend tempo up" {...bend(1.02)}>+</button>
    <BeatDots />
  </div>;
}
