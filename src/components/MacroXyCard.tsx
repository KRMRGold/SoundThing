import { useRef, useState } from "react";
import ModeSegmented from "./ModeSegmented";
import { Handle, Position, useReactFlow } from "@xyflow/react";
import CardHeading from "./CardHeading";
import RangeSlider from "./RangeSlider";
import CardKnob from "./CardKnob";
import { parameterRegistry, type ParameterId } from "../audio/modulation";
import {
  maxMacroTargets, normalizeMacroXy,
  type MacroTarget, type MacroXyAction, type MacroXySettings,
} from "../audio/macroXy";

export type MacroDestination = { id: string; name: string; parameters: ParameterId[] };

/** The XY pad itself, shared by the full card and the overview tile.
 * X runs left→right, Y bottom→top (up is more, unlike Morph's
 * snapshot corners). */
export function MacroXyPad({ value, onMacro, overview = false }: {
  value: MacroXySettings; onMacro: (action: MacroXyAction) => void; overview?: boolean;
}) {
  const pad = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; group: symbol } | null>(null);
  function xyFromEvent(event: React.PointerEvent) {
    const rect = pad.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(100, (event.clientX - rect.left) / rect.width * 100)),
      y: Math.max(0, Math.min(100, 100 - (event.clientY - rect.top) / rect.height * 100)),
    };
  }
  return <div ref={pad} className={`morph-pad macro-pad nodrag nopan nowheel${overview ? " morph-pad-overview" : ""}`}
    role="group" aria-label={overview ? "Overview macro XY pad" : "Macro XY pad"}
    title="Drag to drive the knobs assigned to X and Y"
    onPointerDown={(event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      drag.current = { pointer: event.pointerId, group: Symbol() };
      event.currentTarget.setPointerCapture(event.pointerId);
      onMacro({ kind: "xy", ...xyFromEvent(event), group: drag.current.group });
    }}
    onPointerMove={(event) => {
      if (drag.current?.pointer !== event.pointerId) return;
      onMacro({ kind: "xy", ...xyFromEvent(event), group: drag.current.group });
    }}
    onPointerUp={(event) => {
      if (drag.current?.pointer === event.pointerId) drag.current = null;
    }}
    onPointerCancel={() => { drag.current = null; }}>
    <span className="macro-axis-label macro-axis-y" aria-hidden="true">Y ↑</span>
    <span className="macro-axis-label macro-axis-x" aria-hidden="true">X →</span>
    <span className="morph-crosshair" aria-hidden="true" style={{ left: `${value.x}%` }} />
    <span className="macro-crosshair-y" aria-hidden="true" style={{ top: `${100 - value.y}%` }} />
    <span className="morph-puck" aria-hidden="true"
      style={{ left: `clamp(10px, ${value.x}%, calc(100% - 10px))`,
        top: `clamp(10px, ${100 - value.y}%, calc(100% - 10px))` }} />
  </div>;
}

