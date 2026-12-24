import { useCardMeasurement } from "./useCardMeasurement";
import { Handle, Position, useReactFlow } from "@xyflow/react";
import { useContext, useLayoutEffect, type ReactNode } from "react";
import CardHeading, { CardIdentity } from "./CardHeading";
import CardKnob from "./CardKnob";
import ModeSegmented from "./ModeSegmented";
import { EffectKnobs } from "./EffectCard";
import { defaultNoteEcho, noteEchoDivisions, type NoteEchoSettings } from "../audio/noteEcho";

// Note processor card: notes in (from an armed/linked instrument),
// repeated notes out to downstream instruments/racks. No audio ports.
export default function NoteEchoCard({ id, name, settings, bpm, armed, onArm, onChange, onMode, children }: {
  id: string;
  name: string;
  settings: NoteEchoSettings;
  bpm: number;
  armed: boolean;
  onArm: () => void;
  onChange: (changes: Partial<NoteEchoSettings>) => void;
  onMode?: (mode: "player" | "echo") => void;
  children?: ReactNode;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const updateNodeInternals = useCardMeasurement();
  useLayoutEffect(() => { updateNodeInternals(id); }, [id, updateNodeInternals]);
  const intervalMs = Math.round(settings.beats * 60_000 / Math.max(20, bpm));
  return <article className={`sound-thing effect-card noteEcho-card${compact ? " card-compact" : ""}`} aria-label={name}>
    <Handle type="target" position={Position.Left} id="note-in" className="note-port"
      aria-label={`Note input for ${name}`} title="Notes in: drag from an instrument's note output" />
    <Handle type="source" position={Position.Right} id="note-out" className="note-port"
      aria-label={`Note output for ${name}`} title="Repeated notes out: drag to an instrument or drum rack" />
    <Handle type="target" position={Position.Left} id="modulation-in" className="modulation-port"
      aria-label={`Modulation input for ${name}`} title="Connect an LFO or automation pattern" />
    <div className="sound-thing-top">
      <CardHeading name={name}
        mode={<>
          <button type="button" className="header-glyph header-mode arm-button nodrag nopan nowheel"
            aria-pressed={armed} title="Arm MIDI / keys: play notes into this echo" onClick={onArm}>Arm</button>
          <button type="button" className="header-glyph header-mode bypass-button nodrag nopan nowheel"
            aria-pressed={settings.bypass} onClick={() => onChange({ bypass: !settings.bypass })}>Bypass</button>
        </>}
        actions={<button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card"
          aria-label="Delete card" onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>} />
    </div>
    {onMode && <div className="resonator-top nodrag nopan nowheel"><ModeSegmented label="Note FX mode" value="echo" onChange={onMode} options={[{ value: "player", label: "Player" }, { value: "echo", label: "Echo" }]} /></div>}
    <div className="delay-time nodrag nopan nowheel">
      <label className="effect-option">Time
        <select aria-label="Note echo time" value={settings.beats} onChange={(event) => {
          const division = noteEchoDivisions.find(({ beats }) => beats === Number(event.currentTarget.value));
          if (division) onChange({ beats: division.beats });
        }}>
          {noteEchoDivisions.map(({ beats, label }) => <option value={beats} key={beats}>{label}</option>)}
        </select>
      </label>
      <output aria-label="Note Echo state">
        {settings.bypass ? "bypassed" : `${Math.round(settings.repeats)} repeats · ${intervalMs} ms`}
      </output>
      <button type="button" className="card-action" aria-pressed={settings.dry}
        title="Also pass the original note through immediately"
        onClick={() => onChange({ dry: !settings.dry })}>Dry</button>
    </div>
    <EffectKnobs>
      <CardKnob label="Repeats" modulationParameter="echoRepeats" resetValue={defaultNoteEcho.repeats}
        min={1} max={8} step={1} value={settings.repeats} display={`${Math.round(settings.repeats)}`}
        title="How many times each note repeats"
        onChange={(repeats) => onChange({ repeats: Math.round(repeats) })} />
      <CardKnob label="Decay" modulationParameter="echoDecay" resetValue={defaultNoteEcho.decay}
        min={10} max={95} step={1} value={settings.decay} display={`${Math.round(settings.decay)}%`}
        title="Each repeat's velocity as a percent of the previous"
        onChange={(decay) => onChange({ decay: Math.round(decay) })} />
      <CardKnob label="Transpose" modulationParameter="echoTranspose" resetValue={0}
        min={-12} max={12} step={1} value={settings.transpose}
        display={(value) => value === 0 ? "0 st" : `${value > 0 ? "+" : ""}${Math.round(value)} st`}
        title="Pitch shift added on every repeat (cumulative)"
        onChange={(transpose) => onChange({ transpose: Math.round(transpose) })} />
    </EffectKnobs>
    {children}
  </article>;
}
