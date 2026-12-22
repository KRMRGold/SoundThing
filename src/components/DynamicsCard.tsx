import { compressorControls, defaultCompressor, defaultDistortion, defaultLimiter, distortionControls, dynamicsControls, limiterControls, type DynamicsSettings } from "../audio/dynamics";
import CardKnob from "./CardKnob";
import type { ParameterId } from "../audio/modulation";

const parameterIds: Partial<Record<keyof typeof dynamicsControls, ParameterId>> = {
  drive: "drive", tone: "tone", mix: "mix", threshold: "threshold", ratio: "ratio",
  attack: "dynamicsAttack", release: "dynamicsRelease", makeup: "makeup", ceiling: "ceiling",
};
import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import LimiterVisual from "./LimiterVisual";

export default function DynamicsCard({ settings, onChange, onDriveMode, ...ports }: EffectCardPorts & {
  settings: DynamicsSettings;
  onChange: (settings: DynamicsSettings) => void;
  /** Switch Drive to Fold mode (distortion only). */
  onDriveMode?: () => void;
}) {
  function knob(key: keyof typeof dynamicsControls, value: number, resetValue: number) {
    const { label, min, max, step, unit } = dynamicsControls[key];
    return <CardKnob key={key} label={label} modulationParameter={parameterIds[key]} min={min} max={max} step={step} value={value} resetValue={resetValue}
      display={number => `${number}${unit === "%" || unit === ":1" ? "" : " "}${unit}`}
      onChange={next => onChange({ ...settings, [key]: next })} />;
  }
  return <EffectCard {...ports} kind={settings.type} bypass={settings.bypass} gainDb={settings.outputGainDb} onGainChange={outputGainDb => onChange({ ...settings, outputGainDb })}
    onBypass={() => onChange({ ...settings, bypass: !settings.bypass })}>
    {settings.type === "distortion" && onDriveMode && <div className="resonator-top nodrag nopan nowheel">
      <label className="effect-option">Mode
        <select aria-label="Drive mode" value="clip" onChange={() => onDriveMode()}>
          <option value="clip">Clip</option><option value="fold">Fold</option>
        </select>
      </label>
    </div>}
    {settings.type === "limiter" && <LimiterVisual cardId={ports.id} ceiling={settings.ceiling} bypass={settings.bypass} />}
    <EffectKnobs>
      {settings.type === "distortion"
        ? distortionControls.map(key => knob(key, settings[key], defaultDistortion[key]))
        : settings.type === "limiter"
          ? limiterControls.map(key => knob(key, settings[key], defaultLimiter[key]))
          : compressorControls.map(key => knob(key, settings[key], defaultCompressor[key]))}
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
