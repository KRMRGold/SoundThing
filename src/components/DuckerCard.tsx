import { useSyncExternalStore } from "react";
import { isSidechainAvailable, subscribeSidechainAvailability } from "../audio/ducker";
import { defaultDucker, maxDuckerRelease, minDuckerRelease, type DuckerSettings } from "../audio/routing";
import CardKnob from "./CardKnob";
import EffectCard, { EffectGainKnob, type EffectCardPorts } from "./EffectCard";

export default function DuckerCard({ settings, keyId, keys, onKey, onChange, ...ports }: EffectCardPorts & {
  settings: DuckerSettings;
  keyId?: string;
  keys: readonly { id: string; name: string }[];
  onKey: (id: string | undefined) => void;
  onChange: (changes: Partial<DuckerSettings>) => void;
}) {
  const available = useSyncExternalStore(subscribeSidechainAvailability, isSidechainAvailable);
  return <EffectCard {...ports} kind="ducker" bypass={settings.bypass} gainDb={settings.outputGainDb} onGainChange={outputGainDb => onChange({ outputGainDb })} onBypass={() => onChange({ bypass: !settings.bypass })}>
    <label className="effect-option nodrag nopan nowheel">Sidechain
      <select aria-label="Sidechain source" value={keyId ?? ""} onChange={(event) => onKey(event.currentTarget.value || undefined)}>
        <option value="">None</option>
        {keys.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    {!available && <p className="ducker-status" role="status">Sidechain unavailable</p>}
    <div className="effect-knobs">
      <CardKnob label="Amount" modulationParameter="amount" resetValue={defaultDucker.amount} min={0} max={100} step={1} value={settings.amount} display={`${settings.amount}%`}
        onChange={(amount) => onChange({ amount })} />
      <CardKnob label="Release" modulationParameter="release" resetValue={defaultDucker.releaseMs} min={minDuckerRelease} max={maxDuckerRelease} step={1} value={settings.releaseMs}
        display={`${settings.releaseMs} ms`} onChange={(releaseMs) => onChange({ releaseMs })} />
      <EffectGainKnob />
    </div>
  </EffectCard>;
}
