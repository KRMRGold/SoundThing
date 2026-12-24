import { Handle, Position, useReactFlow } from "@xyflow/react";
import { visualRefreshInterval } from "../adaptivePerformance";
import { useContext, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import * as Tone from "tone";
import { createPortal } from "react-dom";
import { getModulationClock } from "../audio/engine";
import { isModulationAvailable, subscribeModulationAvailability } from "../audio/modulationEngine";
import { defaultEnvelope, defaultLfo, defaultPattern, lfoDivisions, lfoShapes, lfoSeed, maxLfoHz, minLfoHz, modulationTargetKey, parameterRegistry, patternBars, patternResolutions, resizePattern, smoothedLfoWave,
  type ModulationTarget, type ModulatorSettings, type ParameterId } from "../audio/modulation";
import CardKnob from "./CardKnob";
import RangeSlider from "./RangeSlider";
import CardHeading, { CardIdentity } from "./CardHeading";
import ModeSegmented from "./ModeSegmented";
import { readEnvelopeLevel } from "../audio/cardMixer";
import { OverviewContext } from "./CardOverview";

export type ModulationDestination = { id: string; name: string; parameters: ParameterId[] };
const shapeLabels = { sine: "Sine", triangle: "Triangle", square: "Square", saw: "Saw", random: "Smooth random", sampleHold: "Sample & hold", envelope: "Envelope (triggered)" };

const graphWidth = 320;
const graphHeight = 100;

function ModulationGraph({ settings, active, bpm, onChange }: {
  settings: Exclude<ModulatorSettings, { type: "envelope" }>;
  active: boolean;
  bpm: number;
  onChange: (settings: Exclude<ModulatorSettings, { type: "envelope" }>) => void;
}) {
  const graph = useRef<SVGSVGElement>(null);
  const cursor = useRef<SVGRectElement>(null);
  const gesture = useRef<{ pointer: number; steps: number[] } | null>(null);
  const [draft, setDraft] = useState<number[] | null>(null);
  const steps = settings.type === "pattern" ? draft ?? settings.steps : [];
  const point = (value: number) => graphHeight * (1 - value / 100);
  let path: string;
  if (settings.type === "pattern") {
    const width = graphWidth / steps.length;
    path = `M 0 ${point(steps[0])}`;
    steps.forEach((_, index) => {
      const next = point(steps[(index + 1) % steps.length]);
      path += settings.curve === "step" ? ` H ${(index + 1) * width} V ${next}` : ` L ${(index + 1) * width} ${next}`;
    });
  } else {
    const random = settings.shape === "random" || settings.shape === "sampleHold";
    const wave = (phase: number) => smoothedLfoWave(settings, phase * (random ? 4 : 1), lfoSeed("preview"));
    path = Array.from({ length: 129 }, (_, index) => {
      const phase = index / 128;
      return `${index ? "L" : "M"} ${phase * graphWidth} ${point(50 + wave(phase) * settings.depth / 2)}`;
    }).join(" ");
  }
  useEffect(() => {
    const line = cursor.current;
    const element = graph.current;
    if (!active || !line || !element) return;
    let frame = 0;
    let visible = true;
    let lastPaint = -Infinity;
    const paint = (now: number) => {
      frame = 0;
      if (!visible) return;
      if (now - lastPaint < visualRefreshInterval(0) - 1) { frame = requestAnimationFrame(paint); return; }
      lastPaint = now;
      const time = Tone.immediate();
      const clock = settings.type === "pattern" || settings.rateMode === "sync" ? getModulationClock() : undefined;
      const beat = clock ? Math.max(0, clock.beat + (time - clock.time) * clock.bpm / 60) : 0;
      const cycles = settings.type === "pattern" ? beat / (settings.bars * 4)
        : settings.rateMode === "sync" ? beat / settings.beats : time * settings.hz;
      const random = settings.type === "lfo" && (settings.shape === "random" || settings.shape === "sampleHold");
      const x = String((random ? ((cycles % 4 + 4) % 4) / 4 : cycles - Math.floor(cycles)) * graphWidth);
      line.setAttribute("x", x);
      frame = requestAnimationFrame(paint);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !frame) frame = requestAnimationFrame(paint);
      else if (!visible && frame) { cancelAnimationFrame(frame); frame = 0; }
    });
    observer.observe(element);
    frame = requestAnimationFrame(paint);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [settings, active]);

  function edit(event: PointerEvent<SVGSVGElement>) {
    const current = gesture.current;
    if (!current || settings.type !== "pattern") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const x = (event.clientX - bounds.left) / bounds.width * (graphWidth + 8) - 4;
    const y = (event.clientY - bounds.top) / bounds.height * (graphHeight + 8) - 4;
    const slot = Math.max(0, Math.min(current.steps.length - 1, Math.floor(x / graphWidth * current.steps.length)));
    const value = Math.round(Math.max(0, Math.min(100, 100 - y)));
    current.steps = current.steps.map((previous, index) => index === slot ? value : previous);
    setDraft(current.steps);
  }
  function finish(event: PointerEvent<SVGSVGElement>, commit: boolean) {
    const current = gesture.current;
    if (!current || current.pointer !== event.pointerId) return;
    if (commit) edit(event);
    gesture.current = null;
    setDraft(null);
    if (commit && settings.type === "pattern" && current.steps.some((value, index) => value !== settings.steps[index])) {
      onChange({ ...settings, steps: current.steps });
    }
  }

  const period = settings.type === "pattern" ? settings.bars * 4 * 60 / bpm
    : settings.rateMode === "sync" ? settings.beats * 60 / bpm : 1 / settings.hz;
  return <div className="modulation-graph-panel nodrag nopan nowheel">
    <div className="modulation-graph-header">
      <span>{settings.type === "pattern" ? "Automation · drag to edit" : `${settings.shape === "random" || settings.shape === "sampleHold" ? "Random shape preview" : "LFO"} · ±${settings.depth / 2}% range`}</span>
      <span>{period.toFixed(period < 1 ? 3 : 2)} s / cycle</span>
    </div>
    <svg ref={graph} className={`modulation-graph${settings.type === "pattern" ? " editable" : ""}`}
      viewBox="-4 -4 328 108" preserveAspectRatio="none" aria-label={settings.type === "pattern" ? "Automation curve editor" : "LFO waveform preview"}
      onPointerDown={(event) => {
        if (settings.type !== "pattern" || event.button !== 0 || gesture.current) return;
        event.preventDefault(); event.stopPropagation();
        gesture.current = { pointer: event.pointerId, steps: [...settings.steps] };
        event.currentTarget.setPointerCapture(event.pointerId);
        edit(event);
      }}
      onPointerMove={(event) => { if (gesture.current?.pointer === event.pointerId) edit(event); }}
      onPointerUp={(event) => finish(event, true)}
      onPointerCancel={(event) => finish(event, false)}
      onLostPointerCapture={(event) => finish(event, false)}>
      {[0, 25, 50, 75, 100].map(y => <line key={y} x1="0" x2={graphWidth} y1={y} y2={y} className="modulation-grid-line" />)}
      {Array.from({ length: (steps.length || 4) + 1 }, (_, index) => <line key={index}
        x1={index * graphWidth / (steps.length || 4)} x2={index * graphWidth / (steps.length || 4)} y1="0" y2={graphHeight} className="modulation-grid-line" />)}
      <path d={path} className="modulation-curve" />
      {steps.map((value, index) => <circle key={index} cx={index * graphWidth / steps.length} cy={point(value)} r="3" className="modulation-point" />)}
      {active && <rect ref={cursor} className="modulation-playhead" x="0" y="0" width="1.5" height={graphHeight} />}
    </svg>
    <div className="modulation-graph-header"><span>{settings.type === "pattern" ? "0–100% of target range" : "Offset around saved knob value"}</span><span>{active ? "Running" : settings.bypass ? "Bypassed" : "Preview"}</span></div>
  </div>;
}

