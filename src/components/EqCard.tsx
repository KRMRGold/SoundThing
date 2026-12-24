import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { visualRefreshInterval } from "../adaptivePerformance";
import {
  defaultEq, eqBandColors, eqBandLabels, eqBandTypes, eqResponseDb,
  maxEqFrequency, maxEqGainDb, maxEqQ, minEqFrequency, minEqQ, type EqSettings,
} from "../audio/eq";
import { createLiveScope } from "../audio/liveScope";
import type { ParameterId } from "../audio/modulation";
import CardKnob from "./CardKnob";
import ModeSegmented from "./ModeSegmented";
import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import { observeVisibility } from "./visibility";

const width = 512;
const height = 180;
const maxDb = maxEqGainDb;
const xFor = (frequency: number) => width * Math.log(frequency / minEqFrequency) / Math.log(maxEqFrequency / minEqFrequency);
const yFor = (db: number) => height / 2 - db / maxDb * (height / 2 - 6);
const frequencyAt = (x: number) => minEqFrequency * (maxEqFrequency / minEqFrequency) ** Math.max(0, Math.min(1, x / width));
const gainAt = (y: number) => Math.max(-maxDb, Math.min(maxDb, (height / 2 - y) / (height / 2 - 6) * maxDb));
const formatFrequency = (frequency: number) => frequency >= 1000
  ? `${(frequency / 1000).toFixed(frequency >= 10_000 ? 1 : 2).replace(/\.?0+$/, "")} kHz`
  : `${Math.round(frequency)} Hz`;

