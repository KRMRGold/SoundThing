import { useReactFlow, useStore, useStoreApi } from "@xyflow/react";
import { createContext, memo, useEffect, useSyncExternalStore } from "react";
import type { SoundThingData } from "../App";
import { cardColorHex } from "../audio/cardPresentation";

// Subscribe to the zoom zone only. Pan and wheel frames shouldn't render
// every card. Hysteresis: overview below 0.38, full cards above 0.42, and
// whichever state you are in holds between them, so hovering near the old
// 0.40 line no longer flickers tiles in and out. A Fit View of three or
// four tall cards (zoom ~0.42-0.44) stays operable either way.
export const OverviewContext = createContext(false);
export function nextOverview(current: boolean, zoom: number, previousZoom?: number,
  programmatic = false): boolean {
  if (zoom < 0.38) return true;
  if (zoom > 0.42) return false;
  // A programmatic move into the band (Fit View, demo/workspace fit,
  // zoom-to-card, zoom buttons) has no meaningful "current state" to
  // hold: resolve by the 0.40 midpoint. Gradual wheel zoom holds state,
  // which is the anti-flicker point of the band. Jump size alone can't
  // tell them apart: Fit View from 0.437 lands at the demo's 0.388, a
  // jump under the old 0.06 threshold, and stayed full-card with no
  // overview tiles (CI #314 overview:18, where a slow runner can also
  // click Fit mid zoom-to animation, near 0.42). The jump check stays
  // as a fallback for fits that fire no move-start.
  if (programmatic) return zoom < 0.40;
  if (previousZoom !== undefined && Math.abs(zoom - previousZoom) > 0.06) return zoom < 0.40;
  return current;
}
// React Flow reports a null source event for programmatic viewport moves
// (fitView/setViewport/zoom buttons) and the real wheel/touch/mouse event
// for gestures. App forwards onMoveStart/onMoveEnd here so updateOverview
// knows which kind of move produced the zoom it is seeing. The generation
// guard keeps a delayed move-end (React Flow defers it a tick) from
// clearing a newer move's flag.
let programmaticMove = false;
let moveGeneration = 0;
let pendingGestureMove = false;
// The canvas wheel handler zooms through setViewport, so its move-start
// also carries a null source event; it marks the move as a gesture first
// so wheel zoom keeps hysteresis instead of resolving by midpoint.
export function noteGestureViewportMove() {
  pendingGestureMove = true;
}
export function noteViewportMoveStart(programmatic: boolean): number {
  programmaticMove = programmatic && !pendingGestureMove;
  pendingGestureMove = false;
  return ++moveGeneration;
}
export function noteViewportMoveEnd(generation: number) {
  if (generation === moveGeneration) programmaticMove = false;
}
// One shared overview state for every card: per-card state diverged for
// cards mounted at different zooms (one demo tile among full cards).
let overviewState = false;
let previousZoom: number | undefined;
const overviewListeners = new Set<() => void>();
function updateOverview(zoom: number) {
  const next = nextOverview(overviewState, zoom, previousZoom, programmaticMove);
  previousZoom = zoom;
  if (next === overviewState) return;
  overviewState = next;
  for (const listener of overviewListeners) listener();
}
export function useOverview() {
  const store = useStoreApi();
  const zoom = useStore(state => state.domNode?.closest(".canvas-wrap, .playground-canvas") ? state.transform[2] : null);
  useEffect(() => { if (zoom !== null) updateOverview(zoom); }, [zoom]);
  // Seed from the store on first mount so a card mounted already zoomed
  // out (restored workspace) starts in overview.
  useEffect(() => {
    const state = store.getState();
    if (state.domNode?.closest(".canvas-wrap, .playground-canvas")) updateOverview(state.transform[2]);
  }, [store]);
  return useSyncExternalStore(
    (listener) => { overviewListeners.add(listener); return () => { overviewListeners.delete(listener); }; },
    () => overviewState,
    () => false,
  );
}

export default function CardOverview({ id, data, armed }: { id: string; data: SoundThingData; armed?: boolean }) {
  const { fitView } = useReactFlow();


  const { pattern, sequencer, rack, instrument, effect, modulator, sourceId, sourceName } = data;
  const sample = sourceId && !rack && !pattern && !sequencer && !effect && !modulator;
  const running = rack || sequencer ? data.sequencePlaying : data.playing;
  const toggle = pattern ? (running ? data.onPatternStop : data.onPatternPlay)
    : sequencer ? (running ? data.onSequencerStop : data.onSequencerPlay)
    : rack ? (running ? data.onRackSequenceStop : data.onRackSequencePlay)
    : sample ? (running ? data.onStop : () => data.onPlay(id, sourceId, data, data.tempo))
    : undefined;
  const kind = data.crossfader ? "Crossfader" : pattern ? "Chain" : sequencer ? "Sequencer" : rack ? "Drum rack"
     : effect ? "Effect" : modulator ? (modulator.type === "lfo" ? "LFO" : "Automation")
    : sample ? (data.loop ? "Loop" : "Sample") : "Sound";
  return <div className="card-overview" role="group" aria-label={sourceName} data-running={running || undefined}
    style={{ color: data.color ? cardColorHex[data.color] : "var(--accent)" }}>
    <span>{kind}</span>
    <button type="button" className="overview-name nodrag nopan" title={`Zoom to ${sourceName}`}
      aria-label={`Zoom to ${sourceName}`}
      onClick={() => void fitView({ nodes: [{ id }], padding: 0.1, maxZoom: 1.3, duration: 180 })}>{sourceName}</button>
    {(sample || rack || instrument) && data.waveform.length > 0 && <Peaks values={data.waveform} />}
    {data.crossfader && <input className="nodrag nopan" type="range" aria-label="Overview crossfade"
      min={0} max={100} step={0.1} value={data.crossfader.position}
      onChange={e => data.onCardChange(id, { crossfader: { ...data.crossfader!, position: e.target.valueAsNumber } })} />}
    {(toggle || instrument || rack || sequencer) && <div className="overview-actions">
      {(instrument || rack || sequencer) && <button type="button" className="overview-toggle overview-arm nodrag nopan"
        aria-pressed={!!armed} title="Arm MIDI / keys for this card"
        onClick={() => data.onArm(id)}>Arm</button>}
      {toggle && <button type="button" className="overview-toggle nodrag nopan"
        disabled={!running && (pattern?.columns.length === 0 || sequencer?.rows.length === 0)}
        onClick={() => toggle(id)}>{running ? "Stop" : rack ? "Play groove" : data.paused ? "Resume" : "Play"}</button>}
    </div>}
  </div>;
}

const Peaks = memo(function Peaks({ values }: { values: number[] }) {
  const stride = Math.ceil(values.length / 96);
  let path = "";
  for (let start = 0; start < values.length; start += stride) {
    let peak = 0;
    for (let i = start; i < Math.min(start + stride, values.length); i++) peak = Math.max(peak, Math.abs(values[i]));
    const h = Math.max(0.2, peak * 12);
    path += `M${start / stride + 0.5} ${12 - h}v${2 * h}`;
  }
  return <svg aria-hidden="true" viewBox={`0 0 ${Math.ceil(values.length / stride)} 24`} preserveAspectRatio="none">
    <path d={path} stroke="currentColor" strokeWidth=".8" />
  </svg>;
});
