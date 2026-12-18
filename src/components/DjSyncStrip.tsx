import { useEffect, useState } from "react";
import { masterBeatPhase } from "../audio/engine";
import { defaultDjSync, type DjSync } from "../audio/tempo";

/** Master clock beat dots: 4 beats, downbeat first. */
const beatListeners = new Set<(beat: number) => void>();
let beatTimer: number | undefined;
let lastBeat = -1;
function subscribeBeat(listener: (beat: number) => void) {
  beatListeners.add(listener);
  if (beatTimer === undefined) {
    // One shared ticker for every strip/footer; notify only when the
    // beat actually changes so 16 cards do not rerender 20x/second.
    beatTimer = window.setInterval(() => {
      const beat = Math.floor(masterBeatPhase().beat);
      if (beat === lastBeat) return;
      lastBeat = beat;
      beatListeners.forEach((entry) => entry(beat));
    }, 50);
  }
  return () => {
    beatListeners.delete(listener);
    if (!beatListeners.size && beatTimer !== undefined) {
      window.clearInterval(beatTimer);
      beatTimer = undefined;
      lastBeat = -1;
    }
  };
}

export function BeatDots({ label = "Master beat" }: { label?: string }) {
  const [beat, setBeat] = useState(() => Math.floor(masterBeatPhase().beat));
  useEffect(() => subscribeBeat(setBeat), []);
  const current = ((Math.floor(beat) % 4) + 4) % 4;
  return <span className="beat-dots" role="img" aria-label={`${label} ${current + 1} of 4`} data-beat={current + 1}>
    {[0, 1, 2, 3].map((index) => <span key={index}
      className={`beat-dot${index === current ? " beat-dot-on" : ""}${index === 0 ? " beat-dot-down" : ""}`} />)}
  </span>;
}

/**
 * DJ sync strip (D4): SYNC toggle, quantized launch (beat/bar, bar
 * default), hold-to-bend −/+, beat phase dots. Beat offset knob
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
    <BeatDots />
  </div>;
}
