import { useEffect, useRef, useState } from "react";
import { maxPlaybackRate, minPlaybackRate } from "../audio/playback";
import { bpmFromLoopLength, maxBeatOffset, maxBpm, minBpm, playbackBpmsMatch, type LoopLengthUnit, type Quantize, type SampleTempo } from "../audio/tempo";
import CardKnob from "./CardKnob";

const formatBpm = (bpm: number) => Number(bpm.toFixed(2));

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

export function PlaybackTempoControl({ originalBpm, rate, onRateChange }: {
  originalBpm: number;
  rate: number;
  onRateChange: (rate: number) => void;
}) {
  const bpmAtRate = (speed: number) => Number((originalBpm * speed).toPrecision(12));
  const min = bpmAtRate(minPlaybackRate);
  const max = bpmAtRate(maxPlaybackRate);
  const bpm = bpmAtRate(rate);
  const changeBpm = (next: number | undefined) => {
    if (next !== undefined && next !== bpm) onRateChange(Math.max(minPlaybackRate, Math.min(maxPlaybackRate, next / originalBpm)));
  };
  return <div className="card-playback-tempo">
    <CardKnob label="BPM" resetValue={originalBpm} min={min} max={max} step={1} value={bpm} dragRange={originalBpm} exactValue commitOnRelease
      display={(value) => `${value} BPM`} onChange={changeBpm}
      renderValue={(value) => <BpmInput label="Playback BPM" min={min} max={max} value={value} onChange={changeBpm} />} />
  </div>;
}

export function BeatOffsetControl({ value, onChange }: { value: number; onChange: (offset: number) => void }) {
  return <div className="card-beat-offset">
    <CardKnob label="Beat Offset" min={-maxBeatOffset} max={maxBeatOffset} step={0.01} fineStep={0.001} value={value}
      display={(offset) => `${offset > 0 ? "+" : ""}${Number(offset.toFixed(3))} beat`} exactValue commitOnRelease resetValue={0}
      title="Drag up for later or down for earlier. Ctrl-drag to fine-tune. Double-click or press 0 to reset."
      onChange={(offset) => onChange(Number(offset.toFixed(3)))} />
  </div>;
}

export type BeatReference = { id: string; label: string; bpm: number; following: boolean };

function RegionBpmControl({ seconds, onApply }: { seconds: number; onApply: (bpm: number) => void }) {
  const [unit, setUnit] = useState<LoopLengthUnit>("beats");
  const [counts, setCounts] = useState({ beats: "4", bars: "1" });
  const count = Number(counts[unit]);
  const bpm = bpmFromLoopLength(seconds, count, unit);
  const validCount = Number.isSafeInteger(count) && count > 0;

  return <div className="tempo-options">
    <label>Region length
      <input aria-label="Region length" type="number" min={1} step={1} value={counts[unit]}
        onChange={(event) => { const value = event.target.value; setCounts((previous) => ({ ...previous, [unit]: value })); }} />
    </label>
    <select aria-label="Region length unit" value={unit} onChange={(event) => setUnit(event.target.value as LoopLengthUnit)}>
      <option value="beats">Beats</option>
      <option value="bars">Bars (4/4)</option>
    </select>
    <button type="button" className="card-action" disabled={bpm === undefined}
      title="Set Original BPM from the selected audio and beat count"
      onClick={() => { if (bpm !== undefined) onApply(bpm); }}>
      {bpm === undefined ? "Set BPM" : `Set ${formatBpm(bpm)} BPM`}
    </button>
    {counts[unit] && bpm === undefined && <span className="tempo-help">
      {validCount ? `Choose a count and region that give ${minBpm}–${maxBpm} BPM.` : "Enter a positive whole number."}
    </span>}
  </div>;
}

function AlignBeatsControl({ id, bpm, references, followerCount, canFollow, onAlign, onLink }: {
  id: string;
  bpm: number;
  references: readonly BeatReference[];
  followerCount: number;
  canFollow: boolean;
  onAlign: (referenceId: string) => void;
  onLink: (referenceId: string) => void;
}) {
  const [referenceId, setReferenceId] = useState("");
  const options = references.filter((reference) => reference.id !== id);
  if (!options.length) return null;
  const reference = options.find((option) => option.id === referenceId)
    ?? (!referenceId && options.length === 1 ? options[0] : undefined);
  const matched = Boolean(reference && playbackBpmsMatch(bpm, reference.bpm));
  const canLink = Boolean(reference && canFollow && !followerCount && !reference.following);
  const linkHint = followerCount ? "Unlink this loop's followers before linking it to a reference."
    : reference?.following ? "Choose a reference that is not following another loop."
      : "Follow the reference's BPM and beat timing";

  return <div className="tempo-options beat-alignment">
    <label>Beat reference
      <select aria-label="Beat reference" value={reference?.id ?? ""} onChange={(event) => setReferenceId(event.target.value)}>
        <option value="" disabled>Choose a loop</option>
        {options.map((option) => <option key={option.id} value={option.id}>
          {option.label} · {Number(option.bpm.toFixed(2))} BPM
        </option>)}
      </select>
    </label>
    <button type="button" className="card-action" disabled={!matched}
      onClick={() => { if (reference) onAlign(reference.id); }}>Align Beats</button>
    {canFollow && <button type="button" className="card-action" disabled={!canLink}
      title={linkHint}
      onClick={() => { if (reference) onLink(reference.id); }}>Link Sync</button>}
    {reference && !matched && <span className="tempo-help">Match playback BPM to use Align Beats.</span>}
  </div>;
}

