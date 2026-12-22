import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import CardKnob from "./CardKnob";
import { defaultShuffler, shufflePattern, shufflerDivisions, type ShufflerSettings } from "../audio/shuffler";

export default function ShufflerCard({ settings, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: ShufflerSettings;
  onChange: (changes: Partial<ShufflerSettings>) => void;
  /** Switch Slicer to Stutter mode. */
  onMode?: () => void;
}) {
  const pattern = shufflePattern(settings);
  return <EffectCard {...ports} kind="shuffler" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="resonator-top nodrag nopan nowheel">
      {onMode && <label className="effect-option">Mode
        <select aria-label="Slicer mode" value="shuffle" onChange={() => onMode()}>
          <option value="shuffle">Shuffle</option><option value="stutter">Stutter</option>
        </select>
      </label>}
      <label className="effect-option">Division
        <select aria-label="Slicer division" value={settings.division}
          onChange={(event) => onChange({ division: Number(event.currentTarget.value) as ShufflerSettings["division"] })}>
          {shufflerDivisions.map((division) => <option key={division} value={division}>{division} slices</option>)}
        </select>
      </label>
      <output aria-label="Shuffle pattern" title="Seeded slice order; R = reversed">
        {pattern.map((entry) => `${entry.source + 1}${entry.reversed ? "R" : ""}`).join(" ")}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Chance" modulationParameter="shuffleChance" resetValue={defaultShuffler.chance}
        min={0} max={100} step={1} value={settings.chance} display={`${settings.chance}%`}
        title="How many slices get replaced by another slice from the bar"
        onChange={(chance) => onChange({ chance: Math.round(chance) })} />
      <CardKnob label="Reverse" modulationParameter="shuffleReverse" resetValue={defaultShuffler.reverse}
        min={0} max={100} step={1} value={settings.reverse} display={`${settings.reverse}%`}
        title="How many slices play backwards"
        onChange={(reverse) => onChange({ reverse: Math.round(reverse) })} />
      <CardKnob label="Seed" resetValue={defaultShuffler.seed}
        min={0} max={999} step={1} value={settings.seed} display={`${settings.seed}`}
        title="Same seed + settings = same shuffle every bar"
        onChange={(seed) => onChange({ seed: Math.round(seed) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultShuffler.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Wet is one bar behind; blend dry to hear both"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
