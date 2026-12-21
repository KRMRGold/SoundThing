import { useCardMeasurement } from "./useCardMeasurement";
import { Handle, Position, useReactFlow } from "@xyflow/react";
import { useContext, useLayoutEffect, type ReactNode } from "react";
import CardHeading, { CardIdentity } from "./CardHeading";
import CardKnob from "./CardKnob";
import { EffectKnobs } from "./EffectCard";
import {
  arpPatterns, chordTypes, defaultNoteFx, noteFxDivisions, noteFxModes, noteNames, scaleTypes,
  type NoteFxSettings,
} from "../audio/noteFx";

const modeLabels = { arp: "Arp", chord: "Chord", scale: "Scale" } as const;
const patternLabels = { up: "Up", down: "Down", updown: "Up/Down", random: "Random" } as const;
const chordLabels: Record<keyof typeof chordTypes, string> = {
  major: "Major", minor: "Minor", maj7: "Maj7", min7: "Min7",
  dom7: "Dom7", sus4: "Sus4", power: "Power", octave: "Octave",
};
const scaleLabels: Record<keyof typeof scaleTypes, string> = {
  major: "Major", minor: "Minor", dorian: "Dorian", mixolydian: "Mixolydian",
  pentMajor: "Pent major", pentMinor: "Pent minor", blues: "Blues", wholeTone: "Whole tone",
};

// Note processor card: arp / chord / scale transform in the note
// graph. Notes in from an armed/linked instrument, transformed notes
// out downstream. No audio ports.
export default function NoteFxCard({ id, name, settings, bpm, armed, onArm, onChange, children }: {
  id: string;
  name: string;
  settings: NoteFxSettings;
  bpm: number;
  armed: boolean;
  onArm: () => void;
  onChange: (changes: Partial<NoteFxSettings>) => void;
  children?: ReactNode;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const updateNodeInternals = useCardMeasurement();
  useLayoutEffect(() => { updateNodeInternals(id); }, [id, settings.mode, updateNodeInternals]);
  const state = settings.bypass ? "bypassed"
    : settings.mode === "arp" ? `${chordLabels[settings.chord]} arp · ${Math.round(settings.beats * 60_000 / Math.max(20, bpm))} ms`
    : settings.mode === "chord" ? `${chordLabels[settings.chord]} chord`
    : `${noteNames[settings.root]} ${scaleLabels[settings.scale]}`;
  return <article className={`sound-thing effect-card noteFx-card${compact ? " card-compact" : ""}`} aria-label={name}>
    <Handle type="target" position={Position.Left} id="note-in" className="note-port"
      aria-label={`Note input for ${name}`} title="Notes in: drag from an instrument's note output" />
    <Handle type="source" position={Position.Right} id="note-out" className="note-port"
      aria-label={`Note output for ${name}`} title="Transformed notes out: drag to an instrument, Synth or drum rack" />
    <Handle type="target" position={Position.Left} id="modulation-in" className="modulation-port"
      aria-label={`Modulation input for ${name}`} title="Connect an LFO or automation pattern" />
    <div className="sound-thing-top">
      <CardHeading name={name}
        mode={<>
          <button type="button" className="header-glyph header-mode arm-button nodrag nopan nowheel"
            aria-pressed={armed} title="Arm MIDI / keys: play notes into this effect" onClick={onArm}>Arm</button>
          <button type="button" className="header-glyph header-mode bypass-button nodrag nopan nowheel"
            aria-pressed={settings.bypass} onClick={() => onChange({ bypass: !settings.bypass })}>Bypass</button>
        </>}
        actions={<button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card"
          aria-label="Delete card" onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>} />
    </div>
    <div className="delay-time nodrag nopan nowheel">
      <span className="segmented" role="group" aria-label="Note effect mode">
        {noteFxModes.map((mode) => <button key={mode} type="button" aria-pressed={settings.mode === mode}
          className={settings.mode === mode ? "toolbar-button is-active" : "toolbar-button"}
          onClick={() => onChange({ mode })}>{modeLabels[mode]}</button>)}
      </span>
      <output aria-label="Note FX state">{state}</output>
    </div>
    <div className="delay-time nodrag nopan nowheel">
      {settings.mode === "arp" && <>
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
      </>}
      {settings.mode !== "scale" && <label className="effect-option">Chord
        <select aria-label="Chord type" value={settings.chord}
          onChange={(event) => onChange({ chord: event.currentTarget.value as NoteFxSettings["chord"] })}>
          {Object.keys(chordTypes).map((chord) =>
            <option value={chord} key={chord}>{chordLabels[chord as keyof typeof chordTypes]}</option>)}
        </select>
      </label>}
      {settings.mode === "scale" && <>
        <label className="effect-option">Root
          <select aria-label="Scale root" value={settings.root}
            onChange={(event) => onChange({ root: Number(event.currentTarget.value) })}>
            {noteNames.map((noteName, index) => <option value={index} key={noteName}>{noteName}</option>)}
          </select>
        </label>
        <label className="effect-option">Scale
          <select aria-label="Scale type" value={settings.scale}
            onChange={(event) => onChange({ scale: event.currentTarget.value as NoteFxSettings["scale"] })}>
            {Object.keys(scaleTypes).map((scale) =>
              <option value={scale} key={scale}>{scaleLabels[scale as keyof typeof scaleTypes]}</option>)}
          </select>
        </label>
      </>}
    </div>
    {settings.mode !== "scale" && <EffectKnobs>
      <CardKnob label="Octaves" modulationParameter="noteFxOctaves"
        resetValue={defaultNoteFx.octaves} min={1} max={3} step={1} value={settings.octaves}
        display={`${Math.round(settings.octaves)}`}
        title="How many octaves the chord tones span"
        onChange={(octaves) => onChange({ octaves: Math.round(octaves) })} />
      {settings.mode === "arp" && <CardKnob label="Gate" modulationParameter="noteFxGate"
        resetValue={defaultNoteFx.gate} min={10} max={100} step={1} value={settings.gate}
        display={`${Math.round(settings.gate)}%`}
        title="Arp note length as a percent of the step"
        onChange={(gate) => onChange({ gate: Math.round(gate) })} />}
    </EffectKnobs>}
    {children}
  </article>;
}
