import { useCardMeasurement } from "./useCardMeasurement";
import { Handle, Position, useReactFlow } from "@xyflow/react";
import { Children, createContext, useContext, useState, useLayoutEffect, type CSSProperties, type DragEvent, type ReactNode } from "react";
import { defaultDelay, delayDivisions, delaySeconds, maxDelayFeedback, type DelaySettings, type StoredEffect } from "../audio/routing";
import CardKnob from "./CardKnob";
import CardHeading, { CardIdentity } from "./CardHeading";
import { maxEffectGainDb } from "../audio/effectGain";
import { balancedKnobColumns } from "./effectKnobGrid";
import ModeSegmented from "./ModeSegmented";

// The Gain knob lives in the effect's own knob grid (shorter cards);
// EffectCard provides it and each card drops <EffectGainKnob /> into its
// .effect-knobs row.
const EffectGain = createContext<{ gainDb?: number; onGainChange: (outputGainDb: number) => void } | null>(null);

export function EffectGainKnob() {
  const gain = useContext(EffectGain);
  if (!gain) return null;
  return <CardKnob label="Gain" modulationParameter="outputGain" min={-maxEffectGainDb} max={maxEffectGainDb} step={0.5} resetValue={0}
    value={gain.gainDb ?? 0} display={value => `${value > 0 ? "+" : ""}${value} dB`}
    onChange={gain.onGainChange} />;
}

// Smart knob grid: counts its knobs and balances them into rows
// (6 = 3+3, 8 = 4+4, ...) via --knob-cols; the playground max-per-row
// setting caps the column count in CSS.
export function EffectKnobs({ className, children }: { className?: string; children: ReactNode }) {
  const count = Children.toArray(children).length;
  return <div className={`effect-knobs${className ? ` ${className}` : ""}`}
    style={{ "--knob-cols": balancedKnobColumns(count) } as CSSProperties}>{children}</div>;
}

export type EffectCardPorts = {
  id: string;
  name: string;
  outputIds?: readonly string[];
  masterOutput?: boolean;
  controlOutput?: boolean;
  controlInput?: boolean;
  modulationInput?: boolean;
  destinations: readonly Pick<StoredEffect, "id" | "name">[];
  onOutputs: (effectIds: string[], masterOutput: boolean | undefined) => void;
};

// Multi-output picker: Master plus any number of effects (including the
// card itself for feedback). Master is on by default when nothing else
// is connected.
export function OutputPicker({ selfId, destinations, outputIds, masterOutput, onOutputs }: {
  selfId: string;
  destinations: readonly Pick<StoredEffect, "id" | "name">[];
  outputIds?: readonly string[];
  masterOutput?: boolean;
  onOutputs: (effectIds: string[], masterOutput: boolean | undefined) => void;
}) {
  const selected = outputIds ?? [];
  const master = masterOutput ?? selected.length === 0;
  const names = destinations.filter(({ id }) => selected.includes(id))
    .map(({ id, name }) => id === selfId ? `${name} (itself)` : name);
  const summary = [...(master ? ["Master"] : []), ...names].join(" + ") || "Nothing";
  const toggle = (effectId: string, checked: boolean) => {
    const next = checked ? [...selected, effectId] : selected.filter((id) => id !== effectId);
    // First effect route replaces the default Master send (legacy
    // behavior); feedback into itself keeps Master on so it is audible.
    // Removing the last route restores the default Master send.
    onOutputs(next, checked && effectId === selfId ? true
      : checked && masterOutput === undefined ? false
      : !checked && next.length === 0 && masterOutput === false ? undefined
      : masterOutput);
  };
  const [open, setOpen] = useState(false);
  return <details className="card-output nodrag nopan nowheel" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary aria-label="Audio output" title="Choose outputs: Master and/or any effects, including itself for feedback">
      Output · {summary}
    </summary>
    {open && <div className="output-options">
      <label><input type="checkbox" checked={master}
        onChange={(event) => onOutputs([...selected], event.target.checked)} /> Master</label>
      {destinations.map(({ id, name }) => <label key={id}>
        <input type="checkbox" checked={selected.includes(id)}
          onChange={(event) => toggle(id, event.target.checked)} />
        {id === selfId ? `${name} (itself)` : name}
      </label>)}
    </div>}
  </details>;
}

