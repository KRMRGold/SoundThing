import RangeSlider from "./RangeSlider";
import { envelopeKeys, instrumentRanges, type AmpEnvelope } from "../audio/instrumentSettings";

export function EnvelopeSlider({ label, value, max, percent = false, onChange }: {
  label: string;
  value: number;
  max: number;
  percent?: boolean;
  onChange: (value: number) => void;
}) {
  const scale = percent ? 100 : 1000;
  const display = Math.round(value * scale);
  return <label className="envelope-control">
    <span>{label}</span>
    <RangeSlider min={0} max={max * scale} step={1} value={display} aria-label={label}
      aria-valuetext={`${display} ${percent ? "percent" : "milliseconds"}`}
      onChange={(event) => onChange(event.currentTarget.valueAsNumber / scale)} />
    <output>{display}{percent ? "%" : "ms"}</output>
  </label>;
}

export default function EnvelopeControls({ settings, prefix = "", onChange }: {
  settings: AmpEnvelope;
  prefix?: string;
  onChange: (changes: Partial<AmpEnvelope>) => void;
}) {
  return envelopeKeys.map((key) => <EnvelopeSlider key={key} label={prefix ? `${prefix} ${key}` : key[0].toUpperCase() + key.slice(1)}
    value={settings[key]} max={instrumentRanges[key][1]} percent={key === "sustain"}
    onChange={(value) => onChange({ [key]: value })} />);
}
