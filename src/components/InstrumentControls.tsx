import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { isAudioEngineRunning, resumeAudioEngine } from "../audio/engine";
import { instrumentRanges, type InstrumentSettings } from "../audio/instrumentSettings";
import { instrumentKeys, midiNoteName, useNoteInputFeedback } from "../audio/noteInputFeedback";
import { applyModulatedVoice, canRetuneInstrument, openInstrumentBank, type InstrumentTarget } from "../audio/useInstrumentPlayer";
import EnvelopeControls from "./EnvelopeControls";
import CardKnob from "./CardKnob";

const notes = Array.from({ length: 128 }, (_, note) => midiNoteName(note));
const voiceCounts = Array.from({ length: instrumentRanges.polyphony[1] }, (_, index) => index + 1);

const pianoTapTime = 0.12;
type PianoPress = { note: number; release?: () => void };

export default function InstrumentControls({ target, onError, onChange, previewOnly = false }: {
  previewOnly?: boolean;
  target: InstrumentTarget;
  onError: (message: string) => void;
  onChange: (changes: Partial<InstrumentSettings>) => void;
}) {
  const settings = target.instrument;
  const { last, held } = useNoteInputFeedback(target.id);
  const bank = useRef<ReturnType<typeof openInstrumentBank> | null>(null);
  const current = useRef(target);
  const revision = useRef(0);
  const presses = useRef(new Map<number | string, PianoPress>());
  const [pianoHeld, setPianoHeld] = useState<readonly number[]>([]);
  const [lastPiano, setLastPiano] = useState<{ note: number; previousInput: typeof last }>();

  useLayoutEffect(() => {
    if (canRetuneInstrument(current.current, target)) {
      if (current.current.instrument.tune !== settings.tune) bank.current?.setTuning(settings.tune ?? 0);
      if ((current.current.tempoRate ?? 1) !== (target.tempoRate ?? 1)) bank.current?.setTempoRate(target.tempoRate ?? 1);
    } else {
      revision.current += 1;
      bank.current?.dispose();
      bank.current = null;
      presses.current.clear();
      setPianoHeld([]);
    }
    current.current = target;
  }, [settings.tune, target]);

  useEffect(() => {
    function releaseAll() {
      revision.current += 1;
      presses.current.clear();
      setPianoHeld([]);
      bank.current?.releaseAll();
    }
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("blur", releaseAll);
      revision.current += 1;
      bank.current?.dispose();
      bank.current = null;
      presses.current.clear();
    };
  }, []);

  function stop(key: number | string) {
    const press = presses.current.get(key);
    if (!press) return;
    presses.current.delete(key);
    setPianoHeld([...presses.current.values()].map(({ note }) => note));
    press.release?.();
  }

  function play(note: number, key?: number | string) {
    if (key !== undefined && presses.current.has(key)) return;
    const press: PianoPress = { note };
    if (key !== undefined) {
      presses.current.set(key, press);
      setPianoHeld([...presses.current.values()].map((entry) => entry.note));
    }
    setLastPiano({ note, previousInput: last });
    if (previewOnly) { if (key === undefined) setPianoHeld([]); return; }
    const startedUnder = revision.current;
    function start() {
      if (revision.current !== startedUnder) return;
      try {
        if (!bank.current || bank.current.isDisposed) bank.current = openInstrumentBank(current.current);
        const { instrument } = current.current;
        bank.current.setTempoRate(current.current.tempoRate ?? 1);
        applyModulatedVoice(bank.current, current.current);
        const voice = bank.current.noteOn(note, 1 - instrument.velocitySensitivity * 0.2);
        if (instrument.hold === "play-through") return;
        if (key !== undefined && presses.current.get(key) === press) press.release = () => voice.release();
        else voice.release(voice.startedAt + pianoTapTime);
      } catch (error) {
        if (key !== undefined) stop(key);
        onError(error instanceof Error ? error.message : "The instrument could not play.");
      }
    }
    if (isAudioEngineRunning()) start();
    else void resumeAudioEngine().then(start, () => {
      if (revision.current !== startedUnder) return;
      if (key !== undefined) stop(key);
      onError("The browser could not start audio.");
    });
  }

  return (
    <div className="instrument-controls nodrag nopan nowheel">
      <div className="instrument-options">
        <div className="root-controls">
          <span>Root</span>
          <span className="root-chip" title="Root note: this note plays the sample at its original pitch when Pitch is zero. Scroll to step semitones; Alt-click or right-click a key to set it."
            onWheel={(event) => onChange({ rootNote: Math.max(0, Math.min(127, settings.rootNote + (event.deltaY < 0 ? 1 : -1))) })}>
            <button type="button" aria-label="Root note down semitone" disabled={settings.rootNote <= 0}
              onClick={() => onChange({ rootNote: settings.rootNote - 1 })}>−</button>
            <output aria-label="Root note">{notes[settings.rootNote]}</output>
            <button type="button" aria-label="Root note up semitone" disabled={settings.rootNote >= 127}
              onClick={() => onChange({ rootNote: settings.rootNote + 1 })}>+</button>
          </span>
        </div>
        <div className="root-controls">
          <span>Octave</span>
          <span className="root-chip" title="Shift played notes by an octave (moves the root the other way; the loop is unchanged)">
            <button type="button" aria-label="Octave down" disabled={settings.rootNote > 115}
              onClick={() => onChange({ rootNote: settings.rootNote + 12 })}>−</button>
            <button type="button" aria-label="Octave up" disabled={settings.rootNote < 12}
              onClick={() => onChange({ rootNote: settings.rootNote - 12 })}>+</button>
          </span>
        </div>
        <div className="root-controls">
          <span>Transpose</span>
          <span className="root-chip" title="Transpose played notes by a semitone (moves the root the other way; the loop is unchanged)">
            <button type="button" aria-label="Transpose down semitone" disabled={settings.rootNote >= 127}
              onClick={() => onChange({ rootNote: settings.rootNote + 1 })}>−</button>
            <button type="button" aria-label="Transpose up semitone" disabled={settings.rootNote <= 0}
              onClick={() => onChange({ rootNote: settings.rootNote - 1 })}>+</button>
          </span>
        </div>
        <label>Voices
          <select aria-label="Polyphony" value={settings.polyphony} onChange={(event) => onChange({ polyphony: Number(event.target.value) })}>
            {voiceCounts.map((count) => <option key={count}>{count}</option>)}
          </select>
        </label>
        <label>Hold
          <select value={settings.hold} onChange={(event) => onChange({ hold: event.target.value as InstrumentSettings["hold"] })}>
            <option value="play-through">Play through</option>
            <option value="gate">Gate</option>
            <option value="loop">Loop held</option>
          </select>
        </label>
        <output aria-label="Last note" className="note-readout">
          {lastPiano && lastPiano.previousInput === last ? `Piano · ${notes[lastPiano.note]}`
            : last ? `${last.key ?? "MIDI"} · ${notes[last.note]}` : ""}
        </output>
      </div>
      <div className="instrument-keys" role="group" aria-label="Computer keyboard note map">
        {Array.from({ length: 25 }, (_, index) => {
          const note = 48 + index; // C3 to C5
          const key = instrumentKeys[note - 60];
          return <button type="button" key={index} aria-label={`Play ${notes[note]}`} title={`${key ? `${key} plays ` : ""}${notes[note]}${settings.rootNote === note ? " · Root note" : ""} · Alt-click or right-click to set root`}
            data-note={note} data-sharp={notes[note].includes("♯") || undefined} data-root={settings.rootNote === note || undefined}
            data-held={held.includes(note) || pianoHeld.includes(note) || undefined}
            onContextMenu={(event) => { event.preventDefault(); onChange({ rootNote: note }); }}
            onPointerDown={(event) => {
              if (event.altKey && event.button === 0) { event.preventDefault(); onChange({ rootNote: note }); return; }
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              play(note, event.pointerId);
            }}
            onPointerUp={(event) => stop(event.pointerId)}
            onPointerCancel={(event) => stop(event.pointerId)}
            onLostPointerCapture={(event) => stop(event.pointerId)}
            onKeyDown={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              if (!event.repeat) play(note, `key:${note}:${event.key}`);
            }}
            onKeyUp={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              stop(`key:${note}:${event.key}`);
            }}
            onBlur={() => { stop(`key:${note}: `); stop(`key:${note}:Enter`); }}
            onClick={(event) => { if (event.detail === 0) play(note); }}><kbd aria-hidden={!key || undefined}>{key ?? "\u00a0"}</kbd><span>{note % 12 === 0 ? notes[note] : "\u00a0"}</span></button>;
        })}
      </div>
      <section className="instrument-envelope" aria-label="Envelope and velocity">
        <EnvelopeControls settings={settings} onChange={onChange} extra={
          <CardKnob label="Velocity" title="Velocity sensitivity: how much note velocity changes loudness"
            min={0} max={1} step={0.01} fineStep={0.001} pageStep={0.1} exactValue
            value={settings.velocitySensitivity} resetValue={1}
            display={(value) => `${Math.round(value * 100)}%`}
            valueText={`Velocity sensitivity ${Math.round(settings.velocitySensitivity * 100)} percent`}
            onChange={(velocitySensitivity) => onChange({ velocitySensitivity })} />
        } />
      </section>
    </div>
  );
}