function TargetRows({ label, targets, destinations, onTargets }: {
  label: string;
  targets: MacroTarget[];
  destinations: MacroDestination[];
  onTargets: (targets: (MacroTarget & { fresh?: boolean })[]) => void;
}) {
  const replace = (index: number, target: MacroTarget & { fresh?: boolean }) =>
    onTargets(targets.map((entry, i) => i === index ? target : entry));
  return <div className="macro-targets nodrag nopan nowheel" role="group" aria-label={`${label} targets`}>
    <div className="macro-targets-head">
      <strong>{label} drives</strong>
      <button type="button" className="card-action" disabled={!destinations.length || targets.length >= maxMacroTargets}
        title={destinations.length ? `Assign a knob to ${label}` : "Add a sound or effect card first"}
        onClick={() => {
          const first = destinations.find((destination) => destination.parameters.length);
          if (!first) return;
          onTargets([...targets, { cardId: first.id, parameter: first.parameters[0], min: 0, max: 100, fresh: true }]);
        }}>+ {label} target</button>
    </div>
    {targets.map((target, index) => {
      const destination = destinations.find((entry) => entry.id === target.cardId);
      const parameters = destination?.parameters ?? [target.parameter];
      return <div className="macro-target" key={index}>
        <select aria-label={`${label} target ${index + 1} card`} value={target.cardId}
          onChange={(event) => {
            const next = destinations.find((entry) => entry.id === event.target.value);
            if (!next?.parameters.length) return;
            replace(index, { ...target, cardId: next.id,
              parameter: next.parameters.includes(target.parameter) ? target.parameter : next.parameters[0],
              fresh: true });
          }}>
          {!destination && <option value={target.cardId}>Missing card</option>}
          {destinations.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <select aria-label={`${label} target ${index + 1} knob`} value={target.parameter}
          onChange={(event) => replace(index, { ...target, parameter: event.target.value as ParameterId, fresh: true })}>
          {parameters.map((parameter) => <option key={parameter} value={parameter}>
            {parameterRegistry[parameter].label}</option>)}
        </select>
        <label className="macro-range">Min
          <input aria-label={`${label} target ${index + 1} minimum`} type="number" min={0} max={100} step={1}
            value={Math.round(target.min)}
            onChange={(event) => replace(index, { ...target,
              min: Math.max(0, Math.min(100, event.target.valueAsNumber || 0)) })} />
        </label>
        <label className="macro-range">Max
          <input aria-label={`${label} target ${index + 1} maximum`} type="number" min={0} max={100} step={1}
            value={Math.round(target.max)}
            onChange={(event) => replace(index, { ...target,
              max: Math.max(0, Math.min(100, event.target.valueAsNumber || 0)) })} />
        </label>
        <button type="button" className="card-action" aria-pressed={Boolean(target.invert)} aria-label={`Invert ${label} target ${index + 1}`}
          title="Invert: the knob sweeps the other way as the axis rises"
          onClick={() => replace(index, { ...target, invert: !target.invert || undefined,
            min: target.max, max: target.min })}>Invert</button>
        <button type="button" className="card-action" aria-label={`Remove ${label} target ${index + 1}`}
          onClick={() => onTargets(targets.filter((_, i) => i !== index))}>×</button>
      </div>;
    })}
    {!targets.length && <small className="macro-empty">No knobs assigned to {label} yet.</small>}
  </div>;
}

/** Macro XY: one pad directly driving assigned knobs — X targets sweep
 * left→right, Y targets bottom→top, each over its own Min–Max range. */
export function MacroXyCard({ id, name, value, destinations, onMacro, onMode }: {
  id: string; name: string; value: MacroXySettings;
  destinations: MacroDestination[];
  onMacro: (action: MacroXyAction) => void;
  onMode?: (mode: "morph" | "macro") => void;
}) {
  const { deleteElements } = useReactFlow();
  const available = destinations.filter((destination) => destination.id !== id && destination.parameters.length);
  const settings = normalizeMacroXy(value);
  const [selectedKnob, setSelectedKnob] = useState(0);
  const knob = settings.knobs[selectedKnob];
  return <article className="sound-thing morph-card macro-card" aria-label={name}>
    <Handle type="target" position={Position.Left} id="modulation-in" className="modulation-port"
      aria-label={`Modulation input for ${name}`} title="Connect an LFO or automation pattern to Macro X/Y" />
    <div className="sound-thing-top">
      <CardHeading name={name} actions={<button className="card-action nodrag" aria-label="Delete card"
        onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>}>
        <small>Macro XY + knobs</small>
      </CardHeading>
    </div>
    {onMode && <div className="resonator-top nodrag nopan nowheel"><ModeSegmented label="XY mode" value="macro" onChange={onMode} options={[{ value: "morph", label: "Morph" }, { value: "macro", label: "Macro" }]} /></div>}
    <MacroXyPad value={value} onMacro={onMacro} />
    <div className="morph-xy nodrag nopan nowheel">
      <label>X<RangeSlider aria-label="Macro X" data-modulation-parameter="macroX" title="Right-click for modulation / MIDI Learn" step={0.1} value={value.x}
        onChange={(event) => onMacro({ kind: "xy", x: event.target.valueAsNumber, y: value.y })} /></label>
      <label>Y<RangeSlider aria-label="Macro Y" data-modulation-parameter="macroY" title="Right-click for modulation / MIDI Learn" step={0.1} value={value.y}
        onChange={(event) => onMacro({ kind: "xy", x: value.x, y: event.target.valueAsNumber })} /></label>
    </div>
    <TargetRows label="X" targets={value.xTargets} destinations={available}
      onTargets={(targets) => onMacro({ kind: "targets", axis: "x", targets })} />
    <TargetRows label="Y" targets={value.yTargets} destinations={available}
      onTargets={(targets) => onMacro({ kind: "targets", axis: "y", targets })} />
    <div className="macro-knobs nodrag nopan nowheel" role="group" aria-label="Macro knobs">
      {settings.knobs.map((entry, index) => <div key={index}
        className={`macro-knob${index === selectedKnob ? " is-selected" : ""}`}>
        <CardKnob label={entry.name} ariaLabel={entry.name}
          modulationParameter={`macro${index + 1}` as ParameterId}
          min={0} max={100} step={0.1} resetValue={50} value={entry.value}
          display={(v) => `${Math.round(v)}%`}
          title="Drag to drive every knob assigned to this macro. Right-click for modulation / MIDI Learn."
          onChange={(v) => { setSelectedKnob(index); onMacro({ kind: "knob", index, value: v }); }} />
        <button type="button" className="card-action macro-knob-edit"
          aria-pressed={index === selectedKnob}
          aria-label={`Edit ${entry.name} targets`}
          title={`Assign knobs to ${entry.name}`}
          onClick={() => setSelectedKnob(index)}>
          {entry.targets.length ? `${entry.targets.length} target${entry.targets.length === 1 ? "" : "s"}` : "Assign"}
        </button>
      </div>)}
    </div>
    <label className="macro-knob-name nodrag nopan nowheel">Name
      <input aria-label={`Macro knob ${selectedKnob + 1} name`} type="text" maxLength={40}
        defaultValue={knob.name} key={`${selectedKnob}-${knob.name}`}
        onBlur={(event) => onMacro({ kind: "knobName", index: selectedKnob, name: event.target.value })}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
    </label>
    <TargetRows label={knob.name} targets={knob.targets} destinations={available}
      onTargets={(targets) => onMacro({ kind: "knobTargets", index: selectedKnob, targets })} />
    <small className="morph-hint">
      Drag the pad or a macro knob to drive everything assigned to it. Min–Max is the part of each knob's travel the control sweeps.
    </small>
  </article>;
}
