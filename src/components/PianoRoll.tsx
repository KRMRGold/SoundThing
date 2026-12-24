import { Fragment, useRef, useState } from "react";
import {
  rollDivisions, snapRollStep, type PianoRollNote, type RollDivision,
} from "../audio/sequencer";
import { midiNoteName } from "../audio/noteInputFeedback";

/**
 * Shared top-down piano roll (time falls down, pitch/pads left→right)
 * with FL-style note editing: drag empty space to draw (the last
 * length is remembered), drag a note body to move it, drag its
 * bottom edge to resize, right-click (or Alt-click) deletes, click
 * selects. The division selector (1/1 … 1/16) snaps starts/lengths
 * and splits the grid into those lengths.
 */
export default function PianoRoll({ label, notes, length, division, rackRoll, fixedPad, alignKeys, playing, currentStep,
  onChange, onClear }: {
  label: string;
  notes: PianoRollNote[];
  length: number;
  division?: RollDivision;
  rackRoll?: boolean;
  /** One drum pad's own roll: proper pitch columns for just that
   * pad (C4 = pad as-is, other keys pitch it); notes stay that
   * pad's and can never move onto another pad. */
  fixedPad?: number;
  /** Sits directly above the card's piano keys (C3–C5): start on
   * C3 so every roll column lines up with the key below it. Oct
   * −/+ still reaches notes outside the keys. */
  alignKeys?: boolean;
  playing?: boolean;
  currentStep?: number;
  onChange: (notes: PianoRollNote[] | undefined, division?: RollDivision) => void;
  onClear: () => void;
}) {
  const div = division ?? 1;
  const padRoll = fixedPad !== undefined;
  const [base, setBase] = useState(() => {
    if (alignKeys) return 48; // C3, matching the keys below
    const seed = notes.length ? Math.min(...notes.map((note) => note.midi)) : rackRoll && !padRoll ? 36 : 60;
    return rackRoll && !padRoll
      ? 36 + Math.floor(Math.max(0, seed - 36) / 12) * 12
      : Math.max(12, Math.min(96, Math.floor(seed / 12) * 12 - 12));
  });
  const [selected, setSelected] = useState<{ step: number; midi: number } | null>(null);
  const lastLength = useRef(notes[0]?.length ?? div);
  const drag = useRef<{
    kind: "draw" | "move" | "resize";
    /** Identity of the note being edited (its start before this move). */
    step: number; midi: number;
    /** Grab offset inside the note, in steps / columns. */
    grabStep: number; grabMidi: number;
    length: number; velocity?: number;
  } | undefined>(undefined);
  const latest = useRef(notes);
  latest.current = notes;
  const midis = Array.from({ length: 25 }, (_, index) => base + index);
  const columnLabel = (midi: number) => rackRoll && !padRoll ? `Pad ${midi - 35}` : midiNoteName(midi);
  const withPad = (note: PianoRollNote): PianoRollNote =>
    padRoll ? { ...note, pad: fixedPad } : note;
  const selectedNote = selected
    ? notes.find((note) => note.step === selected.step && note.midi === selected.midi) : undefined;
  const setNotes = (next: PianoRollNote[]) => { latest.current = next; onChange(next, division); };
  const dragTo = (step: number, midi: number) => {
    const active = drag.current;
    if (!active) return;
    if (active.kind === "draw" || active.kind === "resize") {
      if (midi !== active.midi) return;
      const raw = step - active.step + 1;
      const noteLength = Math.max(div, Math.min(length - active.step,
        Math.ceil(raw / div) * div));
      if (noteLength === active.length) return;
      active.length = noteLength;
      lastLength.current = noteLength;
      replace(active, { step: active.step, midi: active.midi, length: noteLength,
        ...(active.velocity !== undefined && { velocity: active.velocity }) });
      return;
    }
    const nextStep = Math.max(0, Math.min(length - active.length,
      snapRollStep(step - active.grabStep, div)));
    const nextMidi = Math.max(rackRoll && !padRoll ? 36 : 0,
      Math.min(127, midi - active.grabMidi));
    if (nextStep === active.step && nextMidi === active.midi) return;
    const from = { step: active.step, midi: active.midi };
    active.step = nextStep; active.midi = nextMidi;
    replace(from, { step: nextStep, midi: nextMidi, length: active.length,
      ...(active.velocity !== undefined && { velocity: active.velocity }) });
  };
  const replace = (from: { step: number; midi: number }, to: PianoRollNote) => {
    const rest = latest.current.filter((note) =>
      !(note.step === from.step && note.midi === from.midi)
      && !(note.step === to.step && note.midi === to.midi));
    setNotes([...rest, withPad(to)]);
    setSelected({ step: to.step, midi: to.midi });
  };

  return (
    <div className="piano-roll" aria-label={`Piano roll editor for ${label}`}
      onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}>
      <div className="piano-roll-tools">
        <span>{padRoll ? `Pad ${fixedPad! + 1} roll · time ↓ · pitch → · C4 = pad`
          : `Roll · time ↓ · ${rackRoll ? "pads" : "pitch"} →`}</span>
        <span className="piano-roll-divisions" role="group" aria-label="Roll division">
          {rollDivisions.map((entry) => (
            <button key={entry.steps} type="button" className="card-action"
              aria-label={`Roll division ${entry.label}`} aria-pressed={div === entry.steps}
              title={`Snap and grid-split notes by ${entry.label}`}
              onClick={() => onChange(notes, entry.steps)}>{entry.label}</button>
          ))}
        </span>
        <button type="button" className="card-action" aria-label={rackRoll && !padRoll ? "Roll pads down" : "Roll octave down"}
          onClick={() => setBase((value) => Math.max(rackRoll && !padRoll ? 36 : 12, value - 12))}>{rackRoll && !padRoll ? "Pads −" : "Oct −"}</button>
        <button type="button" className="card-action" aria-label={rackRoll && !padRoll ? "Roll pads up" : "Roll octave up"}
          onClick={() => setBase((value) => Math.min(rackRoll && !padRoll ? 103 : 96, value + 12))}>{rackRoll && !padRoll ? "Pads +" : "Oct +"}</button>
        <label>Len
          <input type="number" min={1} max={length} step={div} disabled={!selectedNote}
            aria-label="Selected roll note length"
            value={selectedNote?.length ?? lastLength.current}
            onChange={(event) => {
              const next = Math.max(1, Math.min(length - (selectedNote?.step ?? 0),
                Math.round(event.currentTarget.valueAsNumber || 1)));
              lastLength.current = next;
              if (selectedNote) replace(selectedNote, { ...selectedNote, length: next });
            }} />
        </label>
        <label>Vel
          <input type="range" min={5} max={100} step={5} disabled={!selectedNote}
            aria-label="Selected roll note velocity"
            value={Math.round((selectedNote?.velocity ?? 1) * 100)}
            onChange={(event) => selectedNote && replace(selectedNote,
              { ...selectedNote, velocity: Number(event.currentTarget.value) / 100 })} />
        </label>
        <button type="button" className="card-action" aria-label="Clear roll notes"
          title="Clear every note — the steps clear with it (same pattern)"
          onClick={onClear}>Clear</button>
      </div>
      <div className="piano-roll-scroll nowheel">
        <div className="piano-roll-grid" role="group" aria-label={`Roll notes for ${label}`}
          onPointerMove={(event) => {
            if (!drag.current || !(event.buttons & 1)) return;
            const cell = (event.target as Element).closest<HTMLElement>("[data-roll-step]");
            if (cell) dragTo(Number(cell.dataset.rollStep), Number(cell.dataset.rollMidi));
          }}
          onPointerUp={() => { drag.current = undefined; }}>
          <span className="piano-roll-corner" />
          {midis.map((midi) => (
            <span key={midi} aria-hidden="true"
              className={`piano-roll-key${(padRoll || !rackRoll) && [1, 3, 6, 8, 10].includes(midi % 12) ? " piano-roll-black" : ""}${(padRoll || !rackRoll) && midi % 12 === 0 ? " piano-roll-c" : ""}${padRoll && midi === 60 ? " piano-roll-root" : ""}`}>
              {rackRoll && !padRoll ? ((midi - 36) % 4 === 0 ? midi - 35 : "") : midi % 12 === 0 ? midiNoteName(midi) : ""}
            </span>
          ))}
          {Array.from({ length }, (_, step) => (<Fragment key={step}>
            <span aria-hidden="true" className="piano-roll-stepnum">
              {step % div === 0 ? step + 1 : ""}
            </span>
            {midis.map((midi) => {
              const start = notes.find((note) => note.step === step && note.midi === midi);
              const covered = notes.find((note) => note.midi === midi
                && step > note.step && step < note.step + note.length);
              const end = notes.find((note) => note.midi === midi
                && step === note.step + note.length - 1);
              const isSelected = Boolean((start ?? covered) && selected
                && (start ?? covered)!.step === selected.step && midi === selected.midi);
              return (
                <button key={`${step}-${midi}`} type="button" data-roll-step={step} data-roll-midi={midi}
                  className={`piano-roll-cell${(padRoll || !rackRoll) && [1, 3, 6, 8, 10].includes(midi % 12) ? " piano-roll-black" : ""}${padRoll && midi === 60 ? " piano-roll-root" : ""}${step % 16 === 0 && step > 0 ? " piano-roll-bar" : step % div === 0 ? " piano-roll-beat" : ""}${start ? " piano-roll-note" : covered ? " piano-roll-held" : ""}${end ? " piano-roll-end" : ""}${isSelected ? " piano-roll-selected" : ""}${playing && currentStep !== undefined && currentStep % length === step ? " piano-roll-current" : ""}`}
                  aria-label={`${label} roll step ${step + 1} ${columnLabel(midi)}`}
                  aria-pressed={Boolean(start)}
                  title={`${columnLabel(midi)} · step ${step + 1}${start
                    ? ` · ${start.length} steps · drag moves, drag bottom edge resizes, right-click deletes`
                    : covered ? ` · held from step ${covered.step + 1} · drag moves, bottom edge resizes`
                    : ` · click draws a ${lastLength.current}-step note, drag lengthens`}`}
                  onContextMenu={(event) => {
                    event.preventDefault(); event.stopPropagation();
                    const hit = start ?? covered;
                    if (hit) { setNotes(latest.current.filter((note) => note !== hit)); setSelected(null); }
                  }}
                  onPointerDown={(event) => {
                    const hit = start ?? covered;
                    if (event.button === 2) {
                      if (hit) { setNotes(latest.current.filter((note) => note !== hit)); setSelected(null); }
                      return;
                    }
                    if (event.button !== 0) return;
                    if (event.altKey && hit) {
                      setNotes(latest.current.filter((note) => note !== hit)); setSelected(null); return;
                    }
                    const rect = event.currentTarget.getBoundingClientRect();
                    const nearEnd = Boolean(end) && event.clientY > rect.bottom - 6;
                    if (hit) {
                      drag.current = {
                        kind: nearEnd ? "resize" : "move",
                        step: hit.step, midi: hit.midi,
                        grabStep: step - hit.step, grabMidi: midi - hit.midi,
                        length: hit.length, velocity: hit.velocity,
                      };
                      setSelected({ step: hit.step, midi: hit.midi });
                      lastLength.current = hit.length;
                      return;
                    }
                    const snapped = Math.min(length - 1, snapRollStep(step, div));
                    const noteLength = Math.max(div, Math.min(length - snapped, lastLength.current));
                    drag.current = { kind: "draw", step: snapped, midi, grabStep: 0, grabMidi: 0, length: noteLength };
                    replace({ step: snapped, midi }, { step: snapped, midi, length: noteLength });
                  }}
                  onPointerEnter={(event) => {
                    if (event.buttons & 2) {
                      const hit = start ?? covered;
                      if (hit) { setNotes(latest.current.filter((note) => note !== hit)); setSelected(null); }
                    } else if (event.buttons & 1) dragTo(step, midi);
                  }}
                  onPointerUp={() => { drag.current = undefined; }}
                  onKeyDown={(event) => {
                    const hit = start ?? covered;
                    if (!hit) return;
                    if (event.key === "Delete" || event.key === "Backspace") {
                      event.preventDefault();
                      setNotes(latest.current.filter((note) => note !== hit)); setSelected(null);
                    } else if (event.key.startsWith("Arrow")) {
                      event.preventDefault();
                      const dStep = event.key === "ArrowDown" ? div : event.key === "ArrowUp" ? -div : 0;
                      const dMidi = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                      if (event.shiftKey) {
                        const noteLength = Math.max(div, Math.min(length - hit.step, hit.length + dStep));
                        lastLength.current = noteLength;
                        replace(hit, { ...hit, length: noteLength });
                      } else {
                        replace(hit, { ...hit,
                          step: Math.max(0, Math.min(length - hit.length, hit.step + dStep)),
                          midi: Math.max(rackRoll && !padRoll ? 36 : 0,
                            Math.min(127, hit.midi + dMidi)) });
                      }
                    }
                  }}
                  onClick={(event) => {
                    // Keyboard Enter/Space (detail 0) draws/selects.
                    if (event.detail !== 0) return;
                    const hit = start ?? covered;
                    if (hit) { setSelected({ step: hit.step, midi: hit.midi }); return; }
                    const snapped = Math.min(length - 1, snapRollStep(step, div));
                    replace({ step: snapped, midi },
                      { step: snapped, midi, length: Math.min(length - snapped, lastLength.current) });
                  }} />
              );
            })}
          </Fragment>))}
        </div>
      </div>
    </div>
  );
}
