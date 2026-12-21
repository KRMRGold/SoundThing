import { useState } from "react";
import { midiNoteName } from "../audio/noteInputFeedback";

const notes = Array.from({ length: 128 }, (_, note) => midiNoteName(note));

// Shared keyboard-card header: Root chip (double-click to choose any
// note), Octave and Transpose. `invert` is for sample instruments,
// where raising played pitch means lowering the root reference; for
// synth/resonator the caller shifts a transpose offset instead, so
// + always raises pitch either way.
export default function RootHeader({ rootNote, transpose = 0, invert = false, onRoot, onTranspose }: {
  rootNote: number;
  transpose?: number;
  invert?: boolean;
  onRoot: (note: number) => void;
  onTranspose: (semitones: number) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const shift = (semitones: number) => onTranspose(transpose + semitones);
  return <>
    <div className="root-controls">
      <span>Root</span>
      <span className="root-chip" title="Root note. Double-click to choose; scroll to step semitones; Alt-click or right-click a key to set it."
          onWheel={(event) => onRoot(Math.max(0, Math.min(127, rootNote + (event.deltaY < 0 ? 1 : -1))))}>
          <button type="button" aria-label="Root note down semitone" disabled={rootNote <= 0}
            onClick={() => onRoot(rootNote - 1)}>−</button>
          <span className="root-note-value">
            <output aria-label="Root note" onDoubleClick={() => setChoosing(true)}>{notes[rootNote]}</output>
            {choosing && <select className="root-note-picker" aria-label="Choose root note" autoFocus value={rootNote}
              onChange={(event) => { onRoot(Number(event.target.value)); setChoosing(false); }}
              onKeyDown={(event) => { if (event.key === "Escape") setChoosing(false); }}
              onBlur={() => setChoosing(false)}>
              {notes.map((name, note) => <option key={note} value={note}>{name}</option>)}
            </select>}
          </span>
          <button type="button" aria-label="Root note up semitone" disabled={rootNote >= 127}
            onClick={() => onRoot(rootNote + 1)}>+</button>
        </span>
    </div>
    <div className="root-controls">
      <span>Octave</span>
      <span className="root-chip" title="Octave: + raises played pitch an octave, − lowers it">
        <button type="button" aria-label="Octave down" onClick={() => shift(-12)}>−</button>
        <button type="button" aria-label="Octave up" onClick={() => shift(12)}>+</button>
      </span>
    </div>
    <div className="root-controls">
      <span>Transpose{transpose && !invert ? ` ${transpose > 0 ? "+" : ""}${transpose}` : ""}</span>
      <span className="root-chip" title="Transpose: + raises played pitch a semitone, − lowers it">
        <button type="button" aria-label="Transpose down semitone" onClick={() => shift(-1)}>−</button>
        <button type="button" aria-label="Transpose up semitone" onClick={() => shift(1)}>+</button>
      </span>
    </div>
  </>;
}
