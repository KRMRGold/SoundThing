import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import CardKnob from "./CardKnob";
import { defaultTape, type TapeSettings } from "../audio/tape";

export default function TapeCard({ settings, onChange, ...ports }: EffectCardPorts & {
  settings: TapeSettings;
  onChange: (changes: Partial<TapeSettings>) => void;
}) {
  const reverse = settings.speed < 0;
  return <EffectCard {...ports} kind="tape" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="tape-transport nodrag nopan nowheel" role="group" aria-label="Tape transport">
      <button type="button" className="card-action" aria-pressed={settings.stopped}
        title="Tape stop: pitch glides down to silence; press Start to spin back up"
        onClick={() => onChange({ stopped: !settings.stopped })}>
        {settings.stopped ? "Start" : "Stop"}
      </button>
      <button type="button" className="card-action" aria-pressed={reverse}
        title="Reverse tape direction (speed glides through zero)"
        onClick={() => onChange({ speed: settings.speed === 0 ? -100 : -settings.speed, stopped: false })}>
        Reverse
      </button>
      <button type="button" className="card-action" aria-pressed={settings.hold}
        title="Grain hold: freeze the current moment as a stationary grain"
        onClick={() => onChange({ hold: !settings.hold })}>
        Hold
      </button>
      <output aria-label="Tape state">
        {settings.hold ? "Holding grain" : settings.stopped ? "Stopped" : reverse ? "Reverse" : "Forward"}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Speed" modulationParameter="tapeSpeed" resetValue={defaultTape.speed}
        min={-200} max={200} step={1} value={settings.speed}
        display={`${settings.speed}%`}
        title="Tape speed; scrub through zero into reverse. Pitch follows speed."
        onChange={(speed) => onChange({ speed })} />
      <CardKnob label="Glide" modulationParameter="tapeGlide" resetValue={defaultTape.glide}
        min={0.05} max={4} step={0.05} value={settings.glide}
        display={`${settings.glide.toFixed(2)} s`}
        title="How long speed changes and Stop/Start take to glide"
        onChange={(glide) => onChange({ glide })} />
      <CardKnob label="Wow" modulationParameter="tapeWow" resetValue={defaultTape.wow}
        min={0} max={100} step={1} value={settings.wow} display={`${settings.wow}%`}
        title="Bounded random wow/flutter drift"
        onChange={(wow) => onChange({ wow })} />
      <CardKnob label="Warmth" modulationParameter="tapeWarmth" resetValue={defaultTape.warmth}
        min={0} max={100} step={1} value={settings.warmth} display={`${settings.warmth}%`}
        title="Tape saturation and top-end roll-off"
        onChange={(warmth) => onChange({ warmth })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultTape.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
