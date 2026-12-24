import { modulationModes, utilityDefault, utilityLabel, type UtilityFxSettings } from "../audio/utilityFx";
import CardKnob from "./CardKnob";
import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import ModeSegmented from "./ModeSegmented";

export default function UtilityFxCard({ settings, onChange, onMode, keyId, keys, onKey, ...ports }: EffectCardPorts & {
  settings: UtilityFxSettings; onChange: (changes: Partial<UtilityFxSettings>) => void;
  onMode?: (mode: "pitch" | "frequency" | "gate" | "duck" | "rhythm") => void;
  keyId?: string; keys?: { id: string; name: string }[]; onKey?: (id: string | undefined) => void;
}) {
  const d = utilityDefault(settings.family);
  const knob = (label: string, param: Parameters<typeof CardKnob>[0]["modulationParameter"], key: keyof UtilityFxSettings,
    min: number, max: number, step: number, unit: string) =>
    <CardKnob key={key} label={label} modulationParameter={param} resetValue={d[key] as number}
      min={min} max={max} step={step} value={settings[key] as number}
      display={n => `${Math.round(n * 100) / 100}${unit}`}
      onChange={v => onChange({ [key]: v } as Partial<UtilityFxSettings>)} />;
  return <EffectCard {...ports} controlInput={settings.family === "gate"} kind="utilityFx" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    {settings.family === "modulation" && <div className="resonator-top nodrag nopan nowheel">
      <ModeSegmented label="Modulation mode" value={settings.mode}
        onChange={mode => onChange({ mode })}
        options={modulationModes.map(mode => ({ value: mode, label: mode[0].toUpperCase() + mode.slice(1) }))} />
    </div>}
    {settings.family === "pitch" && onMode && <div className="resonator-top nodrag nopan nowheel"><ModeSegmented label="Shift mode" value="pitch" onChange={onMode} options={[{ value: "pitch", label: "Pitch" }, { value: "frequency", label: "Frequency" }]} /></div>}
    {settings.family === "gate" && onMode && <div className="resonator-top nodrag nopan nowheel"><ModeSegmented label="Gate mode" value="gate" onChange={onMode} options={[{ value: "gate", label: "Gate" }, { value: "duck", label: "Duck" }, { value: "rhythm", label: "Rhythm" }]} /></div>}
    {settings.family === "gate" && <label className="effect-select nodrag nopan nowheel">Sidechain
      <select aria-label="Gate sidechain" value={keyId ?? ""}
        onChange={e => onKey?.(e.currentTarget.value || undefined)}>
        <option value="">This input</option>
        {(keys ?? []).map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
      </select>
    </label>}
    <EffectKnobs>
      {settings.family === "modulation" && <>
        {knob("Rate", "utilityRate", "rate", .05, 12, .05, " Hz")}
        {knob("Depth", "utilityDepth", "depth", 0, 100, 1, "%")}
        {knob("Feedback", "utilityFeedback", "feedback", 0, 85, 1, "%")}
      </>}
      {settings.family === "pitch" && <>
        {knob("Semitones", "pitchSemitones", "semitones", -12, 12, 1, " st")}
        {knob("Fine", "pitchFine", "fine", -100, 100, 1, " ct")}
      </>}
      {settings.family === "transient" && <>
        {knob("Attack", "transientAttack", "attack", -100, 100, 1, "%")}
        {knob("Sustain", "transientSustain", "sustain", -100, 100, 1, "%")}
      </>}
      {settings.family === "gate" && <>
        {knob("Threshold", "gateThreshold", "threshold", -72, 0, 1, " dB")}
        {knob("Range", "gateRange", "range", 0, 80, 1, " dB")}
        {knob("Hold", "gateHold", "hold", 0, 500, 5, " ms")}
        {knob("Release", "gateRelease", "release", 5, 2000, 5, " ms")}
      </>}
      {knob("Mix", "mix", "mix", 0, 100, 1, "%")}
      <EffectGainKnob />
    </EffectKnobs>
    <div className="effect-hint">{utilityLabel(settings.family)}{settings.family === "pitch" ? " · Mix blends harmony" : settings.family === "gate" ? " · sidechain optional" : ""}</div>
  </EffectCard>;
}
