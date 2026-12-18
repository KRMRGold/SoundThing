import { useReactFlow, useStore } from "@xyflow/react";
import { createContext, memo } from "react";
import type { SoundThingData } from "../App";
import { cardColorHex } from "../audio/cardPresentation";

// Subscribe to the threshold only. Pan and wheel frames shouldn't render every card.
// 0.40 keeps a Fit View of three or four tall cards (zoom ~0.42-0.44)
// operable; overview is for larger canvases / deliberate zoom-out.
export const OverviewContext = createContext(false);
export function useOverview() {
  return useStore(state => state.transform[2] < 0.40 && !!state.domNode?.closest(".canvas-wrap"));
}

export default function CardOverview({ id, data }: { id: string; data: SoundThingData }) {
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
    {toggle && <button type="button" className="overview-toggle nodrag nopan"
      disabled={!running && (pattern?.columns.length === 0 || sequencer?.rows.length === 0)}
      onClick={() => toggle(id)}>{running ? "Stop" : rack ? "Play groove" : data.paused ? "Resume" : "Play"}</button>}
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
