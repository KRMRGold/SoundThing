import { useCardMeasurement } from "./useCardMeasurement";
import { Handle, Position, useReactFlow } from "@xyflow/react";
import { useContext, useLayoutEffect, type ReactNode } from "react";
import CardHeading, { CardIdentity } from "./CardHeading";
import CardKnob from "./CardKnob";
import ModeSegmented from "./ModeSegmented";
import { EffectKnobs } from "./EffectCard";
import {
  arpPatterns, chordTypes, defaultNoteFx, defaultPlayerNote, noteFxDivisions, noteNames,
  type NoteFxSettings,
} from "../audio/noteFx";

const patternLabels = { up: "Up", down: "Down", updown: "Up/Down", random: "Random" } as const;
const chordLabels: Record<keyof typeof chordTypes, string> = {
  major: "Major", minor: "Minor", maj7: "Maj7", min7: "Min7",
  dom7: "Dom7", sus4: "Sus4", power: "Power", octave: "Octave",
};
const noteLabel = (note: number) => `${noteNames[note % 12]}${Math.floor(note / 12) - 1}`;

// Arpeggiator / Note Player card. Wire Notes out to a card and press
// Play: the card holds its root note and arpeggiates it into the wired
// card. Notes in (armed keys/MIDI or a linked instrument) arpeggiate
// the same way. No audio ports.
export default function NoteFxCard({ id, name, settings, bpm, armed, playing, onArm, onTogglePlay, onChange, onMode, children }: {
  id: string;
  name: string;
  settings: NoteFxSettings;
  bpm: number;
  armed: boolean;
  playing: boolean;
  onArm: () => void;
  onTogglePlay: () => void;
  onChange: (changes: Partial<NoteFxSettings>) => void;
  onMode?: (mode: "player" | "echo") => void;
  children?: ReactNode;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const updateNodeInternals = useCardMeasurement();
  useLayoutEffect(() => { updateNodeInternals(id); }, [id, updateNodeInternals]);
  const rootNote = settings.note ?? defaultPlayerNote;
  const state = settings.bypass ? "bypassed"
    : settings.mode === "respond" ? `call & response · answers ${settings.answer ?? "same"} after ${settings.gapBeats ?? 1} beat${(settings.gapBeats ?? 1) === 1 ? "" : "s"} of silence`
    : settings.mode === "strum" ? `${chordLabels[settings.chord]} strum · ${settings.strumMs ?? 45} ms apart`
    : `${chordLabels[settings.chord]} arp · ${Math.round(settings.beats * 60_000 / Math.max(20, bpm))} ms`;
  return <article className={`sound-thing effect-card noteFx-card${compact ? " card-compact" : ""}`} aria-label={name}>
    <Handle type="target" position={Position.Left} id="note-in" className="note-port"
      aria-label={`Note input for ${name}`} title="Notes in: drag from an instrument's note output" />
    <Handle type="source" position={Position.Right} id="note-out" className="note-port"
      aria-label={`Note output for ${name}`} title="Arp notes out: drag to a sound card, Synth or drum rack" />
    <Handle type="target" position={Position.Left} id="modulation-in" className="modulation-port"
      aria-label={`Modulation input for ${name}`} title="Connect an LFO or automation pattern" />
    <div className="sound-thing-top">
      <CardHeading name={name}
        mode={<>
          <button type="button" className="header-glyph header-mode arm-button nodrag nopan nowheel"
            aria-pressed={armed} title="Arm MIDI / keys: play notes into this arp" onClick={onArm}>Arm</button>
          <button type="button" className="header-glyph header-mode bypass-button nodrag nopan nowheel"
            aria-pressed={settings.bypass} onClick={() => onChange({ bypass: !settings.bypass })}>Bypass</button>
        </>}
        actions={<button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card"
          aria-label="Delete card" onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>} />
    </div>
    {onMode && <div className="resonator-top nodrag nopan nowheel"><ModeSegmented label="Note FX mode" value="player" onChange={onMode} options={[{ value: "player", label: "Player" }, { value: "echo", label: "Echo" }]} /></div>}
    <div className="delay-time nodrag nopan nowheel">
      <button type="button" className="toolbar-button" aria-pressed={playing}
        aria-label={playing ? `Stop ${name}` : `Play ${name}`}
        title="Play the root note through the Notes-out wires"
        onClick={onTogglePlay}>{playing ? "■ Stop" : "▶ Play"}</button>
      <label className="effect-option">Root
        <select aria-label="Player root note" value={rootNote}
          onChange={(event) => onChange({ note: Number(event.currentTarget.value) })}>
          {Array.from({ length: 49 }, (_, index) => 36 + index).map((note) =>
            <option value={note} key={note}>{noteLabel(note)}</option>)}
        </select>
      </label>
      <button type="button" aria-pressed={Boolean(settings.hold)}
        className={settings.hold ? "toolbar-button is-active" : "toolbar-button"}
        title="Hold: notes keep arpeggiating after you let go, until a new note replaces them or Hold/Bypass/Mute stops them"
        onClick={() => onChange({ hold: settings.hold ? undefined : true })}>Hold</button>
      <output aria-label="Note FX state">{settings.hold ? `holding · ${state}` : state}</output>
    </div>
    <div className="delay-time nodrag nopan nowheel">
      <span className="segmented mode-segmented" role="group" aria-label="Note Player mode">
        <button type="button" aria-pressed={settings.mode === "arp"}
          className={settings.mode === "arp" ? "toolbar-button is-active" : "toolbar-button"}
          onClick={() => onChange({ mode: "arp" })}>Arp</button>
        <button type="button" aria-pressed={settings.mode === "strum"}
          className={settings.mode === "strum" ? "toolbar-button is-active" : "toolbar-button"}
          title="Strum: chord tones land one after another like strings"
          onClick={() => onChange({ mode: "strum" })}>Strum</button>
        <button type="button" aria-pressed={settings.mode === "respond"}
          className={settings.mode === "respond" ? "toolbar-button is-active" : "toolbar-button"}
          title="Call & response: play a phrase into this card, stop, and it answers on the same wires"
          onClick={() => onChange({ mode: "respond" })}>Respond</button>
      </span>
      {settings.mode === "respond" && <>
        <ModeSegmented label="Answer" value={settings.answer ?? "same"}
          onChange={(answer) => onChange({ answer })}
          options={[
            { value: "same", label: "Same", title: "Answer with the phrase as played" },
            { value: "invert", label: "Invert", title: "Answer mirrored around the phrase's first note" },
            { value: "reverse", label: "Reverse", title: "Answer with the phrase in reverse order" },
          ]} />
        <label className="effect-option">Gap
          <select aria-label="Response gap in beats" value={settings.gapBeats ?? 1}
            onChange={(event) => onChange({ gapBeats: Number(event.currentTarget.value) })}>
            {[0.5, 1, 2, 4].map((beats) =>
              <option value={beats} key={beats}>{beats} beat{beats === 1 ? "" : "s"}</option>)}
          </select>
        </label>
      </>}
      <label className="effect-option">Rate
        <select aria-label="Arp rate" value={settings.beats} onChange={(event) => {
          const division = noteFxDivisions.find(({ beats }) => beats === Number(event.currentTarget.value));
          if (division) onChange({ beats: division.beats });
        }}>
          {noteFxDivisions.map(({ beats, label }) => <option value={beats} key={beats}>{label}</option>)}
        </select>
      </label>
      <label className="effect-option">Pattern
        <select aria-label="Arp pattern" value={settings.pattern}
          onChange={(event) => onChange({ pattern: event.currentTarget.value as NoteFxSettings["pattern"] })}>
          {arpPatterns.map((pattern) => <option value={pattern} key={pattern}>{patternLabels[pattern]}</option>)}
        </select>
      </label>
      <label className="effect-option">Chord
        <select aria-label="Chord type" value={settings.chord}
          onChange={(event) => onChange({ chord: event.currentTarget.value as NoteFxSettings["chord"] })}>
          {Object.keys(chordTypes).map((chord) =>
            <option value={chord} key={chord}>{chordLabels[chord as keyof typeof chordTypes]}</option>)}
        </select>
      </label>
    </div>
    <EffectKnobs>
      <CardKnob label="Octaves" modulationParameter="noteFxOctaves"
        resetValue={defaultNoteFx.octaves} min={1} max={3} step={1} value={settings.octaves}
        display={`${Math.round(settings.octaves)}`}
        title="How many octaves the chord tones span"
        onChange={(octaves) => onChange({ octaves: Math.round(octaves) })} />
      <CardKnob label="Strum" modulationParameter="noteFxStrum" resetValue={45} min={0} max={250} step={5} value={settings.strumMs ?? 45}
        display={`${settings.strumMs ?? 45} ms`}
        title="Strum spread: time between chord tones in Strum mode"
        onChange={(strumMs) => onChange({ strumMs: Math.round(strumMs) })} />
      <CardKnob label="Velocity" modulationParameter="noteFxVelocity" resetValue={0} min={-100} max={100} step={5} value={settings.velocityCurve ?? 0}
        display={(settings.velocityCurve ?? 0) === 0 ? "Linear" : (settings.velocityCurve ?? 0) > 0 ? `Soft ${settings.velocityCurve}` : `Hard ${-(settings.velocityCurve ?? 0)}`}
        title="Velocity curve: Soft boosts quiet notes, Hard squashes them"
        onChange={(velocityCurve) => onChange({ velocityCurve: Math.round(velocityCurve) || undefined })} />
      <CardKnob label="Gate" modulationParameter="noteFxGate"
        resetValue={defaultNoteFx.gate} min={10} max={100} step={1} value={settings.gate}
        display={`${Math.round(settings.gate)}%`}
        title="Arp note length as a percent of the step"
        onChange={(gate) => onChange({ gate: Math.round(gate) })} />
    </EffectKnobs>
    {children}
  </article>;
}