function EqGraph({ cardId, settings, selected, onSelect, onBand }: {
  cardId?: string;
  settings: EqSettings;
  selected: number;
  onSelect: (index: number) => void;
  onBand: (index: number, changes: Partial<EqSettings["bands"][number]>) => void;
}) {
  const spectrum = useRef<HTMLCanvasElement>(null);
  const dragging = useRef<number | undefined>(undefined);
  const { line, fill } = useMemo(() => {
    const points = Array.from({ length: 129 }, (_, i) => {
      const frequency = minEqFrequency * (maxEqFrequency / minEqFrequency) ** (i / 128);
      const db = Math.max(-maxDb, Math.min(maxDb, eqResponseDb(settings, frequency)));
      return `${(i * width / 128).toFixed(1)},${yFor(db).toFixed(1)}`;
    });
    return {
      line: `M ${points.join(" L ")}`,
      fill: `M 0,${yFor(0)} L ${points.join(" L ")} L ${width},${yFor(0)} Z`,
    };
  }, [settings]);

  // Live spectrum behind the curve; analyser tap + paint loop exist only
  // while the card is on screen in a visible tab (like the limiter visual).
  useEffect(() => {
    const element = spectrum.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    let tap: ReturnType<typeof createLiveScope> | undefined;
    let request = 0;
    let lastPaint = -Infinity;
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      if (!tap || now - lastPaint < visualRefreshInterval(1000 / 30) - 1) return;
      lastPaint = now;
      const bins = tap.readSpectrum();
      const binHz = tap.sampleRate / 2 / bins.length;
      const { width: w, height: h } = context.canvas;
      context.clearRect(0, 0, w, h);
      context.beginPath();
      context.moveTo(0, h);
      for (let x = 0; x <= w; x += 2) {
        const frequency = minEqFrequency * (maxEqFrequency / minEqFrequency) ** (x / w);
        const bin = Math.min(bins.length - 1, Math.max(1, Math.round(frequency / binHz)));
        const db = Math.max(bins[bin - 1], bins[bin], bins[Math.min(bins.length - 1, bin + 1)]);
        const level = Math.max(0, Math.min(1, (db + 90) / 90));
        context.lineTo(x, h - level * (h - 8));
      }
      context.lineTo(w, h);
      context.closePath();
      context.fillStyle = "rgba(160, 190, 170, 0.20)";
      context.fill();
    };
    const stopObserving = observeVisibility(element, (visible) => {
      if (visible && !tap) {
        tap = createLiveScope(cardId);
        lastPaint = -Infinity;
        request = requestAnimationFrame(tick);
      } else if (!visible && tap) {
        cancelAnimationFrame(request);
        tap.dispose();
        tap = undefined;
      }
    });
    return () => { stopObserving(); cancelAnimationFrame(request); tap?.dispose(); };
  }, [cardId]);

  const moveTo = (index: number, event: PointerEvent<SVGGElement>) => {
    const rect = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
    if (!rect) return;
    const x = (event.clientX - rect.left) / rect.width * width;
    const y = (event.clientY - rect.top) / rect.height * height;
    onBand(index, {
      frequency: Math.round(frequencyAt(x)),
      gainDb: Math.round(gainAt(y) * 10) / 10,
    });
  };
  const keyAdjust = (index: number, event: KeyboardEvent<SVGGElement>) => {
    const band = settings.bands[index];
    const step = event.shiftKey ? 0.1 : 0.5;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      onBand(index, { gainDb: Math.max(-maxDb, Math.min(maxDb, band.gainDb + (event.key === "ArrowUp" ? step : -step))) });
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const factor = event.key === "ArrowRight" ? 1.1 : 1 / 1.1;
      onBand(index, { frequency: Math.round(Math.max(minEqFrequency, Math.min(maxEqFrequency, band.frequency * factor))) });
    }
  };

  return <div className="eq-graph nodrag nopan nowheel">
    <canvas ref={spectrum} className="eq-spectrum" width={512} height={180} aria-hidden="true" />
    <svg viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`EQ frequency response, ${settings.bands.map((band, i) => `${eqBandLabels[i]} ${formatFrequency(band.frequency)} ${band.gainDb > 0 ? "+" : ""}${band.gainDb} dB`).join(", ")}`}>
      <title>Drag band points · 20 Hz to 20 kHz · ±{maxDb} dB · excludes modulation</title>
      {[12, 0, -12].map(db => <g key={db}>
        <line x1="0" y1={yFor(db)} x2={width} y2={yFor(db)} className={db === 0 ? "eq-grid-zero" : "eq-grid"} />
        <text x="4" y={yFor(db) - 3} className="eq-axis">{db > 0 ? `+${db}` : db}</text>
      </g>)}
      {[100, 1000, 10_000].map(frequency => <g key={frequency}>
        <line x1={xFor(frequency)} y1="0" x2={xFor(frequency)} y2={height} className="eq-grid" />
        <text x={xFor(frequency) + 3} y={height - 5} className="eq-axis">{formatFrequency(frequency)}</text>
      </g>)}
      <path d={fill} className="eq-fill" />
      <path d={line} className="eq-line" />
      {settings.bands.map((band, index) => <g key={index} className="eq-point" tabIndex={0} role="slider"
        aria-label={`Band ${index + 1} ${eqBandLabels[index]} point`}
        aria-valuetext={`${formatFrequency(band.frequency)}, ${band.gainDb > 0 ? "+" : ""}${band.gainDb} dB`}
        onFocus={() => onSelect(index)}
        onKeyDown={event => keyAdjust(index, event)}
        onPointerDown={event => {
          if (event.button !== 0) return;
          event.preventDefault();
          onSelect(index);
          dragging.current = index;
          event.currentTarget.setPointerCapture(event.pointerId);
          moveTo(index, event);
        }}
        onPointerMove={event => { if (dragging.current === index) moveTo(index, event); }}
        onPointerUp={() => { dragging.current = undefined; }}
        onLostPointerCapture={() => { dragging.current = undefined; }}>
        <circle cx={xFor(band.frequency)} cy={yFor(band.gainDb)} r="16" fill="transparent" />
        <circle cx={xFor(band.frequency)} cy={yFor(band.gainDb)} r={selected === index ? 9 : 7}
          fill={eqBandColors[index]} stroke="#171310" strokeWidth={selected === index ? 2.5 : 1.5} />
        <text x={xFor(band.frequency)} y={yFor(band.gainDb) + 3.5} textAnchor="middle" className="eq-point-number">{index + 1}</text>
      </g>)}
    </svg>
  </div>;
}

