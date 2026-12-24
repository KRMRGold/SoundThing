import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import CardKnob from "./CardKnob";
import ModeSegmented from "./ModeSegmented";
import {
  defaultBitcrush, defaultMultitap, defaultNoisify,
  type BitcrushSettings, type MultitapSettings, type NoisifySettings,
} from "../audio/bespokeEffects";

export function DelayModeSelect({ mode, onMode }: {
  mode: "echo" | "spectral" | "granular";
  onMode?: (mode: "echo" | "spectral" | "granular") => void;
}) {
  if (!onMode) return null;
  return <ModeSegmented label="Delay mode" value={mode} onChange={onMode}
    options={[{ value: "echo", label: "Echo" }, { value: "spectral", label: "Spectral" }, { value: "granular", label: "Granular" }]} />;
}

export function MultitapCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: MultitapSettings;
  onChange: (changes: Partial<MultitapSettings>) => void;
  onMode?: (mode: "echo" | "spectral" | "granular") => void;
}) {
  return <EffectCard {...ports} kind="multitap" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="resonator-top nodrag nopan nowheel">
      <DelayModeSelect mode="echo" onMode={onMode} />
      <output aria-label="Delay state">
        {`${Math.round(settings.taps)} heads · every ${settings.spacing} beats`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Taps" modulationParameter="tapCount" resetValue={defaultMultitap.taps}
        min={1} max={8} step={1} value={settings.taps} display={`${Math.round(settings.taps)}`}
        title="Number of delay heads — 1 is a classic delay"
        onChange={(taps) => onChange({ taps: Math.round(taps) })} />
      <CardKnob label="Spacing" modulationParameter="tapSpacing" resetValue={defaultMultitap.spacing}
        min={0.125} max={2} step={0.125} value={settings.spacing} display={`${settings.spacing} beats`}
        title="Time between heads, in beats at master tempo"
        onChange={(spacing) => onChange({ spacing })} />
      <CardKnob label="Decay" modulationParameter="tapDecay" resetValue={defaultMultitap.decay}
        min={5} max={100} step={1} value={settings.decay} display={`${Math.round(settings.decay)}%`}
        title="Each head's level as a percent of the previous head"
        onChange={(decay) => onChange({ decay: Math.round(decay) })} />
      <CardKnob label="Feedback" modulationParameter="feedback" resetValue={defaultMultitap.feedback}
        min={0} max={85} step={1} value={settings.feedback} display={`${Math.round(settings.feedback)}%`}
        title="Last head feeds back into the line"
        onChange={(feedback) => onChange({ feedback: Math.round(feedback) })} />
      <CardKnob label="Spread" modulationParameter="tapSpread" resetValue={defaultMultitap.spread}
        min={0} max={100} step={1} value={settings.spread} display={`${Math.round(settings.spread)}%`}
        title="Alternate heads pan left and right"
        onChange={(spread) => onChange({ spread: Math.round(spread) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultMultitap.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the taps with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

type DriveMode = "saturate" | "clip" | "fold" | "crush" | "noise";
function DegradeModeSelect({ mode, onMode }: { mode: "crush" | "noise"; onMode?: (mode: DriveMode) => void }) {
  if (!onMode) return null;
  return <ModeSegmented label="Drive mode" value={mode} onChange={onMode}
    options={[{ value: "saturate", label: "Saturate" }, { value: "clip", label: "Clip" }, { value: "fold", label: "Fold" }, { value: "crush", label: "Crush" }, { value: "noise", label: "Noise" }]} />;
}

export function BitcrushCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: BitcrushSettings;
  onChange: (changes: Partial<BitcrushSettings>) => void;
  onMode?: (mode: DriveMode) => void;
}) {
  return <EffectCard {...ports} kind="bitcrush" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="resonator-top nodrag nopan nowheel">
      <DegradeModeSelect mode="crush" onMode={onMode} />
      <output aria-label="Degrade state">
        {`${Math.round(settings.rate / 100) / 10} kHz · ${Math.round(settings.bits)}-bit`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Rate" modulationParameter="crushRate" resetValue={defaultBitcrush.rate}
        min={500} max={48000} step={100} value={settings.rate}
        display={`${Math.round(settings.rate / 100) / 10}kHz`}
        title="Effective sample rate — lower is crunchier"
        onChange={(rate) => onChange({ rate: Math.round(rate) })} />
      <CardKnob label="Bits" modulationParameter="crushBits" resetValue={defaultBitcrush.bits}
        min={1} max={16} step={1} value={settings.bits} display={`${Math.round(settings.bits)}-bit`}
        title="Bit depth — lower is grittier"
        onChange={(bits) => onChange({ bits: Math.round(bits) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultBitcrush.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the crushed signal with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

export function NoisifyCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: NoisifySettings;
  onChange: (changes: Partial<NoisifySettings>) => void;
  onMode?: (mode: DriveMode) => void;
}) {
  return <EffectCard {...ports} kind="noisify" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="resonator-top nodrag nopan nowheel">
      <DegradeModeSelect mode="noise" onMode={onMode} />
      <output aria-label="Degrade state">
        {settings.amount >= 99 ? "fully noise-multiplied" : `${Math.round(settings.amount)}% noise multiply`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Amount" modulationParameter="noiseAmount" resetValue={defaultNoisify.amount}
        min={0} max={100} step={1} value={settings.amount} display={`${Math.round(settings.amount)}%`}
        title="How fully noise multiplies the signal"
        onChange={(amount) => onChange({ amount: Math.round(amount) })} />
      <CardKnob label="Color" modulationParameter="noiseColor" resetValue={defaultNoisify.color}
        min={200} max={16000} step={100} value={settings.color}
        display={`${Math.round(settings.color / 100) / 10}kHz`}
        title="Noise color — dark rumble to bright hiss"
        onChange={(color) => onChange({ color: Math.round(color) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultNoisify.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the noisified signal with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
