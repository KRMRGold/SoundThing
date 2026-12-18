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
export function nextOverview(current: boolean, zoom: number, previousZoom?: number): boolean {
  if (zoom < 0.38) return true;
  if (zoom > 0.42) return false;
  // A discontinuous jump into the band (Fit View, demo/workspace fit)
  // has no meaningful "current state" to hold: resolve by the 0.40
  // midpoint. Gradual wheel zoom holds state, which is the anti-flicker
  // point of the band. Without this, fits landing at 0.388 (demo) or
  // 0.397 (six cards) stayed full-card after 0.156 changed canvas size
  // (CI #311 canvas:321, overview:18).
  if (previousZoom !== undefined && Math.abs(zoom - previousZoom) > 0.06) return zoom < 0.40;
  return current;
}
// One shared overview state for every card: per-card state diverged for
// cards mounted at different zooms (one demo tile among full cards).
let overviewState = false;
let previousZoom: number | undefined;
const overviewListeners = new Set<() => void>();
function updateOverview(zoom: number) {
  const next = nextOverview(overviewState, zoom, previousZoom);
  previousZoom = zoom;
  if (next === overviewState) return;
  overviewState = next;
  for (const listener of overviewListeners) listener();
}
export function useOverview() {
  const store = useStoreApi();
  const zoom = useStore(state => state.domNode?.closest(".canvas-wrap") ? state.transform[2] : null);
  useEffect(() => { if (zoom !== null) updateOverview(zoom); }, [zoom]);
  // Seed from the store on first mount so a card mounted already zoomed
  // out (restored workspace) starts in overview.
  useEffect(() => {
    const state = store.getState();
    if (state.domNode?.closest(".canvas-wrap")) updateOverview(state.transform[2]);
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
  const sample = sourceId && !instrument && !rack && !pattern && !sequencer && !effect && !modulator;
  const running = rack || sequencer ? data.sequencePlaying : data.playing;
  const toggle = pattern ? (running ? data.onPatternStop : data.onPatternPlay)
    : sequencer ? (running ? data.onSequencerStop : data.onSequencerPlay)
    : rack ? (running ? data.onRackSequenceStop : data.onRackSequencePlay)
    : sample ? (running ? data.onStop : () => data.onPlay(id, sourceId, data, data.tempo))
    : undefined;
  const kind = pattern ? "Pattern" : sequencer ? "Sequencer" : rack ? "Drum rack"
    : instrument ? "Instrument" : effect ? "Effect" : modulator ? (modulator.type === "lfo" ? "LFO" : "Automation")
    : sample ? (data.loop ? "Loop" : "Sample") : "Sound";
  return <div className="card-overview" role="group" aria-label={sourceName} data-running={running || undefined}
    style={{ color: data.color ? cardColorHex[data.color] : "var(--accent)" }}>
    <span>{kind}</span>
    <button type="button" className="overview-name nodrag nopan" title={`Zoom to ${sourceName}`}
      aria-label={`Zoom to ${sourceName}`}
      onClick={() => void fitView({ nodes: [{ id }], padding: 0.1, maxZoom: 1.3, duration: 180 })}>{sourceName}</button>
    {(sample || rack || instrument) && data.waveform.length > 0 && <Peaks values={data.waveform} />}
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
