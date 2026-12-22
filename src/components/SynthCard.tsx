import EffectCard, { EffectGainKnob, EffectKnobs, type EffectCardPorts } from "./EffectCard";
import CardKnob from "./CardKnob";
import RootHeader from "./RootHeader";
import { noteName } from "../audio/resonator";
import { defaultSynth, type SynthSettings } from "../audio/synth";

const keys = Array.from({ length: 25 }, (_, index) => 48 + index); // C3..C5
const sharp = (note: number) => [1, 3, 6, 8, 10].includes(note % 12);

// Additive synth made from a sample: harmonic bars are the analyzed
// cycle spectrum (drag to edit), keys play oscillators at any pitch,
// ADSR knobs shape any length. Arm for MIDI / computer keys.
export default function SynthCard({ settings, armed, heldNotes, onArm, onHeldNotes, onChange, onReanalyze, onAudition, ...ports }: EffectCardPorts & {
  settings: SynthSettings;
  armed: boolean;
  heldNotes: readonly number[];
  onArm: () => void;
  onHeldNotes: (notes: number[], changed: { note: number; on: boolean }) => void;
  onChange: (changes: Partial<SynthSettings>) => void;
  onReanalyze?: () => void;
  onAudition?: (which: "original" | "synth") => void;
}) {
  const press = (note: number) => {
    if (!heldNotes.includes(note)) onHeldNotes([...heldNotes, note], { note, on: true });
  };
  const release = (note: number) => {
    if (heldNotes.includes(note)) onHeldNotes(heldNotes.filter((entry) => entry !== note), { note, on: false });
  };
  const setHarmonic = (index: number, value: number) => {
    const harmonics = settings.harmonics.map((entry, at) =>
      at === index ? Math.round(Math.max(0, Math.min(1, value)) * 1000) / 1000 : entry);
    if (harmonics.some((entry) => entry > 0)) onChange({ harmonics });
  };
  return <EffectCard {...ports} kind="synth" bypass={settings.bypass} gainDb={settings.outputGainDb}
    onGainChange={outputGainDb => onChange({ outputGainDb })}
    onBypass={() => onChange({ bypass: !settings.bypass })}>
    <div className="resonator-top nodrag nopan nowheel">
      <RootHeader rootNote={settings.rootNote} transpose={settings.transpose ?? 0}
        onRoot={(rootNote) => onChange({ rootNote: Math.max(24, Math.min(96, rootNote)) })}
        onTranspose={(transpose) => onChange({ transpose: Math.max(-36, Math.min(36, transpose)) || undefined })} />
      <button type="button" className="card-action arm-button" aria-pressed={armed}
        title="Arm MIDI / keys for this synth" onClick={onArm}>Arm</button>
      <output aria-label="Synth notes">{heldNotes.length ? heldNotes.map(noteName).join(" ") : "—"}</output>
    </div>
    {settings.origin && <div className="synth-origin nodrag nopan nowheel" role="group" aria-label="Synth origin">
      <CardKnob label="Cycle" min={0} max={100} step={1} resetValue={0}
        value={Math.round(settings.origin.cycle * 100)}
        display={value => `${Math.round(value)}%`}
        title="Which cycle of the original sample to analyze (0% = first stable cycle)"
        onChange={(cycle) => onChange({ origin: { ...settings.origin!, cycle: cycle / 100 } })} />
      <button type="button" className="card-action"
        title="Re-extract harmonics from the original at this root note and cycle"
        onClick={onReanalyze}>Re-analyze</button>
      <button type="button" className="card-action" aria-label="Audition original"
        title="A: original sample selection, level-matched"
        onClick={() => onAudition?.("original")}>A original</button>
      <button type="button" className="card-action" aria-label="Audition synth"
        title="B: synth at its root note, level-matched"
        onClick={() => onAudition?.("synth")}>B synth</button>
    </div>}
    <div className="synth-harmonics nodrag nopan nowheel" role="group" aria-label="Harmonics">
      {settings.harmonics.map((amplitude, index) => (
        <div key={index} className="synth-harmonic" role="slider" tabIndex={0}
          aria-label={`Harmonic ${index + 1}`} aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(amplitude * 100)} aria-valuetext={`${Math.round(amplitude * 100)}%`}
          title={`Harmonic ${index + 1}: ${Math.round(amplitude * 100)}% — drag to edit`}
          onPointerDown={(event) => {
            event.preventDefault();
            const rect = event.currentTarget.getBoundingClientRect();
            const apply = (clientY: number) => setHarmonic(index, 1 - (clientY - rect.top) / rect.height);
            apply(event.clientY);
            const move = (next: PointerEvent) => apply(next.clientY);
            const up = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              setHarmonic(index, amplitude + (event.key === "ArrowUp" ? 0.05 : -0.05));
            }
          }}>
          <span style={{ height: `${Math.max(2, amplitude * 100)}%` }} />
        </div>
      ))}
    </div>
    <div className="instrument-keys resonator-keys nodrag nopan nowheel" role="group" aria-label="Synth keyboard">
      {keys.map((note) => <button key={note} type="button"
        aria-label={`Synth ${noteName(note)}`} aria-pressed={heldNotes.includes(note)}
        data-sharp={sharp(note) || undefined} data-held={heldNotes.includes(note) || undefined}
        data-root={note === settings.rootNote || undefined}
        onPointerDown={(event) => { event.preventDefault(); press(note); }}
        onPointerUp={() => release(note)} onPointerLeave={() => release(note)}>
        <span>{note % 12 === 0 ? noteName(note) : ""}</span>
      </button>)}
    </div>
    <EffectKnobs>
      <CardKnob label="Attack" modulationParameter="synthAttack" resetValue={defaultSynth.attack}
        min={0.001} max={2} step={0.001} value={settings.attack}
        display={settings.attack < 0.1 ? `${Math.round(settings.attack * 1000)} ms` : `${settings.attack.toFixed(2)} s`}
        onChange={(attack) => onChange({ attack })} />
      <CardKnob label="Decay" modulationParameter="synthDecay" resetValue={defaultSynth.decay}
        min={0.02} max={4} step={0.01} value={settings.decay} display={`${settings.decay.toFixed(2)} s`}
        onChange={(decay) => onChange({ decay })} />
      <CardKnob label="Sustain" modulationParameter="synthSustain" resetValue={defaultSynth.sustain}
        min={0} max={100} step={1} value={settings.sustain} display={`${settings.sustain}%`}
        onChange={(sustain) => onChange({ sustain })} />
      <CardKnob label="Release" modulationParameter="synthRelease" resetValue={defaultSynth.release}
        min={0.02} max={4} step={0.01} value={settings.release} display={`${settings.release.toFixed(2)} s`}
        onChange={(release) => onChange({ release })} />
      <CardKnob label="Brightness" modulationParameter="synthBrightness" resetValue={defaultSynth.brightness}
        min={0} max={100} step={1} value={settings.brightness} display={`${settings.brightness}%`}
        onChange={(brightness) => onChange({ brightness })} />
      <CardKnob label="Noise" modulationParameter="synthNoise" resetValue={0}
        min={0} max={100} step={1} value={settings.noise ?? 0} display={`${settings.noise ?? 0}%`}
        title="Breath/hiss layer following the envelope"
        onChange={(noise) => onChange({ noise: noise || undefined })} />
      <CardKnob label="Transient" modulationParameter="synthTransient" resetValue={70}
        min={0} max={100} step={1} value={settings.transient ?? 0} display={`${settings.transient ?? 0}%`}
        disabled={!settings.attackSamples?.length}
        title={settings.attackSamples?.length
          ? "Original attack transient captured by Make synth, pitch-tracked from the root note"
          : "Make synth from a sample to capture its original attack"}
        onChange={(transient) => onChange({ transient })} />
      <CardKnob label="Mix" modulationParameter="mix" resetValue={defaultSynth.mix}
        min={0} max={100} step={1} value={settings.mix} display={`${settings.mix}%`}
        title="Synth level; below 100% a wired input blends through dry"
        onChange={(mix) => onChange({ mix })} />
      <EffectGainKnob />
    </EffectKnobs>
  </EffectCard>;
}