export default function EffectCard({ id, name, outputIds, masterOutput, destinations, onOutputs, controlOutput, controlInput, modulationInput, kind, bypass, onBypass, gainDb, onGainChange, children, onDragOver, onDrop }: EffectCardPorts & {
  gainDb?: number;
  onGainChange: (outputGainDb: number) => void;
  kind: "filter" | "delay" | "reverb" | "ducker" | "distortion" | "compressor" | "limiter" | "eq" | "resonator" | "tape" | "synth" | "shuffler" | "granulator" | "multitap" | "bitcrush" | "noisify" | "vocoder" | "spectral" | "wavefolder" | "repeater" | "freqShift" | "granularDelay" | "crossSynth" | "physical" | "bus" | "liveInput" | "utilityFx";
  bypass: boolean;
  onBypass: () => void;
  children: ReactNode;
  onDragOver?: (event: DragEvent<HTMLElement>) => void;
  onDrop?: (event: DragEvent<HTMLElement>) => void;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const updateNodeInternals = useCardMeasurement();
  useLayoutEffect(() => { updateNodeInternals(id); }, [controlOutput, controlInput, id, kind, modulationInput, updateNodeInternals]);
  return <article className={`sound-thing effect-card ${kind}-card${compact ? " card-compact" : ""}`} aria-label={name} onDragOver={onDragOver} onDrop={onDrop}>
    {kind !== "liveInput" && <Handle type="target" position={Position.Left} id="audio-in" className="audio-port"
      aria-label={`Audio input for ${name}`} title={`Audio input for ${name}`} />}
    <Handle type="source" position={Position.Right} id="audio-out" className="audio-port"
      aria-label={`Audio output for ${name}`} title={`Audio output for ${name}`} />
    {kind === "ducker" && <Handle type="target" position={Position.Left} id="control-in" className="control-port"
      aria-label={`Sidechain input for ${name}`} title="Sidechain trigger input" />}
    {kind === "vocoder" && <Handle type="target" position={Position.Left} id="control-in" className="control-port"
      aria-label={`Carrier input for ${name}`} title="Carrier input: wire any card in to replace the internal carrier" />}
    {kind === "crossSynth" && <Handle type="target" position={Position.Left} id="control-in" className="control-port"
      aria-label={`Shape input for ${name}`} title="Shape input: wire any card in — its spectrum shapes the main input" />}
    {controlInput && <Handle type="target" position={Position.Left} id="control-in" className="control-port"
      aria-label={`Sidechain input for ${name}`} title="Sidechain input: this signal opens the gate" />}
    {controlOutput && <Handle type="source" position={Position.Right} id="control-out" className="control-port"
      aria-label={`Control output for ${name}`} title="Send this output as a sidechain trigger" />}
    <Handle type="target" position={Position.Left} id="event-in" className="event-port"
      aria-label={`Event input for ${name}`} title="A loop event can toggle bypass or randomize this card" />
    {modulationInput && <Handle type="target" position={Position.Left} id="modulation-in" className="modulation-port"
      aria-label={`Modulation input for ${name}`} title="Connect an LFO or automation pattern" />}
    {(kind === "synth" || kind === "resonator" || kind === "crossSynth" || kind === "physical") && <>
      <Handle type="target" position={Position.Left} id="note-in" className="note-port"
        aria-label={`Note input for ${name}`} title="Play this card from a linked instrument's keys" />
      <Handle type="source" position={Position.Right} id="note-out" className="note-port"
        aria-label={`Note output for ${name}`} title="Drag notes to another instrument to layer them" />
    </>}
    <div className="sound-thing-top">
      <CardHeading name={name}
        mode={<button type="button" className="header-glyph header-mode bypass-button nodrag nopan nowheel" aria-pressed={bypass} onClick={onBypass}>Bypass</button>}
        actions={<button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card" aria-label="Delete card"
          onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>} />
    </div>
    <EffectGain.Provider value={{ gainDb, onGainChange }}>{children}</EffectGain.Provider>
    <OutputPicker selfId={id} destinations={destinations} outputIds={outputIds} masterOutput={masterOutput} onOutputs={onOutputs} />
  </article>;
}

export function DelayCard({ settings, bpm, onChange, onTaps, onMode, ...ports }: EffectCardPorts & {
  settings: DelaySettings;
  bpm: number;
  onChange: (changes: Partial<DelaySettings>) => void;
  /** Raise Taps past 1 to become a multi-tap delay. */
  onTaps?: (taps: number) => void;
  onMode?: (mode: "echo" | "spectral" | "granular") => void;
}) {
  return <EffectCard {...ports} kind="delay" bypass={settings.bypass} gainDb={settings.outputGainDb} onGainChange={outputGainDb => onChange({ outputGainDb })} onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time">
      {onMode && <ModeSegmented label="Delay mode" value="echo" onChange={onMode}
        options={[{ value: "echo", label: "Echo" }, { value: "spectral", label: "Spectral" }, { value: "granular", label: "Granular" }]} />}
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
    <EffectKnobs>
      <CardKnob label="Feedback" modulationParameter="feedback" resetValue={defaultDelay.feedback} min={0} max={maxDelayFeedback} step={1} value={settings.feedback}
        display={`${settings.feedback}%`} onChange={(feedback) => onChange({ feedback })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultDelay.mix} min={0} max={100} step={1} value={settings.mix}
        display={`${settings.mix}%`} onChange={(mix) => onChange({ mix })} />
      {onTaps && <CardKnob label="Taps" resetValue={1} min={1} max={8} step={1} value={1}
        display="1" title="Delay heads — raise past 1 for multi-tap echoes"
        onChange={(taps) => onTaps(Math.round(taps))} />}
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
