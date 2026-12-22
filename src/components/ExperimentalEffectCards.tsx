import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import CardKnob from "./CardKnob";
import { DelayModeSelect } from "./BespokeEffectCards";
import {
  defaultFreqShift, defaultGranularDelay, defaultRepeater, defaultSpectral, defaultWavefolder,
  repeaterDivisions, spectralBandCounts,
  type FreqShiftSettings, type GranularDelaySettings, type RepeaterSettings,
  type SpectralSettings, type WavefolderSettings,
} from "../audio/experimentalEffects";

export function SpectralCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: SpectralSettings;
  onChange: (changes: Partial<SpectralSettings>) => void;
  onMode?: (mode: "echo" | "spectral" | "granular") => void;
}) {
  return <EffectCard {...ports} kind="spectral" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      <DelayModeSelect mode="spectral" onMode={onMode} />
      <label className="effect-option">Bands
        <select aria-label="Spectral delay bands" value={settings.bands} onChange={(event) => {
          const bands = spectralBandCounts.find((count) => count === Number(event.currentTarget.value));
          if (bands) onChange({ bands });
        }}>
          {spectralBandCounts.map((count) => <option value={count} key={count}>{count}</option>)}
        </select>
      </label>
      <output aria-label="Delay state">
        {settings.bypass ? "bypassed"
          : `${settings.bands} bands · ${settings.spread >= 0 ? "highs later" : "lows later"}`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Time" modulationParameter="spectralTime" resetValue={defaultSpectral.time}
        min={10} max={1500} step={5} value={settings.time} display={`${Math.round(settings.time)}ms`}
        title="Base band delay — each frequency band waits a different time"
        onChange={(time) => onChange({ time: Math.round(time) })} />
      <CardKnob label="Spread" modulationParameter="spectralSpread" resetValue={defaultSpectral.spread}
        min={-100} max={100} step={1} value={settings.spread}
        display={`${settings.spread > 0 ? "+" : ""}${Math.round(settings.spread)}%`}
        title="Tilt: positive delays highs later, negative delays lows later"
        onChange={(spread) => onChange({ spread: Math.round(spread) })} />
      <CardKnob label="Feedback" modulationParameter="feedback" resetValue={defaultSpectral.feedback}
        min={0} max={85} step={1} value={settings.feedback} display={`${Math.round(settings.feedback)}%`}
        title="Bands feed back into their own delay lines"
        onChange={(feedback) => onChange({ feedback: Math.round(feedback) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultSpectral.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the smeared bands with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

export function WavefolderCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: WavefolderSettings;
  onChange: (changes: Partial<WavefolderSettings>) => void;
  /** Switch Drive to Clip mode. */
  onMode?: () => void;
}) {
  return <EffectCard {...ports} kind="wavefolder" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="resonator-top nodrag nopan nowheel">
      {onMode && <label className="effect-option">Mode
        <select aria-label="Drive mode" value="fold" onChange={() => onMode()}>
          <option value="clip">Clip</option><option value="fold">Fold</option>
        </select>
      </label>}
      <output aria-label="Drive state">
        {settings.bypass ? "bypassed" : `${Math.round(settings.drive)}% fold`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Drive" modulationParameter="foldDrive" resetValue={defaultWavefolder.drive}
        min={0} max={100} step={1} value={settings.drive} display={`${Math.round(settings.drive)}%`}
        title="How hard the wave folds back on itself instead of clipping"
        onChange={(drive) => onChange({ drive: Math.round(drive) })} />
      <CardKnob label="Symmetry" modulationParameter="foldSymmetry" resetValue={0}
        min={-100} max={100} step={1} value={settings.symmetry}
        display={`${settings.symmetry > 0 ? "+" : ""}${Math.round(settings.symmetry)}%`}
        title="Bias before folding — even harmonics and asymmetry"
        onChange={(symmetry) => onChange({ symmetry: Math.round(symmetry) })} />
      <CardKnob label="Tone" resetValue={defaultWavefolder.tone}
        min={300} max={20000} step={100} value={settings.tone}
        display={`${Math.round(settings.tone / 100) / 10}kHz`}
        title="Post-fold lowpass tames the harshest harmonics"
        onChange={(tone) => onChange({ tone: Math.round(tone) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultWavefolder.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the folded signal with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

export function RepeaterCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: RepeaterSettings;
  onChange: (changes: Partial<RepeaterSettings>) => void;
  /** Switch Slicer to Shuffle mode. */
  onMode?: () => void;
}) {
  const division = repeaterDivisions.find(({ beats }) => beats === settings.beats);
  return <EffectCard {...ports} kind="repeater" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      {onMode && <label className="effect-option">Mode
        <select aria-label="Slicer mode" value="stutter" onChange={() => onMode()}>
          <option value="shuffle">Shuffle</option><option value="stutter">Stutter</option>
        </select>
      </label>}
      <label className="effect-option">Slice
        <select aria-label="Slicer slice" value={settings.beats} onChange={(event) => {
          const found = repeaterDivisions.find(({ beats }) => beats === Number(event.currentTarget.value));
          if (found) onChange({ beats: found.beats });
        }}>
          {repeaterDivisions.map(({ beats, label }) => <option value={beats} key={label}>{label}</option>)}
        </select>
      </label>
      <output aria-label="Slicer state">
        {settings.bypass ? "bypassed" : `${division?.label ?? settings.beats} stutter · ${Math.round(settings.chance)}% chance`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Chance" modulationParameter="repeatChance" resetValue={defaultRepeater.chance}
        min={0} max={100} step={1} value={settings.chance} display={`${Math.round(settings.chance)}%`}
        title="Chance per slice to grab it and stutter"
        onChange={(chance) => onChange({ chance: Math.round(chance) })} />
      <CardKnob label="Repeats" modulationParameter="repeatCount" resetValue={defaultRepeater.repeats}
        min={1} max={16} step={1} value={settings.repeats} display={`${Math.round(settings.repeats)}×`}
        title="How many times a grabbed slice repeats"
        onChange={(repeats) => onChange({ repeats: Math.round(repeats) })} />
      <CardKnob label="Reverse" resetValue={defaultRepeater.reverse}
        min={0} max={100} step={1} value={settings.reverse} display={`${Math.round(settings.reverse)}%`}
        title="Chance a stutter plays backwards"
        onChange={(reverse) => onChange({ reverse: Math.round(reverse) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultRepeater.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the stutter with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

export function FreqShiftCard({ settings, onChange, ...ports }: EffectCardPorts & {
  settings: FreqShiftSettings;
  onChange: (changes: Partial<FreqShiftSettings>) => void;
}) {
  return <EffectCard {...ports} kind="freqShift" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      <button type="button" className="toolbar-button click-toggle" aria-pressed={Boolean(settings.hold)}
        title="Hold the current note: freeze the input and keep shifting it, sustaining after the source stops. Shift still moves the held note."
        onClick={() => onChange({ hold: settings.hold ? undefined : true })}>Hold</button>
      <output aria-label="Frequency shifter state">
        {settings.bypass ? "bypassed"
          : settings.hold ? `holding · ${settings.shiftHz > 0 ? "+" : ""}${Math.round(settings.shiftHz)} Hz`
          : settings.shiftHz === 0 ? "no shift"
          : `${settings.shiftHz > 0 ? "+" : ""}${Math.round(settings.shiftHz)} Hz · every partial moves the same amount`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Shift" modulationParameter="shiftHz" resetValue={defaultFreqShift.shiftHz}
        min={-2000} max={2000} step={1} value={settings.shiftHz}
        display={`${settings.shiftHz > 0 ? "+" : ""}${Math.round(settings.shiftHz)}Hz`}
        title="Shift every partial by this many Hz (not a pitch ratio) — harmonics go inharmonic, bells and metal"
        onChange={(shiftHz) => onChange({ shiftHz: Math.round(shiftHz) })} />
      <CardKnob label="Feedback" modulationParameter="feedback" resetValue={defaultFreqShift.feedback}
        min={0} max={85} step={1} value={settings.feedback} display={`${Math.round(settings.feedback)}%`}
        title="Feed the shifted signal back in — shifts cascade further each pass"
        onChange={(feedback) => onChange({ feedback: Math.round(feedback) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultFreqShift.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the shifted signal with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}

export function GranularDelayCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: GranularDelaySettings;
  onChange: (changes: Partial<GranularDelaySettings>) => void;
  onMode?: (mode: "echo" | "spectral" | "granular") => void;
}) {
  return <EffectCard {...ports} kind="granularDelay" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      <DelayModeSelect mode="granular" onMode={onMode} />
      <output aria-label="Delay state">
        {settings.bypass ? "bypassed"
          : `${Math.round(settings.time)}ms · grains ${settings.pitch > 0 ? "+" : ""}${Math.round(settings.pitch)} st`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Time" modulationParameter="grainDelayTime" resetValue={defaultGranularDelay.time}
        min={20} max={4000} step={5} value={settings.time} display={`${Math.round(settings.time)}ms`}
        title="How far behind the input grains read — the echo time"
        onChange={(time) => onChange({ time: Math.round(time) })} />
      <CardKnob label="Size" modulationParameter="grainDelaySize" resetValue={defaultGranularDelay.size}
        min={10} max={1000} step={5} value={settings.size} display={`${Math.round(settings.size)}ms`}
        title="Grain length — short is stuttery, long is smeared"
        onChange={(size) => onChange({ size: Math.round(size) })} />
      <CardKnob label="Density" resetValue={defaultGranularDelay.density}
        min={1} max={100} step={1} value={settings.density} display={`${Math.round(settings.density)}%`}
        title="How many grains spawn per second"
        onChange={(density) => onChange({ density: Math.round(density) })} />
      <CardKnob label="Pitch" modulationParameter="grainDelayPitch" resetValue={0}
        min={-24} max={24} step={1} value={settings.pitch}
        display={`${settings.pitch > 0 ? "+" : ""}${Math.round(settings.pitch)}st`}
        title="Grain pitch — echoes climb or fall each repeat with feedback"
        onChange={(pitch) => onChange({ pitch: Math.round(pitch) })} />
      <CardKnob label="Spray" modulationParameter="grainDelaySpray" resetValue={defaultGranularDelay.spray}
        min={0} max={100} step={1} value={settings.spray} display={`${Math.round(settings.spray)}%`}
        title="Scatter grain positions and pitch around the delay time"
        onChange={(spray) => onChange({ spray: Math.round(spray) })} />
      <CardKnob label="Feedback" modulationParameter="feedback" resetValue={defaultGranularDelay.feedback}
        min={0} max={90} step={1} value={settings.feedback} display={`${Math.round(settings.feedback)}%`}
        title="Grains feed back into the delay — echoes keep re-granulating"
        onChange={(feedback) => onChange({ feedback: Math.round(feedback) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultGranularDelay.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the granular echoes with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
