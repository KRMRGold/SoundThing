import { compressorControls, defaultCompressor, defaultDistortion, distortionControls, dynamicsControls, type DynamicsSettings } from "../audio/dynamics";
import CardKnob from "./CardKnob";
import EffectCard, { type EffectCardPorts } from "./EffectCard";

export default function DynamicsCard({ settings, onChange, ...ports }: EffectCardPorts & {
  settings: DynamicsSettings;
  onChange: (settings: DynamicsSettings) => void;
}) {
  function knob(key: keyof typeof dynamicsControls, value: number, resetValue: number) {
    const { label, min, max, step, unit } = dynamicsControls[key];
    return <CardKnob key={key} label={label} min={min} max={max} step={step} value={value} resetValue={resetValue}
      display={number => `${number}${unit === "%" || unit === ":1" ? "" : " "}${unit}`}
      onChange={next => onChange({ ...settings, [key]: next })} />;
  }
  return <EffectCard {...ports} kind={settings.type} modulationInput={false} bypass={settings.bypass} gainDb={settings.outputGainDb} onGainChange={outputGainDb => onChange({ ...settings, outputGainDb })}
    onBypass={() => onChange({ ...settings, bypass: !settings.bypass })}>
    <div className="effect-knobs">
      {settings.type === "distortion"
        ? distortionControls.map(key => knob(key, settings[key], defaultDistortion[key]))
        : compressorControls.map(key => knob(key, settings[key], defaultCompressor[key]))}
    </div>
  </EffectCard>;
}