export default function TempoControls({ id, tempo, masterBpm, loop, playing, rate, regionSeconds, references, followerCount, linked, onAlign, onLink, onUnlink, onChange }: {
  id: string;
  tempo?: SampleTempo;
  masterBpm: number;
  loop: boolean;
  playing: boolean;
  rate: number;
  regionSeconds: number;
  references: readonly BeatReference[];
  followerCount: number;
  linked?: { label: string; running: boolean };
  onAlign: (referenceId: string) => void;
  onLink: (referenceId: string) => void;
  onUnlink: () => void;
  onChange: (tempo: SampleTempo | undefined) => void;
}) {
  const lastTap = useRef<number | null>(null);
  const intervals = useRef<number[]>([]);
  const follows = loop && tempo?.sync === "repitch";
  const effective = tempo ? (follows ? masterBpm : tempo.originalBpm * rate) : undefined;

  function updateBpm(bpm: number | undefined) {
    onChange(bpm === undefined ? undefined : { sync: "off", quantize: "none", ...tempo, originalBpm: bpm });
  }

  function tap() {
    const now = performance.now();
    const interval = lastTap.current === null ? 0 : now - lastTap.current;
    lastTap.current = now;
    if (interval < 60_000 / maxBpm || interval > 60_000 / minBpm) {
      intervals.current = [];
      return;
    }
    intervals.current = [...intervals.current.slice(-3), interval];
    const average = intervals.current.reduce((sum, value) => sum + value, 0) / intervals.current.length;
    updateBpm(formatBpm(60_000 / average));
  }

  return (
    <section className="sample-tempo nodrag nopan nowheel" aria-label="Tempo">
      <div className="sample-tempo-head">{tempo && effective !== undefined ? (
        <><span>{formatBpm(effective)} BPM</span><span>{linked ? "Linked" : follows ? "Master sync" : "Free"}</span></>
      ) : "Set BPM"}</div>
      <div className="tempo-options">
        <label>Original BPM <BpmInput label="Original BPM" value={tempo?.originalBpm} onChange={updateBpm} optional /></label>
        <button type="button" className="card-action" onClick={tap}>Tap</button>
        {!linked && <button type="button" className="card-action" disabled={!loop} title="Set source BPM to the current master BPM"
          onClick={() => updateBpm(masterBpm)}>Use master BPM</button>}
        {tempo && !linked && <>
          <button type="button" className="card-action" aria-label="Halve original BPM" disabled={tempo.originalBpm / 2 < minBpm}
            onClick={() => updateBpm(tempo.originalBpm / 2)}>÷2</button>
          <button type="button" className="card-action" aria-label="Double original BPM" disabled={tempo.originalBpm * 2 > maxBpm}
            onClick={() => updateBpm(tempo.originalBpm * 2)}>×2</button>
        </>}
        {!linked && <><label>Sync <select aria-label="Tempo sync" value={tempo?.sync ?? "off"} disabled={!tempo || !loop}
          onChange={(event) => { if (tempo) onChange({ ...tempo, sync: event.target.value === "repitch" ? "repitch" : "off" }); }}>
          <option value="off">Off</option>
          <option value="repitch">Repitch</option>
        </select></label>
        <label>Start <select aria-label="Quantized start" value={tempo?.quantize ?? "none"} disabled={!follows}
          onChange={(event) => { if (tempo) onChange({ ...tempo, quantize: event.target.value as Quantize }); }}>
          <option value="none">Now</option>
          <option value="beat">Beat</option>
          <option value="bar">Bar</option>
        </select></label></>}
      </div>
      {loop && <RegionBpmControl seconds={regionSeconds} onApply={updateBpm} />}
      {followerCount > 0 && <div className="tempo-options"><span>Leading {followerCount} {followerCount === 1 ? "loop" : "loops"}</span></div>}
      {linked ? <div className="tempo-options beat-alignment">
        <span className="linked-reference" title={linked.label}>{linked.running ? "Linked to" : "Waiting for"} {linked.label}</span>
        <button type="button" className="card-action" onClick={onUnlink}>Unlink</button>
      </div> : loop && playing && effective !== undefined && <AlignBeatsControl id={id} bpm={effective} references={references}
        followerCount={followerCount} canFollow={tempo?.sync === "off"} onAlign={onAlign} onLink={onLink} />}
    </section>
  );
}
