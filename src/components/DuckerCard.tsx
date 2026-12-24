import { useSyncExternalStore } from "react";
import { isSidechainAvailable, subscribeSidechainAvailability } from "../audio/ducker";
import { defaultDucker, duckerDivisions, duckerShapes, maxDuckerRelease, minDuckerRelease, type DuckerSettings } from "../audio/routing";
import CardKnob from "./CardKnob";
import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import ModeSegmented from "./ModeSegmented";

export default function DuckerCard({ settings, keyId, keys, onKey, onChange, onMode, ...ports }: EffectCardPorts & {
  settings: DuckerSettings;
  keyId?: string;
  keys: readonly { id: string; name: string; kind?: string }[];
  onKey: (id: string | undefined) => void;
  onChange: (changes: Partial<DuckerSettings>) => void;
  onMode?: (mode: "gate" | "duck" | "rhythm") => void;
}) {
  const available = useSyncExternalStore(subscribeSidechainAvailability, isSidechainAvailable);
  const rhythm = settings.mode === "rhythm";
  return <EffectCard {...ports} kind="ducker" bypass={settings.bypass} gainDb={settings.outputGainDb} onGainChange={outputGainDb => onChange({ outputGainDb })} onBypass={() => onChange({ bypass: !settings.bypass })}>
    <ModeSegmented label="Gate mode" value={settings.mode === "rhythm" ? "rhythm" : "duck"}
      onChange={(mode) => mode === "gate" ? onMode?.("gate") : onChange({ mode: mode === "rhythm" ? "rhythm" : "sidechain" })}
      options={[{ value: "gate", label: "Gate" }, { value: "duck", label: "Duck" }, { value: "rhythm", label: "Rhythm" }]} />
    {rhythm ? <>
      <label className="effect-option nodrag nopan nowheel">Division
        <select aria-label="Rhythm division" value={settings.rhythmBeats ?? 1}
          onChange={(event) => onChange({ rhythmBeats: Number(event.currentTarget.value) as DuckerSettings["rhythmBeats"] })}>
          {duckerDivisions.map(({ beats, label }) => <option key={beats} value={beats}>{label}</option>)}
        </select>
      </label>
      <label className="effect-option nodrag nopan nowheel">Shape
        <select aria-label="Rhythm shape" value={settings.rhythmShape ?? "pump"}
          onChange={(event) => onChange({ rhythmShape: event.currentTarget.value as DuckerSettings["rhythmShape"] })}>
          {duckerShapes.map((shape) => <option key={shape} value={shape}>{shape[0].toUpperCase() + shape.slice(1)}</option>)}
        </select>
      </label>
    </> : <label className="effect-option nodrag nopan nowheel">Sidechain
      <select aria-label="Sidechain source" value={keyId ?? ""} onChange={(event) => onKey(event.currentTarget.value || undefined)}>
        <option value="">None</option>
        {keys.map(({ id, name, kind }) => <option key={id} value={id}>{kind ? `${kind} · ${name}` : name}</option>)}
      </select>
    </label>}
    {!available && <p className="ducker-status" role="status">Sidechain unavailable</p>}
    {available && !rhythm && !keyId && <p className="ducker-status">Pick a sidechain source (or Rhythm mode) to duck.</p>}
    <EffectKnobs>
      <CardKnob label="Amount" modulationParameter="amount" resetValue={defaultDucker.amount} min={0} max={100} step={1} value={settings.amount} display={`${settings.amount}%`}
        onChange={(amount) => onChange({ amount })} />
      <CardKnob label="Release" modulationParameter="release" resetValue={defaultDucker.releaseMs} min={minDuckerRelease} max={maxDuckerRelease} step={1} value={settings.releaseMs}
        display={`${settings.releaseMs} ms`} onChange={(releaseMs) => onChange({ releaseMs })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
