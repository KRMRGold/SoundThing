import { useCallback, useSyncExternalStore } from "react";
import { useNodeId } from "@xyflow/react";
import RangeSlider from "./RangeSlider";
import { envelopeKeys, instrumentRanges, type AmpEnvelope } from "../audio/instrumentSettings";
import { modulationTargetKey, type ParameterId } from "../audio/modulation";
import { readModulationFeedback, subscribeModulationFeedback } from "../audio/modulationEngine";

export function EnvelopeSlider({ label, value, max, percent = false, modulationParameter, onChange }: {
  label: string;
  value: number;
  max: number;
  percent?: boolean;
  modulationParameter?: ParameterId;
  onChange: (value: number) => void;
}) {
  const scale = percent ? 100 : 1000;
  const display = Math.round(value * scale);
  const nodeId = useNodeId();
  const feedbackKey = nodeId && modulationParameter
    ? modulationTargetKey({ targetId: nodeId, parameter: modulationParameter }) : undefined;
  const subscribe = useCallback((listener: () => void) =>
    feedbackKey ? subscribeModulationFeedback(feedbackKey, listener) : () => {}, [feedbackKey]);
  const read = useCallback(() => feedbackKey ? readModulationFeedback(feedbackKey) : undefined, [feedbackKey]);
  const live = useSyncExternalStore(subscribe, read);
  return <label className="envelope-control">
    <span>{label}</span>
    <RangeSlider min={0} max={max * scale} step={1} value={display} aria-label={label}
      aria-valuetext={`${display} ${percent ? "percent" : "milliseconds"}`}
      data-modulation-parameter={modulationParameter}
      onChange={(event) => onChange(event.currentTarget.valueAsNumber / scale)} />
    <output data-modulation-value={live !== undefined ? Math.round(live) : undefined}
      title={live !== undefined ? `Live: ${Math.round(live)}${percent ? "%" : "ms"} · Saved: ${display}${percent ? "%" : "ms"}` : undefined}>
      {live !== undefined ? Math.round(live) : display}{percent ? "%" : "ms"}</output>
  </label>;
}

/** C1 envelope read: short shape graph above the slim fill bars.
 * Segment widths scale with sqrt(time) so short attacks still read. */
function EnvelopeGraph({ settings, prefix }: { settings: AmpEnvelope; prefix: string }) {
  const width = 320;
  const height = 52;
  const top = 6;
  const bottom = height - 6;
  const left = 8;
  const right = width - 8;
  const segment = (seconds: number, span: number) => 6 + span * Math.sqrt(Math.min(1, seconds / 2));
  const widths = [segment(settings.attack, 72), segment(settings.decay, 82), 76, segment(settings.release, 82)];
  const scale = (right - left) / widths.reduce((sum, value) => sum + value, 0);
  const [, attackX, decayX, sustainX] = widths.slice(0, 3).reduce<number[]>(
    (points, value) => [...points, points[points.length - 1] + value * scale], [left]);
  const sustainY = bottom - Math.min(1, Math.max(0, settings.sustain)) * (bottom - top);
  const points = `${left},${bottom} ${attackX},${top} ${decayX},${sustainY} ${sustainX},${sustainY} ${right},${bottom}`;
  const label = `${prefix ? `${prefix} envelope` : "Envelope"} graph: attack ${Math.round(settings.attack * 1000)} milliseconds, `
    + `decay ${Math.round(settings.decay * 1000)} milliseconds, sustain ${Math.round(settings.sustain * 100)} percent, `
    + `release ${Math.round(settings.release * 1000)} milliseconds`;
  return <svg className="envelope-graph" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}
    preserveAspectRatio="none">
    <polygon className="envelope-graph-fill" points={`${points} ${left},${bottom}`} />
    <polyline className="envelope-graph-line" points={points} />
  </svg>;
}

const envelopeParameters = { attack: "attack", decay: "decay", sustain: "sustain", release: "envRelease" } as const;

export default function EnvelopeControls({ settings, prefix = "", onChange }: {
  settings: AmpEnvelope;
  prefix?: string;
  onChange: (changes: Partial<AmpEnvelope>) => void;
}) {
  return <div className="envelope-controls">
    <EnvelopeGraph settings={settings} prefix={prefix} />
    {envelopeKeys.map((key) => <EnvelopeSlider key={key} label={prefix ? `${prefix} ${key}` : key[0].toUpperCase() + key.slice(1)}
      value={settings[key]} max={instrumentRanges[key][1]} percent={key === "sustain"}
      modulationParameter={prefix ? undefined : envelopeParameters[key]}
      onChange={(value) => onChange({ [key]: value })} />)}
  </div>;
}