function EnvelopeMeter({ id, bypass }: { id: string; bypass: boolean }) {
  const bar = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    let lastPaint = -Infinity;
    const paint = (now: number) => {
      frame = requestAnimationFrame(paint);
      if (now - lastPaint < visualRefreshInterval(0) - 1) return;
      lastPaint = now;
      const value = bypass ? 0 : readEnvelopeLevel(id);
      if (bar.current) bar.current.style.width = `${Math.round(value * 100)}%`;
      if (readout.current) readout.current.textContent = `${Math.round(value * 100)}%`;
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [id, bypass]);
  return <div className="envelope-meter-panel nodrag nopan nowheel">
    <div className="modulation-graph-header">
      <span>Envelope · loudness of the sidechain input</span>
      <span ref={readout}>0%</span>
    </div>
    <div className="envelope-meter" role="meter" aria-label="Envelope level" aria-valuemin={0} aria-valuemax={100}>
      <div ref={bar} className="envelope-meter-fill" />
    </div>
    <div className="modulation-graph-header"><span>Wire audio into the left port, Map to a knob</span><span>{bypass ? "Bypassed" : "Listening"}</span></div>
  </div>;
}

export default function ModulationCard({ id, name, settings, bpm, mappings, destinations, pending, onCancel, onMap, onUnmap, onMappingChange, onChange }: {
  id: string;
  name: string;
  settings: ModulatorSettings;
  bpm: number;
  mappings: ModulationTarget[];
  destinations: ModulationDestination[];
  pending?: string;
  onCancel: () => void;
  onMap: (destination: ModulationTarget) => void;
  onUnmap: (destination: ModulationTarget) => void;
  onMappingChange: (destination: ModulationTarget) => void;
  onChange: (settings: ModulatorSettings) => void;
}) {
  const { deleteElements, fitView } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const overview = useContext(OverviewContext);
  const available = useSyncExternalStore(subscribeModulationAvailability, isModulationAvailable);
  const picker = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (pending) picker.current?.focus({ preventScroll: true });
  }, [pending]);
  const names = new Map(destinations.map(({ id: targetId, name: label }) =>
    [targetId, targetId === id ? `${label} (itself)` : label]));
  const choices = new Map<string, ModulationTarget>();
  for (const target of destinations) {
    if (pending && target.id !== pending) continue;
    for (const parameter of target.parameters) {
      const choice = { targetId: target.id, parameter };
      choices.set(modulationTargetKey(choice), choice);
    }
  }

  const dragMapping = useRef<{ pointer: number; x: number; y: number; hover?: HTMLElement } | null>(null);
  const [dragLine, setDragLine] = useState<{ x: number; y: number; toX: number; toY: number } | null>(null);
  useEffect(() => () => { dragMapping.current?.hover?.classList.remove("modulation-drop-hover"); }, []);
  function mappingAt(x: number, y: number) {
    const element = document.elementFromPoint(x, y);
    const knob = element?.closest<HTMLElement>(".card-knob");
    const control = knob?.querySelector<HTMLInputElement>("input[data-modulation-parameter]");
    const targetId = element?.closest(".react-flow__node")?.getAttribute("data-id");
    if (!targetId) return;
    const target = destinations.find((entry) => entry.id === targetId);
    if (!target) return;
    const parameter = control?.dataset.modulationParameter;
    const choice = control
      ? target.parameters.find((entry) => entry === parameter)
      : !knob && target.parameters.length === 1 ? target.parameters[0] : undefined;
    if (!choice) return;
    return { target: { targetId, parameter: choice }, hover: knob ?? element?.closest<HTMLElement>(".sound-thing") };
  }
  function moveMapping(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragMapping.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    const hit = mappingAt(event.clientX, event.clientY);
    drag.hover?.classList.remove("modulation-drop-hover");
    drag.hover = hit?.hover ?? undefined;
    drag.hover?.classList.add("modulation-drop-hover");
    setDragLine({ x: drag.x, y: drag.y, toX: event.clientX, toY: event.clientY });
  }
  function finishMapping(event: PointerEvent<HTMLButtonElement>, commit: boolean) {
    const drag = dragMapping.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    drag.hover?.classList.remove("modulation-drop-hover");
    dragMapping.current = null;
    setDragLine(null);
    if (commit) {
      const hit = mappingAt(event.clientX, event.clientY);
      if (hit) onMap(hit.target);
      else if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) picker.current?.focus();
    }
  }

  return <article className={`sound-thing modulation-card${compact ? " card-compact" : ""}`} aria-label={name}>
    <Handle type="source" position={Position.Right} id="modulation-out" className="modulation-port"
      aria-label={`Modulation output for ${name}`} title="Drag to a card's modulation input" />
    {(settings.type === "lfo" || settings.type === "envelope") && <Handle type="target" position={Position.Left} id="modulation-in" className="modulation-port"
      aria-label={`Modulation input for ${name}`} title={settings.type === "lfo"
        ? "Connect an LFO or automation pattern (including this one) to Rate/Depth/Smooth"
        : "Connect an LFO or automation pattern to Attack/Release/Gain"} />}
    {settings.type === "envelope" && <Handle type="target" position={Position.Left} id="control-in" className="control-port"
      aria-label={`Envelope input for ${name}`} title="Audio whose loudness drives the mapped knobs" />}
    <Handle type="target" position={Position.Left} id="event-in" className="event-port"
      aria-label={`Event input for ${name}`} title="A loop event can toggle bypass or randomize this card" />
    <div className="sound-thing-top">
      <CardHeading name={name}
        mode={<button type="button" className="header-glyph header-mode bypass-button nodrag nopan nowheel" aria-pressed={settings.bypass}
          onClick={() => onChange({ ...settings, bypass: !settings.bypass })}>Bypass</button>}
        actions={<button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card" aria-label="Delete card"
          onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>} />
    </div>
    <div className="resonator-top nodrag nopan nowheel"><ModeSegmented label="Modulator mode" value={settings.type}
      onChange={type => onChange({ ...(type === "lfo" ? defaultLfo : type === "envelope" ? defaultEnvelope : defaultPattern), bypass: settings.bypass })}
      options={[{ value: "lfo", label: "LFO" }, { value: "pattern", label: "Automation" }, { value: "envelope", label: "Envelope" }]} /></div>
    {settings.type === "envelope"
      ? <EnvelopeMeter id={id} bypass={settings.bypass} />
      : <ModulationGraph settings={settings} bpm={bpm} active={!overview && available && !settings.bypass && mappings.length > 0} onChange={onChange} />}
    {settings.type === "envelope" ? <>
      <div className="modulation-knobs">
        <CardKnob label="Attack" modulationParameter="envFollowerAttack" resetValue={defaultEnvelope.attackMs} min={0} max={500} step={1} value={settings.attackMs} display={`${settings.attackMs} ms`}
          onChange={(attackMs) => onChange({ ...settings, attackMs })} />
        <CardKnob label="Release" modulationParameter="envFollowerRelease" resetValue={defaultEnvelope.releaseMs} min={10} max={2000} step={5} value={settings.releaseMs} display={`${settings.releaseMs} ms`}
          onChange={(releaseMs) => onChange({ ...settings, releaseMs })} />
        <CardKnob label="Gain" modulationParameter="envFollowerGain" resetValue={defaultEnvelope.gain} min={0} max={400} step={5} value={settings.gain} display={`${settings.gain}%`}
          onChange={(gain) => onChange({ ...settings, gain })} />
      </div>
    </> : settings.type === "lfo" ? <>
      <div className="modulation-options">
        <label className="effect-option nodrag nopan nowheel">Shape
          <select aria-label="LFO shape" value={settings.shape} onChange={(event) => {
            const shape = lfoShapes.find((value) => value === event.currentTarget.value);
            if (shape) onChange({ ...settings, shape });
          }}>
            {lfoShapes.map((shape) => <option value={shape} key={shape}>{shapeLabels[shape]}</option>)}
          </select>
        </label>
        <label className="effect-option nodrag nopan nowheel">Clock
          <select aria-label="LFO rate mode" value={settings.rateMode}
            onChange={(event) => onChange({ ...settings, rateMode: event.currentTarget.value === "hz" ? "hz" : "sync" })}>
            <option value="sync">Sync</option>
            <option value="hz">Hz</option>
          </select>
        </label>
      </div>
      <div className="modulation-knobs">
        {settings.rateMode === "hz"
          ? <CardKnob label="Rate" modulationParameter="lfoRate" resetValue={defaultLfo.hz} min={minLfoHz} max={maxLfoHz} step={0.05} value={settings.hz} display={`${settings.hz.toFixed(2)} Hz`}
            onChange={(hz) => onChange({ ...settings, hz })} />
          : <label className="effect-option nodrag nopan nowheel">Rate
            <select aria-label="LFO sync rate" value={settings.beats} onChange={(event) => {
              const rate = lfoDivisions.find(({ beats }) => beats === Number(event.currentTarget.value));
              if (rate) onChange({ ...settings, beats: rate.beats });
            }}>
              {lfoDivisions.map(({ beats, name: label }) => <option value={beats} key={beats}>{label}</option>)}
            </select>
          </label>}
        <CardKnob label="Depth" modulationParameter="lfoDepth" resetValue={defaultLfo.depth} min={0} max={100} step={1} value={settings.depth} display={`${settings.depth}%`}
          onChange={(depth) => onChange({ ...settings, depth })} />
        <CardKnob label="Smooth" modulationParameter="lfoSmooth" resetValue={0} min={0} max={100} step={1} value={settings.smooth ?? 0} display={`${settings.smooth ?? 0}%`}
          title="Smoothing: rounds steps and jumps into glides"
          onChange={(smooth) => onChange({ ...settings, smooth: smooth || undefined })} />
      </div>
    </> : <>
      <div className="modulation-options">
        <label className="effect-option nodrag nopan nowheel">Length
          <select aria-label="Pattern length" value={settings.bars} onChange={(event) => {
            const bars = patternBars.find((value) => value === Number(event.currentTarget.value));
            if (bars) onChange({ ...settings, bars });
          }}>
            {patternBars.map((bars) => <option value={bars} key={bars}>{bars} {bars === 1 ? "bar" : "bars"}</option>)}
          </select>
        </label>
        <label className="effect-option nodrag nopan nowheel">Curve
          <select aria-label="Pattern curve" value={settings.curve}
            onChange={(event) => onChange({ ...settings, curve: event.currentTarget.value === "ramp" ? "ramp" : "step" })}>
            <option value="step">Step</option>
            <option value="ramp">Ramp</option>
          </select>
        </label>
      </div>
      <label className="effect-option nodrag nopan nowheel">Resolution
        <select aria-label="Pattern resolution" value={settings.steps.length} onChange={(event) => {
          const count = patternResolutions.find((value) => value === Number(event.currentTarget.value));
          if (count) onChange(resizePattern(settings, count));
        }}>
          {patternResolutions.map(count => <option key={count} value={count}>{count} steps</option>)}
        </select>
      </label>
      <details className="automation-values nodrag nopan nowheel" open>
      <summary>Step values</summary>
      <div className="automation-steps" role="group" aria-label="Automation steps">
        {settings.steps.map((step, index) => <label key={index}>
          <RangeSlider vertical min={0} max={100} step={1} value={step} title={`${step}%`}
            aria-label={`Step ${index + 1}`} aria-valuetext={`${step}%`}
            onChange={(event) => {
              const value = event.currentTarget.valueAsNumber;
              onChange({ ...settings, steps: settings.steps.map((previous, slot) => slot === index ? value : previous) });
            }} />
          <span aria-hidden="true">{index + 1}</span>
        </label>)}
      </div>
      </details>
    </>}
    {!available && <p className="ducker-status" role="status">Modulation unavailable</p>}
    <div className="effect-option modulation-picker nodrag nopan nowheel">
      <button type="button" className="card-action modulation-map-drag" aria-label="Drag to map parameter"
        title="Drag onto a knob to map it directly. Click to choose a target instead." disabled={!destinations.some(target => target.parameters.length)}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault(); event.stopPropagation();
          dragMapping.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
          moveMapping(event);
        }}
        onPointerMove={moveMapping}
        onPointerUp={(event) => finishMapping(event, true)}
        onPointerCancel={(event) => finishMapping(event, false)}
        onLostPointerCapture={(event) => finishMapping(event, false)}
        onClick={(event) => { if (event.detail === 0) picker.current?.focus(); }}>Map to ↗</button>
      {dragLine && createPortal(<svg className="modulation-drag-line" aria-hidden="true">
        <line x1={dragLine.x} y1={dragLine.y} x2={dragLine.toX} y2={dragLine.toY} stroke="#a6ccd8" strokeWidth="2" strokeDasharray="5 3" />
        <circle cx={dragLine.toX} cy={dragLine.toY} r="4" fill="#a6ccd8" />
      </svg>, document.body)}
      <select ref={picker} aria-label="Modulation target" value="" disabled={!choices.size} onKeyDown={(event) => {
        if (event.key === "Escape" && pending) onCancel();
      }} onChange={(event) => {
        const target = choices.get(event.currentTarget.value);
        if (target) onMap(target);
      }}>
        <option value="">{pending ? "Choose parameter" : "Add target"}</option>
        {destinations.filter((target) => !pending || target.id === pending).map((target) => {
          const choicesForCard = target.parameters.map((parameter) => ({ targetId: target.id, parameter }));
          if (!choicesForCard.length) return null;
          return <optgroup key={target.id} label={target.id === id ? `${target.name} (itself)` : target.name}>
            {choicesForCard.map((option) => <option key={option.parameter} value={modulationTargetKey(option)}>
              {pending ? "" : `${target.id === id ? `${target.name} (itself)` : target.name} · `}{parameterRegistry[option.parameter].label}
            </option>)}
          </optgroup>;
        })}
      </select>
    </div>
    {!mappings.length && <p className="modulation-empty">Drag Map to onto a knob.</p>}
    {!!mappings.length && <ul className="modulation-maps nodrag nopan nowheel" aria-label="Mapped parameters">
      {mappings.map((target) => {
        const label = `${names.get(target.targetId) ?? "Card"} · ${parameterRegistry[target.parameter].label}`;
        return <li key={modulationTargetKey(target)}>
          <span title={label}><button type="button" className="modulation-target-jump" title={`Go to ${label}`}
            onClick={() => void fitView({ nodes: [{ id: target.targetId }], maxZoom: 1.3, padding: 0.35, duration: 180 })}>{label}</button><small>{parameterRegistry[target.parameter].min}–{parameterRegistry[target.parameter].max} {parameterRegistry[target.parameter].unit}</small>
            <span className="mapping-adjustments">
              <label>Strength <RangeSlider min={0} max={100} step={1}
                aria-label={`${label} strength`} value={target.strength ?? 100}
                onChange={event => onMappingChange({ ...target, strength: event.currentTarget.valueAsNumber })} />
                <output>{target.strength ?? 100}%</output>
              </label>
              <button type="button" className="card-action" aria-label={`Invert ${label} modulation`} aria-pressed={target.inverted === true}
                onClick={() => onMappingChange({ ...target, inverted: !target.inverted })}>Invert</button>
            </span>
          </span>
          <button type="button" className="icon-button" aria-label={`Remove ${label} modulation`} onClick={() => onUnmap(target)}>×</button>
        </li>;
      })}
    </ul>}
  </article>;
}
