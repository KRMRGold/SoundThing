import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import CardKnob from "./CardKnob";
import { defaultVocoder, noteNamesForPitch, vocoderBandCounts, vocoderWaves, type VocoderSettings } from "../audio/vocoder";

const waveLabels = { sawtooth: "Saw", square: "Square", noise: "Noise" } as const;

// Vocoder: input is the modulator; an internal carrier speaks with
// its spectrum through a filterbank.
export default function VocoderCard({ settings, onChange, carrierId, carriers, onCarrier, ...ports }: EffectCardPorts & {
  settings: VocoderSettings;
  onChange: (changes: Partial<VocoderSettings>) => void;
  carrierId?: string;
  carriers?: readonly { id: string; name: string; kind?: string }[];
  onCarrier?: (sourceId: string | undefined) => void;
}) {
  return <EffectCard {...ports} kind="vocoder" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="delay-time nodrag nopan nowheel">
      <label className="effect-option">Carrier
        <select aria-label="Vocoder carrier" value={settings.wave}
          onChange={(event) => onChange({ wave: event.currentTarget.value as VocoderSettings["wave"] })}>
          {vocoderWaves.map((wave) => <option value={wave} key={wave}>{waveLabels[wave]}</option>)}
        </select>
      </label>
      <label className="effect-option">Bands
        <select aria-label="Vocoder bands" value={settings.bands} onChange={(event) => {
          const bands = vocoderBandCounts.find((count) => count === Number(event.currentTarget.value));
          if (bands) onChange({ bands });
        }}>
          {vocoderBandCounts.map((count) => <option value={count} key={count}>{count}</option>)}
        </select>
      </label>
      {onCarrier && <label className="effect-option">External
        <select aria-label="Vocoder external carrier" value={carrierId ?? ""}
          onChange={(event) => onCarrier(event.currentTarget.value || undefined)}>
          <option value="">Internal</option>
          {(carriers ?? []).map(({ id, name, kind }) => <option value={id} key={id}>{kind ? `${kind} · ${name}` : name}</option>)}
        </select>
      </label>}
      <output aria-label="Vocoder state">
        {settings.bypass ? "bypassed" : carrierId
          ? `external carrier · ${settings.bands} bands`
          : `${noteNamesForPitch(settings.pitch)} carrier · ${settings.bands} bands`}
      </output>
    </div>
    <EffectKnobs>
      <CardKnob label="Pitch" modulationParameter="vocoderPitch" resetValue={defaultVocoder.pitch}
        min={24} max={84} step={1} value={settings.pitch}
        display={noteNamesForPitch(settings.pitch)}
        title="Carrier pitch"
        onChange={(pitch) => onChange({ pitch: Math.round(pitch) })} />
      <CardKnob label="Formant" modulationParameter="vocoderFormant" resetValue={0}
        min={-12} max={12} step={1} value={settings.formant}
        display={`${settings.formant > 0 ? "+" : ""}${Math.round(settings.formant)} st`}
        title="Shift the synthesis filterbank against the input spectrum"
        onChange={(formant) => onChange({ formant: Math.round(formant) })} />
      <CardKnob label="Drive" modulationParameter="vocoderDrive" resetValue={defaultVocoder.drive}
        min={10} max={300} step={1} value={settings.drive} display={`${Math.round(settings.drive)}%`}
        title="How hard the input opens the bands"
        onChange={(drive) => onChange({ drive: Math.round(drive) })} />
      <CardKnob label="Release" modulationParameter="vocoderRelease" resetValue={defaultVocoder.release}
        min={5} max={400} step={1} value={settings.release} display={`${Math.round(settings.release)}ms`}
        title="Envelope follower release"
        onChange={(release) => onChange({ release: Math.round(release) })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultVocoder.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Blend the vocoded carrier with the dry input"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
