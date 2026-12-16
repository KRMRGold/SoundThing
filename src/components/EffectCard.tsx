import { Handle, Position, useReactFlow, useUpdateNodeInternals } from "@xyflow/react";
import { useContext, useLayoutEffect, type DragEvent, type ReactNode } from "react";
import { defaultDelay, delayDivisions, delaySeconds, maxDelayFeedback, type DelaySettings, type StoredEffect } from "../audio/routing";
import CardKnob from "./CardKnob";
import CardHeading, { CardIdentity } from "./CardHeading";
import { maxEffectGainDb } from "../audio/effectGain";

export type EffectCardPorts = {
  id: string;
  name: string;
  outputId?: string;
  controlOutput?: boolean;
  modulationInput?: boolean;
  destinations: readonly Pick<StoredEffect, "id" | "name">[];
  onOutput: (effectId: string | undefined) => void;
};

export default function EffectCard({ id, name, outputId, destinations, onOutput, controlOutput, modulationInput, kind, bypass, onBypass, gainDb, onGainChange, children, onDragOver, onDrop }: EffectCardPorts & {
  gainDb?: number;
  onGainChange: (outputGainDb: number) => void;
  kind: "filter" | "delay" | "reverb" | "ducker" | "distortion" | "compressor" | "limiter";
  bypass: boolean;
  onBypass: () => void;
  children: ReactNode;
  onDragOver?: (event: DragEvent<HTMLElement>) => void;
  onDrop?: (event: DragEvent<HTMLElement>) => void;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const updateNodeInternals = useUpdateNodeInternals();
  useLayoutEffect(() => { updateNodeInternals(id); }, [controlOutput, id, kind, modulationInput, updateNodeInternals]);
  return <article className={`sound-thing effect-card ${kind}-card${compact ? " card-compact" : ""}`} aria-label={name} onDragOver={onDragOver} onDrop={onDrop}>
    <Handle type="target" position={Position.Left} id="audio-in" className="audio-port"
      aria-label={`Audio input for ${name}`} title={`Audio input for ${name}`} />
    <Handle type="source" position={Position.Right} id="audio-out" className="audio-port"
      aria-label={`Audio output for ${name}`} title={`Audio output for ${name}`} />
    {kind === "ducker" && <Handle type="target" position={Position.Left} id="control-in" className="control-port"
      aria-label={`Sidechain input for ${name}`} title="Sidechain trigger input" />}
    {controlOutput && <Handle type="source" position={Position.Right} id="control-out" className="control-port"
      aria-label={`Control output for ${name}`} title="Send this output as a sidechain trigger" />}
    {modulationInput && <Handle type="target" position={Position.Left} id="modulation-in" className="modulation-port"
      aria-label={`Modulation input for ${name}`} title="Connect an LFO or automation pattern" />}
    <div className="sound-thing-top">
      <CardHeading name={name}
        mode={<button type="button" className="header-glyph header-mode nodrag nopan nowheel" aria-pressed={bypass} onClick={onBypass}>Bypass</button>}
        actions={<button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card" aria-label="Delete card"
          onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>} />
    </div>
    {children}
    <div className="effect-knobs effect-gain">
      <CardKnob label="Gain" min={-maxEffectGainDb} max={maxEffectGainDb} step={0.5} resetValue={0}
        value={gainDb ?? 0} display={value => `${value > 0 ? "+" : ""}${value} dB`}
        onChange={onGainChange} />
    </div>
    <label className="card-output nodrag nopan nowheel">Output
      <select aria-label="Audio output" value={outputId ?? ""} onChange={(event) => onOutput(event.target.value || undefined)}
        disabled={!destinations.length}>
        <option value="">Master</option>
        {destinations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  </article>;
}

export function DelayCard({ settings, bpm, onChange, ...ports }: EffectCardPorts & {
  settings: DelaySettings;
  bpm: number;
  onChange: (changes: Partial<DelaySettings>) => void;
}) {
  return <EffectCard {...ports} kind="delay" bypass={settings.bypass} gainDb={settings.outputGainDb} onGainChange={outputGainDb => onChange({ outputGainDb })} onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time">
      <label className="effect-option nodrag nopan nowheel">Time
        <select aria-label="Delay time" value={settings.beats} onChange={(event) => {
          const division = delayDivisions.find(({ beats }) => beats === Number(event.currentTarget.value));
          if (division) onChange({ beats: division.beats });
        }}>
          {delayDivisions.map(({ beats, label }) => <option value={beats} key={beats}>{label}</option>)}
        </select>
      </label>
      <output aria-label="Delay interval">{Math.round(delaySeconds(settings.beats, bpm) * 1000)} ms</output>
    </div>
    <div className="effect-knobs">
      <CardKnob label="Feedback" modulationParameter="feedback" resetValue={defaultDelay.feedback} min={0} max={maxDelayFeedback} step={1} value={settings.feedback}
        display={`${settings.feedback}%`} onChange={(feedback) => onChange({ feedback })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultDelay.mix} min={0} max={100} step={1} value={settings.mix}
        display={`${settings.mix}%`} onChange={(mix) => onChange({ mix })} />
    </div>
  </EffectCard>;
}
