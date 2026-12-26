import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ensureAudioSource, getDecodedAudio, isAudioEngineRunning, resumeAudioEngine } from "../audio/engine";
import { instrumentRanges, type InstrumentSettings } from "../audio/instrumentSettings";
import { instrumentKeys, midiNoteName, useNoteInputFeedback } from "../audio/noteInputFeedback";
import { applyModulatedVoice, canRetuneInstrument, openInstrumentBank, type InstrumentTarget } from "../audio/useInstrumentPlayer";
import EnvelopeControls from "./EnvelopeControls";
import CardKnob from "./CardKnob";
import RootHeader from "./RootHeader";
import { clampKeysBase, keysBaseDefault, keysBaseMax, keysBaseMin, keysOctaveContext, octavePageStep } from "./keysOctave";

const notes = Array.from({ length: 128 }, (_, note) => midiNoteName(note));
const voiceCounts = Array.from({ length: instrumentRanges.polyphony[1] }, (_, index) => index + 1);

const pianoTapTime = 0.12;
type PianoPress = { note: number; release?: () => void };

export default function InstrumentControls({ target, onError, onChange, onNoteWire, onPlayed, previewOnly = false, children }: {
  // Rendered between the envelope and the piano keys, so a sample card
  // can put its Sequence/Roll directly above the keys at its bottom:
  // pressing Roll opens the roll upward out of the keys, FL-style.
  children?: ReactNode;
  previewOnly?: boolean;
  target: InstrumentTarget;
  onError: (message: string) => void;
  onChange: (changes: Partial<InstrumentSettings>) => void;
  // Piano presses also play this card's note-wire targets (Synth etc.).
  onNoteWire?: (note: number, on: boolean) => void;
  // Retrospective event capture: a piano press that actually sounds.
  onPlayed?: (note: number) => void;
}) {
  const settings = target.instrument;
  const { last, held } = useNoteInputFeedback(target.id);
  const bank = useRef<ReturnType<typeof openInstrumentBank> | null>(null);
  const current = useRef(target);
  const revision = useRef(0);
  const presses = useRef(new Map<number | string, PianoPress>());
  const noteWire = useRef(onNoteWire);
  noteWire.current = onNoteWire;
  const [pianoHeld, setPianoHeld] = useState<readonly number[]>([]);
  // Octave page shared with the roll above the keys: Oct −/+ jumps
  // keys and roll columns a whole page (C3–C5 → C5–C7).
  const [keysBase, setKeysBase] = useState(keysBaseDefault);
  const shiftKeys = (semitones: number) =>
    setKeysBase((value) => clampKeysBase(value + semitones));
  const [lastPiano, setLastPiano] = useState<{ note: number; previousInput: typeof last }>();

  useLayoutEffect(() => {
    if (canRetuneInstrument(current.current, target)) {
      if (current.current.instrument.tune !== settings.tune) bank.current?.setTuning(settings.tune ?? 0);
      if ((current.current.tempoRate ?? 1) !== (target.tempoRate ?? 1)) bank.current?.setTempoRate(target.tempoRate ?? 1);
    } else {
      revision.current += 1;
      bank.current?.dispose();
      bank.current = null;
      for (const press of presses.current.values()) noteWire.current?.(press.note, false);
      presses.current.clear();
      setPianoHeld([]);
    }
    current.current = target;
  }, [settings.tune, target]);

  useEffect(() => {
    function releaseAll() {
      revision.current += 1;
      for (const press of presses.current.values()) noteWire.current?.(press.note, false);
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
      for (const press of presses.current.values()) noteWire.current?.(press.note, false);
      presses.current.clear();
    };
  }, []);

  function stop(key: number | string) {
    const press = presses.current.get(key);
    if (!press) return;
    presses.current.delete(key);
    setPianoHeld([...presses.current.values()].map(({ note }) => note));
    noteWire.current?.(press.note, false);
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
    onPlayed?.(note);
    noteWire.current?.(note, true);
    if (key === undefined)
      window.setTimeout(() => noteWire.current?.(note, false), pianoTapTime * 1000);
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
    const sourceIds = [current.current.sourceId,
      ...(current.current.multisample ?? []).map((zone) => zone.sourceId)];
    if (isAudioEngineRunning() && sourceIds.every((sourceId) => getDecodedAudio(sourceId))) start();
    else void Promise.all([resumeAudioEngine(),
      ...sourceIds.map((sourceId) => ensureAudioSource(sourceId).catch(() => undefined))]).then(start, () => {
      if (revision.current !== startedUnder) return;
      if (key !== undefined) stop(key);
      onError("The browser could not start audio.");
    });
  }

  return (
    <div className="instrument-controls nodrag nopan nowheel">
      <div className="instrument-options">
        <RootHeader rootNote={settings.rootNote} invert
          onRoot={(rootNote) => onChange({ rootNote })}
          onTranspose={(semitones) => onChange({ rootNote: Math.max(0, Math.min(127, settings.rootNote - semitones)) })} />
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
        <span className="keys-octave" role="group" aria-label="Piano keys octave">
          <button type="button" className="card-action" aria-label="Keys octave down"
            title="Previous page for the keys (and the roll above them): C3–C5 → C1–C3"
            disabled={keysBase <= keysBaseMin} onClick={() => shiftKeys(-octavePageStep)}>Oct −</button>
          <span aria-label="Keys range">{notes[keysBase]}–{notes[keysBase + 24]}</span>
          <button type="button" className="card-action" aria-label="Keys octave up"
            title="Next page for the keys (and the roll above them): C3–C5 → C5–C7"
            disabled={keysBase >= keysBaseMax} onClick={() => shiftKeys(octavePageStep)}>Oct +</button>
        </span>
        <output aria-label="Last note" className="note-readout">
          {lastPiano && lastPiano.previousInput === last ? `Piano · ${notes[lastPiano.note]}`
            : last ? `${last.key ?? "MIDI"} · ${notes[last.note]}` : ""}
        </output>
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
      <keysOctaveContext.Provider value={{ base: keysBase, shift: shiftKeys }}>
        {children}
      </keysOctaveContext.Provider>
      <div className="instrument-keys" role="group"
        aria-label={`Piano keys ${notes[keysBase]} to ${notes[keysBase + 24]}`}>
        {Array.from({ length: 25 }, (_, index) => {
          const note = keysBase + index; // one page: C3–C5, then C5–C7…
          const key = instrumentKeys[index - 12];
          return <button type="button" key={index} aria-label={`Play ${notes[note]}`} title={`${key ? `${key} plays ` : ""}${notes[note]}${settings.rootNote === note ? " · Root note" : ""} · Alt-click or right-click to set root`}
            data-note={note} data-sharp={notes[note].includes("♯") || undefined} data-root={settings.rootNote === note || undefined}
            data-zone={target.multisample?.some((zone) => note >= zone.lowNote && note <= zone.highNote) || undefined}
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
    </div>
  );
}
