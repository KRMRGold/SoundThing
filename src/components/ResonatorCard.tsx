import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import CardKnob from "./CardKnob";
import RootHeader from "./RootHeader";
import ModeSegmented from "./ModeSegmented";
import {
  defaultResonator, maxResonatorNotes, noteName, resonatorModeLabels, resonatorModes,
  type ResonatorSettings,
} from "../audio/resonator";

const keys = Array.from({ length: 25 }, (_, index) => 48 + index); // C3..C5
const sharp = (note: number) => [1, 3, 6, 8, 10].includes(note % 12);

export default function ResonatorCard({ settings, armed, heldNotes, onArm, onHeldNotes, onChange, ...ports }: EffectCardPorts & {
  settings: ResonatorSettings;
  armed: boolean;
  heldNotes: readonly number[];
  onArm: () => void;
  onHeldNotes: (notes: number[]) => void;
  onChange: (changes: Partial<ResonatorSettings>) => void;
}) {
  const active = settings.mode === "midi" ? heldNotes
    : settings.mode === "chord" ? settings.chordNotes : [settings.rootNote];
  const press = (note: number) => {
    if (settings.mode === "midi") {
      if (!heldNotes.includes(note)) onHeldNotes([...heldNotes, note].slice(-maxResonatorNotes));
    } else if (settings.mode === "chord") {
      const chordNotes = settings.chordNotes.includes(note)
        ? settings.chordNotes.filter((entry) => entry !== note)
        : [...settings.chordNotes, note].sort((a, b) => a - b).slice(-maxResonatorNotes);
      if (chordNotes.length) onChange({ chordNotes, rootNote: chordNotes[0] });
    } else onChange({ rootNote: note });
  };
  const release = (note: number) => {
    if (settings.mode === "midi") onHeldNotes(heldNotes.filter((entry) => entry !== note));
  };
  return <EffectCard {...ports} kind="resonator" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="resonator-top nodrag nopan nowheel">
      <ModeSegmented label="Resonator mode" value={settings.mode}
        onChange={(mode) => onChange({ mode })}
        options={resonatorModes.map((mode) => ({
          value: mode,
          label: { note: "Note", chord: "Chord", harmonic: "Harmonic", midi: "MIDI" }[mode],
          title: resonatorModeLabels[mode],
        }))} />
      <RootHeader rootNote={settings.rootNote} transpose={settings.transpose ?? 0}
        onRoot={(rootNote) => onChange({ rootNote: Math.max(36, Math.min(84, rootNote)) })}
        onTranspose={(transpose) => onChange({ transpose: Math.max(-36, Math.min(36, transpose)) || undefined })} />
      <button type="button" className="card-action arm-button" aria-pressed={armed}
        title="Arm MIDI / keys for this resonator" onClick={onArm}>Arm</button>
      <output aria-label="Resonator notes">{active.length ? active.map(noteName).join(" ") : noteName(settings.rootNote)}</output>
    </div>
    <div className="instrument-keys resonator-keys nodrag nopan nowheel" role="group" aria-label="Resonator keyboard">
      {keys.map((note) => <button key={note} type="button"
        aria-label={`Resonator ${noteName(note)}`} aria-pressed={active.includes(note)}
        data-sharp={sharp(note) || undefined} data-held={active.includes(note) || undefined}
        data-root={note === settings.rootNote || undefined}
        onPointerDown={(event) => { event.preventDefault(); press(note); }}
        onPointerUp={() => release(note)} onPointerLeave={() => release(note)}>
        <span>{note % 12 === 0 ? noteName(note) : ""}</span>
      </button>)}
    </div>
    <EffectKnobs>
      <CardKnob label="Decay" modulationParameter="resonatorDecay" resetValue={defaultResonator.decay}
        min={0.1} max={8} step={0.1} value={settings.decay} display={`${settings.decay.toFixed(1)} s`}
        onChange={(decay) => onChange({ decay })} />
      <CardKnob label="Damping" modulationParameter="resonatorDamping" resetValue={defaultResonator.damping}
        min={0} max={100} step={1} value={settings.damping} display={`${settings.damping}%`}
        onChange={(damping) => onChange({ damping })} />
      <CardKnob label="Brightness" modulationParameter="resonatorBrightness" resetValue={defaultResonator.brightness}
        min={0} max={100} step={1} value={settings.brightness} display={`${settings.brightness}%`}
        onChange={(brightness) => onChange({ brightness })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultResonator.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
