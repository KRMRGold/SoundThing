import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { isAudioEngineRunning, resumeAudioEngine } from "../audio/engine";
import { instrumentRanges, maxTransposeSemitones, type InstrumentSettings } from "../audio/instrumentSettings";
import { instrumentKeys, midiNoteName, useNoteInputFeedback } from "../audio/noteInputFeedback";
import { applyModulatedVoice, canRetuneInstrument, openInstrumentBank, type InstrumentTarget } from "../audio/useInstrumentPlayer";
import CardKnob from "./CardKnob";
import EnvelopeControls, { EnvelopeSlider } from "./EnvelopeControls";

const notes = Array.from({ length: 128 }, (_, note) => midiNoteName(note));
const voiceCounts = Array.from({ length: instrumentRanges.polyphony[1] }, (_, index) => index + 1);

const pianoTapTime = 0.12;
type PianoPress = { note: number; release?: () => void };

export default function InstrumentControls({ target, onError, onChange, level, previewOnly = false, merged = false }: {
  previewOnly?: boolean;
  /** Merged sound card: Pitch/Level knobs live in the main knob row. */
  merged?: boolean;
  target: InstrumentTarget;
  onError: (message: string) => void;
  onChange: (changes: Partial<InstrumentSettings>) => void;
  level: ReactNode;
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
        <label>Root note
          <select aria-label="Root note" aria-description="This note plays the sample at its original pitch when Pitch is set to zero."
            title="This note plays the sample at its original pitch when Pitch is set to zero" value={settings.rootNote}
            onChange={(event) => onChange({ rootNote: Number(event.target.value) })}>
            {notes.map((name, note) => <option key={note} value={note}>{name}</option>)}
          </select>
        </label>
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
        <span className="instrument-midi" title="MIDI input plays this instrument when armed">MIDI</span>
      </div>
      <div className="instrument-keys" role="group" aria-label="Computer keyboard note map">
        {instrumentKeys.map((key, index) => {
          const note = 60 + index;
          return <button type="button" key={index} aria-label={`Play ${notes[note]}`} title={`${key ? `${key} plays ` : ""}${notes[note]}${settings.rootNote === note ? " · Root note" : ""}`}
            data-note={note} data-sharp={notes[note].includes("♯") || undefined} data-root={settings.rootNote === note || undefined}
            data-held={held.includes(note) || pianoHeld.includes(note) || undefined}
            onPointerDown={(event) => {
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
            onClick={(event) => { if (event.detail === 0) play(note); }}><kbd aria-hidden={!key || undefined}>{key ?? "\u00a0"}</kbd><span>{notes[note]}</span></button>;
        })}
      </div>
      <div className="card-performance">
        <output aria-label="Last note" className="note-readout">
          {lastPiano && lastPiano.previousInput === last ? `Piano · ${notes[lastPiano.note]}`
            : last ? `${last.key ?? "MIDI"} · ${notes[last.note]}` : `${notes[settings.rootNote]} · Root note`}
        </output>
        {!merged && <CardKnob label="Pitch" resetValue={0} min={-maxTransposeSemitones} max={maxTransposeSemitones} step={1} value={settings.tune ?? 0}
          display={(value) => `${value > 0 ? "+" : ""}${value} st`} valueText={`${settings.tune ?? 0} semitones`}
          onChange={(tune) => onChange({ tune })} />}
        {!merged && level}
        <CardKnob label="Gate" resetValue={100} min={5} max={100} step={1} value={settings.gateLength ?? 100}
          display={(value) => `${Math.round(value)}%`} valueText={`${settings.gateLength ?? 100}% gate length`}
          onChange={(gateLength) => onChange({ gateLength })} />
      </div>
      <section className="instrument-envelope" aria-label="Envelope and velocity">
        <EnvelopeControls settings={settings} onChange={onChange} />
        <EnvelopeSlider label="Velocity sensitivity" percent max={1} value={settings.velocitySensitivity}
          onChange={(velocitySensitivity) => onChange({ velocitySensitivity })} />
      </section>
    </div>
  );
}
