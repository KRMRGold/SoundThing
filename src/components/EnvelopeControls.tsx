import type { ReactNode } from "react";
import CardKnob from "./CardKnob";
import { defaultInstrument, defaultPadEnvelope, envelopeKeys, instrumentRanges, type AmpEnvelope } from "../audio/instrumentSettings";
import type { ParameterId } from "../audio/modulation";

/** C1 envelope read: short shape graph above the ADSR knobs.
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

const envelopeParameters: Record<typeof envelopeKeys[number], ParameterId> = {
  attack: "attack", decay: "decay", sustain: "sustain", release: "envRelease",
};

export default function EnvelopeControls({ settings, prefix = "", extra, onChange }: {
  settings: AmpEnvelope;
  prefix?: string;
  // Extra knob(s) sharing the ADSR knob row (e.g. Velocity on sound cards).
  extra?: ReactNode;
  onChange: (changes: Partial<AmpEnvelope>) => void;
}) {
  const defaults = prefix ? defaultPadEnvelope : defaultInstrument;
  return <div className="envelope-controls">
    <EnvelopeGraph settings={settings} prefix={prefix} />
    <div className="envelope-knobs">
      {envelopeKeys.map((key) => {
        const percent = key === "sustain";
        const label = prefix ? `${prefix} ${key}` : key[0].toUpperCase() + key.slice(1);
        return <CardKnob key={key} label={label}
          min={0} max={instrumentRanges[key][1]} step={percent ? 0.01 : 0.001}
          fineStep={percent ? 0.001 : 0.0001} pageStep={percent ? 0.1 : 0.1}
          dragRange={percent ? 1 : 0.4} exactValue
          value={settings[key]} resetValue={defaults[key]}
          // Sound-card ADSR knobs are modulation targets (right-click to
          // assign an LFO/automation; live value rides the knob readout and
          // applies to the next notes). Pad envelopes stay per-pad.
          modulationParameter={prefix ? undefined : envelopeParameters[key]}
          modulationScale={percent ? 0.01 : 0.001}
          display={(value) => percent ? `${Math.round(value * 100)}%` : `${Math.round(value * 1000)}ms`}
          valueText={`${label} ${percent ? `${Math.round(settings[key] * 100)} percent` : `${Math.round(settings[key] * 1000)} milliseconds`}`}
          onChange={(value) => onChange({ [key]: value })} />;
      })}
      {extra}
    </div>
  </div>;
}
