import { useEffect, useState } from "react";
import { maxPlaybackRate, minPlaybackRate } from "../audio/playback";
import { maxBeatOffset, maxBpm, minBpm } from "../audio/tempo";
import CardKnob from "./CardKnob";

export function BpmInput({ label, value, onChange, optional = false, disabled = false, min = minBpm, max = maxBpm }: {
  label: string;
  value?: number;
  onChange: (value: number | undefined) => void;
  optional?: boolean;
  disabled?: boolean;
  min?: number;
  max?: number;
}) {
  const text = value?.toString() ?? "";
  const [draft, setDraft] = useState(text);
  useEffect(() => { setDraft(text); }, [text]);

  return <input
    aria-label={label}
    type="number"
    min={min}
    max={max}
    step="0.01"
    value={draft}
    disabled={disabled}
    onChange={(event) => setDraft(event.target.value)}
    onBlur={(event) => {
      if (event.target.value === text) return;
      const next = event.target.valueAsNumber;
      if (event.target.value === "" && optional) onChange(undefined);
      else if (Number.isFinite(next) && next >= min && next <= max) {
        setDraft(next.toString());
        onChange(next);
      } else setDraft(text);
    }}
    onKeyDown={(event) => {
      if (event.key === "Enter") event.currentTarget.blur();
    }}
  />;
}

export function PlaybackTempoControl({ originalBpm, rate, minRate = minPlaybackRate, maxRate = maxPlaybackRate, onRateChange, onOriginalBpmChange }: {
  originalBpm: number;
  rate: number;
  minRate?: number;
  maxRate?: number;
  onRateChange: (rate: number) => void;
  onOriginalBpmChange?: (bpm: number) => void;
}) {
  const bpmAtRate = (speed: number) => Number((originalBpm * speed).toPrecision(12));
  const min = bpmAtRate(minRate);
  const max = bpmAtRate(maxRate);
  const bpm = bpmAtRate(rate);
  const changeBpm = (next: number | undefined) => {
    if (next !== undefined && next !== bpm) onRateChange(Math.max(minRate, Math.min(maxRate, next / originalBpm)));
  };
  return <div className="card-playback-tempo">
    <CardKnob label="BPM" modulationParameter="cardBpm" resetValue={originalBpm} min={min} max={max} step={1} value={bpm} dragRange={originalBpm} exactValue
      title={`Turn to change playback tempo (now ${Number(bpm.toFixed(1))} BPM). The number below is the sample's actual BPM — edit it if that reading is wrong. Double-click returns playback to the actual BPM.`}
      valueText={`${Number(bpm.toFixed(1))} BPM playback; actual ${Number(originalBpm.toFixed(1))} BPM`}
      display={(value) => `${value} BPM`} onChange={changeBpm}
      renderValue={() => <span className="bpm-value" title="Actual BPM of the sample"><BpmInput label="Original BPM" value={Number(originalBpm.toFixed(1))}
        onChange={(next) => { if (next !== undefined) onOriginalBpmChange?.(next); }} /><span aria-hidden="true">BPM</span></span>} />
  </div>;
}

export function BeatOffsetControl({ value, onChange }: { value: number; onChange: (offset: number) => void }) {
  return <div className="card-beat-offset">
    <CardKnob label="Beat Offset" modulationParameter="beatOffset" min={-maxBeatOffset} max={maxBeatOffset} step={0.01} fineStep={0.001} value={value}
      display={(offset) => `${offset > 0 ? "+" : ""}${Number(offset.toFixed(3))} beat`} exactValue resetValue={0}
      title="Drag up for later or down for earlier. Ctrl-drag to fine-tune. Double-click or press 0 to reset."
      onChange={(offset) => onChange(Number(offset.toFixed(3)))} />
  </div>;
}

export type BeatReference = { id: string; label: string; bpm: number; following: boolean };

