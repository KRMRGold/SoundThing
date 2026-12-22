import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import CardKnob from "./CardKnob";
import { defaultGranulator, type GranulatorSettings } from "../audio/granulator";

export default function GranulatorCard({ settings, onChange, ...ports }: EffectCardPorts & {
  settings: GranulatorSettings;
  onChange: (changes: Partial<GranulatorSettings>) => void;
}) {
  return <EffectCard {...ports} kind="granulator" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="resonator-top nodrag nopan nowheel">
      <button type="button" aria-pressed={settings.freeze}
        className={settings.freeze ? "toolbar-button is-active" : "toolbar-button"}
        title="Hold the buffer still — the grain cloud keeps reading one moment"
        onClick={() => onChange({ freeze: !settings.freeze })}>
        {settings.freeze ? "Frozen" : "Freeze"}
      </button>
      <span className="segmented" role="group" aria-label="Granulator mode">
        <button type="button" aria-pressed={!settings.sea}
          className={!settings.sea ? "toolbar-button is-active" : "toolbar-button"}
          title="Steady grain cloud"
          onClick={() => onChange({ sea: undefined, looper: undefined })}>Cloud</button>
        <button type="button" aria-pressed={Boolean(settings.sea)}
          className={settings.sea ? "toolbar-button is-active" : "toolbar-button"}
          title="SeaOfGrains: slow swells breathe density, position and grain size like waves"
          onClick={() => onChange({ sea: true, looper: undefined, swell: settings.swell ?? 60 })}>Sea</button>
        <button type="button" aria-pressed={Boolean(settings.looper)}
          className={settings.looper ? "toolbar-button is-active" : "toolbar-button"}
          title="LooperGranulator: grains feed back into the buffer, so the loop granulates itself and keeps evolving after the input stops"
          onClick={() => onChange({ looper: true, sea: undefined, feedback: settings.feedback ?? 70 })}>Looper</button>
      </span>
      <output aria-label="Granulator state">
        {settings.freeze ? "holding one moment" : settings.looper ? "granulating itself" : settings.sea ? "sea of grains" : `${settings.density} grains/s`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Size" modulationParameter="grainSize" resetValue={defaultGranulator.size}
        min={20} max={500} step={1} value={settings.size} display={`${Math.round(settings.size)}ms`}
        title="Grain length"
        onChange={(size) => onChange({ size: Math.round(size) })} />
      <CardKnob label="Density" modulationParameter="grainDensity" resetValue={defaultGranulator.density}
        min={1} max={60} step={1} value={settings.density} display={`${Math.round(settings.density)}/s`}
        title="Grains spawned per second"
        onChange={(density) => onChange({ density: Math.round(density) })} />
      <CardKnob label="Position" modulationParameter="grainPosition" resetValue={defaultGranulator.position}
        min={50} max={3000} step={10} value={settings.position} display={`${Math.round(settings.position)}ms`}
        title="How far behind the live edge grains read"
        onChange={(position) => onChange({ position: Math.round(position) })} />
      <CardKnob label="Pitch" modulationParameter="grainPitch" resetValue={defaultGranulator.pitch}
        min={-12} max={12} step={1} value={settings.pitch}
        display={`${settings.pitch > 0 ? "+" : ""}${Math.round(settings.pitch)} st`}
        title="Grain pitch in semitones"
        onChange={(pitch) => onChange({ pitch: Math.round(pitch) })} />
      <CardKnob label="Variation" resetValue={defaultGranulator.variation}
        min={0} max={100} step={1} value={settings.variation} display={`${Math.round(settings.variation)}%`}
        title="Random pitch and position spray per grain"
        onChange={(variation) => onChange({ variation: Math.round(variation) })} />
      <CardKnob label="Spread" resetValue={defaultGranulator.spread}
        min={0} max={100} step={1} value={settings.spread} display={`${Math.round(settings.spread)}%`}
        title="Random stereo placement per grain"
        onChange={(spread) => onChange({ spread: Math.round(spread) })} />
      {settings.sea && <CardKnob label="Swell" modulationParameter="grainSwell" resetValue={60}
        min={0} max={100} step={1} value={settings.swell ?? 60} display={`${Math.round(settings.swell ?? 60)}%`}
        title="Sea swell depth: how far density, position and size breathe"
        onChange={(swell) => onChange({ swell: Math.round(swell) })} />}
      {settings.looper && <CardKnob label="Feedback" modulationParameter="grainFeedback" resetValue={70}
        min={0} max={95} step={1} value={settings.feedback ?? 70} display={`${Math.round(settings.feedback ?? 70)}%`}
        title="How much grain output is written back into the loop — higher evolves longer after the input stops"
        onChange={(feedback) => onChange({ feedback: Math.round(feedback) })} />}
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultGranulator.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the grain cloud with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
