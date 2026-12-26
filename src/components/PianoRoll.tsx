import { Fragment, useEffect, useRef, useState } from "react";
import {
  rollDivisions, snapRollStep, type PianoRollNote, type RollDivision,
} from "../audio/sequencer";
import { midiNoteName } from "../audio/noteInputFeedback";
import { keysBaseMax, keysBaseMin, octavePageStep } from "./keysOctave";

/**
 * Shared top-down piano roll (time falls down, pitch/pads left→right)
 * with FL-style note editing: drag empty space to draw (the last
 * length is remembered), drag a note body to move it, drag its
 * bottom edge to resize, right-click (or Alt-click) deletes, click
 * selects. The division selector (1/1 … 1/16) snaps starts/lengths
 * and splits the grid into those lengths.
 */
export default function PianoRoll({ label, notes, length, division, rackRoll, fixedPad, alignKeys, playing, currentStep,
  baseNote, onBaseNoteChange, onChange, onClear }: {
  label: string;
  notes: PianoRollNote[];
  length: number;
  division?: RollDivision;
  rackRoll?: boolean;
  /** One drum pad's own roll: proper pitch columns for just that
   * pad (C4 = pad as-is, other keys pitch it); notes stay that
   * pad's and can never move onto another pad. */
  fixedPad?: number;
  /** Sits directly above the card's piano keys: start on the keys'
   * leftmost C so every roll column lines up with the key below
   * it. With baseNote/onBaseNoteChange the page is shared with
   * those keys — Oct −/+ jumps roll and keys together by a whole
   * page (C3–C5 → C5–C7). */
  alignKeys?: boolean;
  /** Controlled leftmost column (the keys' page); uncontrolled rolls
   * keep their own. */
  baseNote?: number;
  onBaseNoteChange?: (base: number) => void;
  playing?: boolean;
  currentStep?: number;
  onChange: (notes: PianoRollNote[] | undefined, division?: RollDivision) => void;
  onClear: () => void;
}) {
  const div = division ?? 1;
  const padRoll = fixedPad !== undefined;
  const [ownBase, setOwnBase] = useState(() => {
    if (alignKeys) return 48; // C3, matching the keys below
    const seed = notes.length ? Math.min(...notes.map((note) => note.midi)) : rackRoll && !padRoll ? 36 : 60;
    return rackRoll && !padRoll
      ? 36 + Math.floor(Math.max(0, seed - 36) / 12) * 12
      // Start on a whole Oct page (C-1/C1/C3/C5/C7…) holding the
      // seed, so Oct −/+ page jumps land exactly and reverse.
      : Math.max(keysBaseMin, Math.min(keysBaseMax,
        Math.floor(seed / octavePageStep) * octavePageStep));
  });
  const base = baseNote ?? ownBase;
  const setBase = (update: (value: number) => number) => {
    if (onBaseNoteChange) onBaseNoteChange(update(base));
    else setOwnBase(update);
  };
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
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Long rolls (up to 256 steps = 6,400 cells) render a window of
  // rows around the scroll position, with spacers keeping the full
  // height, so editing stays responsive.
  const windowSize = 64;
  const [windowStart, setWindowStart] = useState(0);
  const renderStart = Math.min(windowStart, Math.max(0, length - windowSize));
  const renderEnd = Math.min(length, renderStart + windowSize);
  useEffect(() => {
    if (!playing || currentStep === undefined || length <= windowSize) return;
    const step = currentStep % length;
    if (step >= renderStart && step < renderEnd) return;
    const next = Math.max(0, Math.min(length - windowSize, step - 8));
    setWindowStart(next);
    if (scrollRef.current) scrollRef.current.scrollTop = next * 15;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, currentStep, length]);
  // Releasing outside the grid must end the drag, or the note
  // keeps following the next hover (FL ends edits on release).
  useEffect(() => {
    const end = () => { drag.current = undefined; };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => { window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end); };
  }, []);
  const midis = Array.from({ length: 25 }, (_, index) => base + index);
  // Cell lookups by step:pitch — a 256-step roll is 6,400 cells, so
  // scanning every note per cell would crawl.
  const starts = new Map(notes.map((note) => [`${note.step}:${note.midi}`, note]));
  const covering = new Map<string, PianoRollNote>();
  for (const note of notes)
    for (let step = note.step + 1; step < note.step + note.length; step++)
      covering.set(`${step}:${note.midi}`, note);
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
    // FL never stacks same-pitch notes: a note drawn/moved/resized
    // over another truncates the one underneath at its start (or
    // removes it when it starts inside), instead of double voices.
    const rest = latest.current.flatMap((note) => {
      if (note.step === from.step && note.midi === from.midi) return [];
      if (note.midi !== to.midi || (note.pad ?? fixedPad) !== (to.pad ?? fixedPad)) return [note];
      if (note.step >= to.step && note.step < to.step + to.length) return [];
      if (note.step < to.step && note.step + note.length > to.step)
        return [{ ...note, length: to.step - note.step }];
      return [note];
    });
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
          title={alignKeys ? "Previous page — roll columns and the keys below jump together (C3–C5 → C1–C3)"
            : rackRoll && !padRoll ? "Show earlier pads" : "Show the previous page of notes (C3–C5 → C1–C3)"}
          onClick={() => setBase((value) => rackRoll && !padRoll
            ? Math.max(36, value - 12)
            : Math.max(keysBaseMin, value - octavePageStep))}>{rackRoll && !padRoll ? "Pads −" : "Oct −"}</button>
        <span aria-label="Roll range">{rackRoll && !padRoll
          ? `Pad ${base - 35}–${base - 11}` : `${midiNoteName(base)}–${midiNoteName(base + 24)}`}</span>
        <button type="button" className="card-action" aria-label={rackRoll && !padRoll ? "Roll pads up" : "Roll octave up"}
          title={alignKeys ? "Next page — roll columns and the keys below jump together (C3–C5 → C5–C7)"
            : rackRoll && !padRoll ? "Show later pads" : "Show the next page of notes (C3–C5 → C5–C7)"}
          onClick={() => setBase((value) => rackRoll && !padRoll
            ? Math.min(103, value + 12)
            : Math.min(keysBaseMax, value + octavePageStep))}>{rackRoll && !padRoll ? "Pads +" : "Oct +"}</button>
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
      <div ref={scrollRef} className="piano-roll-scroll nowheel"
        onScroll={(event) => {
          if (length <= windowSize) return;
          const next = Math.max(0, Math.min(length - windowSize,
            Math.floor((event.currentTarget.scrollTop - 16) / 15) - 12));
          if (Math.abs(next - windowStart) >= 8) setWindowStart(next);
        }}>
        <div ref={gridRef} className="piano-roll-grid" role="group" aria-label={`Roll notes for ${label}`}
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
          {renderStart > 0 && <span aria-hidden="true"
            style={{ gridColumn: "1 / -1", height: renderStart * 15 }} />}
          {Array.from({ length: renderEnd - renderStart }, (_, at) => renderStart + at)
            .map((step) => (<Fragment key={step}>
            <span aria-hidden="true" className="piano-roll-stepnum">
              {step % div === 0 ? step + 1 : ""}
            </span>
            {midis.map((midi) => {
              const start = starts.get(`${step}:${midi}`);
              const covered = covering.get(`${step}:${midi}`);
              const end = start?.length === 1 ? start
                : covered && step === covered.step + covered.length - 1 ? covered : undefined;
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
                    const snapped = Math.min(length - 1, Math.floor(step / div) * div);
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
                      // Keep Delete inside the roll: React Flow would
                      // otherwise delete the selected card.
                      event.preventDefault(); event.stopPropagation();
                      setNotes(latest.current.filter((note) => note !== hit)); setSelected(null);
                    } else if (event.key.startsWith("Arrow")) {
                      event.preventDefault(); event.stopPropagation();
                      const dStep = event.key === "ArrowDown" ? div : event.key === "ArrowUp" ? -div : 0;
                      const dMidi = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                      if (event.shiftKey) {
                        const noteLength = Math.max(div, Math.min(length - hit.step, hit.length + dStep));
                        lastLength.current = noteLength;
                        replace(hit, { ...hit, length: noteLength });
                        requestAnimationFrame(() => gridRef.current
                          ?.querySelector<HTMLElement>(
                            `[data-roll-step="${hit.step}"][data-roll-midi="${hit.midi}"]`)
                          ?.focus());
                      } else {
                        const next = { ...hit,
                          step: Math.max(0, Math.min(length - hit.length, hit.step + dStep)),
                          midi: Math.max(rackRoll && !padRoll ? 36 : 0,
                            Math.min(127, hit.midi + dMidi)) };
                        replace(hit, next);
                        // Focus follows the note so repeated arrows
                        // keep moving it (the old cell is empty now).
                        requestAnimationFrame(() => gridRef.current
                          ?.querySelector<HTMLElement>(
                            `[data-roll-step="${next.step}"][data-roll-midi="${next.midi}"]`)
                          ?.focus());
                      }
                    }
                  }}
                  onClick={(event) => {
                    // Keyboard Enter/Space (detail 0) draws/selects.
                    if (event.detail !== 0) return;
                    const hit = start ?? covered;
                    if (hit) { setSelected({ step: hit.step, midi: hit.midi }); return; }
                    const snapped = Math.min(length - 1, Math.floor(step / div) * div);
                    replace({ step: snapped, midi },
                      { step: snapped, midi, length: Math.min(length - snapped, lastLength.current) });
                  }} />
              );
            })}
          </Fragment>))}
          {renderEnd < length && <span aria-hidden="true"
            style={{ gridColumn: "1 / -1", height: (length - renderEnd) * 15 }} />}
        </div>
      </div>
    </div>
  );
}