export function EqEditor({ settings, onChange, spectrumCardId, modulation = false, showGain = false }: {
  settings: EqSettings;
  onChange: (settings: EqSettings) => void;
  onMode?: (mode: "filter" | "eq") => void;
  spectrumCardId?: string;
  modulation?: boolean;
  showGain?: boolean;
}) {
  const [selected, setSelected] = useState(1);
  const band = settings.bands[selected];
  const defaults = defaultEq.bands[selected];
  const peaking = eqBandTypes[selected] === "peaking";
  const onBand = (index: number, changes: Partial<EqSettings["bands"][number]>) => {
    const bands = settings.bands.map((current, i) => i === index ? { ...current, ...changes } : current) as EqSettings["bands"];
    onChange({ ...settings, bands });
  };
  return <>
    <EqGraph cardId={spectrumCardId} settings={settings} selected={selected} onSelect={setSelected} onBand={onBand} />
    <div className="eq-bands nodrag nopan nowheel" role="group" aria-label="EQ band">
      {eqBandLabels.map((label, index) => <button key={label} type="button" aria-pressed={selected === index}
        onClick={() => setSelected(index)}>
        <span className="eq-band-dot" style={{ background: eqBandColors[index] }} />{index + 1} {label}
      </button>)}
    </div>
    <EffectKnobs className="eq-knobs">
      <CardKnob label="Frequency" modulationParameter={modulation ? `eqBand${selected + 1}Frequency` as ParameterId : undefined}
        min={0} max={3} step={0.001} resetValue={Math.log10(defaults.frequency / minEqFrequency)}
        value={Math.log10(band.frequency / minEqFrequency)} display={formatFrequency(band.frequency)}
        onChange={value => onBand(selected, { frequency: Math.min(maxEqFrequency, Math.round(minEqFrequency * 10 ** value)) })} />
      <CardKnob label="Band gain" modulationParameter={modulation ? `eqBand${selected + 1}Gain` as ParameterId : undefined}
        min={-maxEqGainDb} max={maxEqGainDb} step={0.5} resetValue={0} value={band.gainDb}
        display={value => `${value > 0 ? "+" : ""}${value} dB`}
        onChange={gainDb => onBand(selected, { gainDb })} />
      <CardKnob label="Q" ariaLabel={`Band ${selected + 1} Q`} modulationParameter={modulation ? `eqBand${selected + 1}Q` as ParameterId : undefined} min={minEqQ} max={maxEqQ} step={0.1} resetValue={defaults.q}
        value={peaking ? band.q : 0.7} display={peaking ? band.q.toFixed(1) : "fixed"}
        disabled={!peaking} title={peaking ? undefined : "Shelf slope is fixed by the WebAudio biquad"}
        onChange={q => onBand(selected, { q })} />
      {showGain && <CardKnob label="Gain" ariaLabel="EQ output gain" modulationParameter={modulation ? "outputGain" : undefined} min={-24} max={24} step={0.5} resetValue={0}
        value={settings.outputGainDb ?? 0} display={value => `${value > 0 ? "+" : ""}${value} dB`}
        onChange={outputGainDb => onChange({ ...settings, outputGainDb })} />}
      <EffectGainKnob />
    </EffectKnobs>
  </>;
}

export default function EqCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: EqSettings;
  onChange: (settings: EqSettings) => void;
  onMode?: (mode: "filter" | "eq") => void;
}) {
  return <EffectCard {...ports} kind="eq" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ ...settings, outputGainDb })}
    onBypass={() => onChange({ ...settings, bypass: !settings.bypass })}>
    {onMode && <div className="resonator-top nodrag nopan nowheel"><ModeSegmented label="Filter mode" value="eq" onChange={onMode} options={[{ value: "filter", label: "Filter" }, { value: "eq", label: "EQ" }]} /></div>}
    <EqEditor settings={settings} onChange={onChange} spectrumCardId={ports.id} modulation />
  </EffectCard>;
}
