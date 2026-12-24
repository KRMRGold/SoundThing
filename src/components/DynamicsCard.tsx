import { compressorControls, defaultCompressor, defaultDistortion, defaultLimiter, defaultOttDepth, defaultOttTime, distortionControls, dynamicsControls, limiterControls, ottControls, saturateFlavors, type DynamicsSettings } from "../audio/dynamics";
import CardKnob from "./CardKnob";
import type { ParameterId } from "../audio/modulation";

const parameterIds: Partial<Record<keyof typeof dynamicsControls, ParameterId>> = {
  drive: "drive", tone: "tone", mix: "mix", threshold: "threshold", ratio: "ratio",
  attack: "dynamicsAttack", release: "dynamicsRelease", makeup: "makeup", ceiling: "ceiling",
  ottDepth: "ottDepth", ottTime: "ottTime",
};
import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import LimiterVisual from "./LimiterVisual";
import ModeSegmented from "./ModeSegmented";

export default function DynamicsCard({ settings, onChange, onDriveMode, onDynamicsMode, ...ports }: EffectCardPorts & {
  settings: DynamicsSettings;
  onChange: (settings: DynamicsSettings) => void;
  /** Switch Drive to Fold mode (distortion only). */
  onDriveMode?: (mode: "clip" | "saturate" | "fold" | "crush" | "noise") => void;
  onDynamicsMode?: (mode: "standard" | "ott" | "limit") => void;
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
      <ModeSegmented label="Drive mode" value={settings.mode ?? "clip"} onChange={onDriveMode}
        options={[{ value: "saturate", label: "Saturate" }, { value: "clip", label: "Clip" }, { value: "fold", label: "Fold" }, { value: "crush", label: "Crush" }, { value: "noise", label: "Noise" }]} />
      {settings.mode === "saturate" && <ModeSegmented label="Saturate flavor" value={settings.flavor ?? "tape"}
        onChange={flavor => onChange({ ...settings, flavor })}
        options={saturateFlavors.map(flavor => ({ value: flavor, label: flavor[0].toUpperCase() + flavor.slice(1) }))} />}
    </div>}
    {settings.type === "compressor" && <div className="resonator-top nodrag nopan nowheel">
      <ModeSegmented label="Compressor mode" value={settings.mode ?? "standard"}
        onChange={mode => mode === "limit" ? onDynamicsMode?.("limit") : onChange({ ...settings, mode })}
        options={[{ value: "standard", label: "Standard" }, { value: "ott", label: "OTT" }, { value: "limit", label: "Limit" }]} />
    </div>}
    {settings.type === "limiter" && onDynamicsMode && <div className="resonator-top nodrag nopan nowheel">
      <ModeSegmented label="Compressor mode" value="limit" onChange={onDynamicsMode}
        options={[{ value: "standard", label: "Standard" }, { value: "ott", label: "OTT" }, { value: "limit", label: "Limit" }]} />
    </div>}
    {settings.type === "limiter" && <LimiterVisual cardId={ports.id} ceiling={settings.ceiling} bypass={settings.bypass} />}
    <EffectKnobs>
      {settings.type === "distortion"
        ? distortionControls.map(key => knob(key, settings[key], defaultDistortion[key]))
        : settings.type === "limiter"
          ? limiterControls.map(key => knob(key, settings[key], defaultLimiter[key]))
          : settings.mode === "ott"
            ? ottControls.map(key => knob(key, settings[key] ?? (key === "ottDepth" ? defaultOttDepth : key === "ottTime" ? defaultOttTime : defaultCompressor.makeup),
                key === "ottDepth" ? defaultOttDepth : key === "ottTime" ? defaultOttTime : defaultCompressor.makeup))
            : compressorControls.map(key => knob(key, settings[key], defaultCompressor[key]))}
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
