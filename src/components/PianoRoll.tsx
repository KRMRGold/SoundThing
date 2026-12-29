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
  baseNote, onBaseNoteChange, onChange, onClear, onAudition }: {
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
  /** Hear a note as it is drawn / moved to a new pitch (FL-style). */
  onAudition?: (midi: number, velocity: number) => void;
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
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(new Set());
  const keyOf = (note: { step: number; midi: number }) => `${note.step}:${note.midi}`;
  const setSelected = (note: { step: number; midi: number } | null) =>
    setSelectedKeys(note ? new Set([keyOf(note)]) : new Set());
  const lastLength = useRef(notes[0]?.length ?? div);
  const drag = useRef<{
    kind: "draw" | "move" | "resize" | "group" | "duplicate" | "select";
    step: number; midi: number;
    grabStep: number; grabMidi: number;
    length: number; velocity?: number;
    /** Group/duplicate: notes as they were when the drag began. */
    group?: PianoRollNote[];
    /** Select: rectangle start. */
    fromStep?: number; fromMidi?: number;
  } | undefined>(undefined);
  const lastAudition = useRef<{ midi: number; at: number }>({ midi: -1, at: 0 });
  const auditionTimer = useRef<number | undefined>(undefined);
  const audition = (midi: number, velocity = 1, settle = false) => {
    const now = performance.now();
    if (!settle && lastAudition.current.midi === midi && now - lastAudition.current.at < 120) return;
    lastAudition.current = { midi, at: now };
    window.clearTimeout(auditionTimer.current);
    // Dragging across pitches: hear where it lands, not every
    // column crossed on the way.
    if (settle) auditionTimer.current = window.setTimeout(() => onAudition?.(midi, velocity), 90);
    else onAudition?.(midi, velocity);
  };
  const latest = useRef(notes);
  latest.current = notes;
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Long rolls (up to 256 steps = 6,400 cells) render a window of
  // rows around the scroll position, with spacers keeping the full
  // height, so editing stays responsive.
  const windowSize = 64;
  const [windowStart, setWindowStart] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const velDrag = useRef<{ step: number; startVelocity: number; group: PianoRollNote[] } | undefined>(undefined);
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
  const selectedNotes = notes.filter((note) => selectedKeys.has(keyOf(note)));
  const selectedNote = selectedNotes[selectedNotes.length - 1];
  const setNotes = (next: PianoRollNote[]) => { latest.current = next; onChange(next, division); };
  const dragTo = (step: number, midi: number) => {
    const active = drag.current;
    if (!active) return;
    if (active.kind === "select") {
      const loStep = Math.min(active.fromStep!, step), hiStep = Math.max(active.fromStep!, step);
      const loMidi = Math.min(active.fromMidi!, midi), hiMidi = Math.max(active.fromMidi!, midi);
      setSelectedKeys(new Set(latest.current
        .filter((note) => note.step <= hiStep && note.step + note.length - 1 >= loStep
          && note.midi >= loMidi && note.midi <= hiMidi)
        .map(keyOf)));
      return;
    }
    if (active.kind === "group" || active.kind === "duplicate") {
      const group = active.group!;
      let dStep = snapRollStep(step - active.grabStep, div) - active.step;
      let dMidi = midi - active.grabMidi - active.midi;
      dStep = Math.max(-Math.min(...group.map((n) => n.step)),
        Math.min(length - Math.max(...group.map((n) => n.step + n.length)), dStep));
      const minMidi = rackRoll && !padRoll ? 36 : 0;
      dMidi = Math.max(minMidi - Math.min(...group.map((n) => n.midi)),
        Math.min(127 - Math.max(...group.map((n) => n.midi)), dMidi));
      if (dStep === 0 && dMidi === 0 && active.kind === "group") return;
      const shifted = group.map((note) => withPad({ ...note,
        step: note.step + dStep, midi: note.midi + dMidi }));
      const groupKeys = new Set(group.map(keyOf));
      const baseNotes = active.kind === "duplicate"
        ? latest.current.filter((note) => !shifted.some((s2) =>
            s2.step === note.step && s2.midi === note.midi && !groupKeys.has(keyOf(note))))
        : latest.current.filter((note) => !groupKeys.has(keyOf(note)));
      // Truncate same-pitch notes the shifted group lands on.
      const rest = baseNotes.flatMap((note) => {
        let out: PianoRollNote | undefined = note;
        for (const to of shifted) {
          if (!out || out.midi !== to.midi) continue;
          if (out.step >= to.step && out.step < to.step + to.length) out = undefined;
          else if (out.step < to.step && out.step + out.length > to.step)
            out = { ...out, length: to.step - out.step };
        }
        return out ? [out] : [];
      });
      setNotes([...rest, ...shifted]);
      setSelectedKeys(new Set(shifted.map(keyOf)));
      if (dMidi !== 0) audition(active.midi + dMidi, active.velocity ?? 1, true);
      return;
    }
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
    if (nextMidi !== from.midi) audition(nextMidi, active.velocity ?? 1, true);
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
      onPointerDownCapture={(event) => {
        // React Flow's shift-selection would swallow this before
        // the cell sees it; toggle roll selection in capture phase.
        if (!event.shiftKey || event.button !== 0) return;
        const cell = (event.target as Element).closest<HTMLElement>("[data-roll-step]");
        if (!cell) return;
        const step = Number(cell.dataset.rollStep), midi = Number(cell.dataset.rollMidi);
        const hit = latest.current.find((note) => note.midi === midi
          && step >= note.step && step < note.step + note.length);
        if (!hit) return;
        event.preventDefault(); event.stopPropagation();
        setSelectedKeys((keys) => {
          const next = new Set(keys);
          if (next.has(keyOf(hit))) next.delete(keyOf(hit)); else next.add(keyOf(hit));
          return next;
        });
      }}
      onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}>
      <div className="piano-roll-tools">
        <span>{padRoll ? `Pad ${fixedPad! + 1} roll · time ↓ · pitch → · C4 = pad`
          : `Roll · time ↓ · ${rackRoll ? "pads" : "pitch"} → · Shift-click selects, Ctrl-drag copies`}</span>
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
            onChange={(event) => {
              const velocity = Number(event.currentTarget.value) / 100;
              const keys = new Set(selectedNotes.map(keyOf));
              setNotes(latest.current.map((note) =>
                keys.has(keyOf(note)) ? { ...note, velocity } : note));
            }} />
        </label>
        <button type="button" className="card-action" aria-label="Clear roll notes"
          title="Clear every note — the steps clear with it (same pattern)"
          onClick={onClear}>Clear</button>
      </div>
      <div className="piano-roll-body">
      <div ref={scrollRef} className="piano-roll-scroll nowheel"
        onScroll={(event) => {
          setScrollTop(event.currentTarget.scrollTop);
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
              const isSelected = Boolean((start ?? covered)
                && selectedKeys.has(keyOf(start ?? covered!)));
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
                    event.stopPropagation();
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
                    const nearEnd = Boolean(end) && event.clientY > rect.bottom - Math.min(6, rect.height / 3);
                    if (hit && event.shiftKey && !nearEnd) {
                      // Shift-click toggles a note in/out of the selection.
                      setSelectedKeys((keys) => {
                        const next = new Set(keys);
                        if (next.has(keyOf(hit))) next.delete(keyOf(hit)); else next.add(keyOf(hit));
                        return next;
                      });
                      return;
                    }
                    if (hit) {
                      const inSelection = selectedKeys.has(keyOf(hit)) && selectedNotes.length > 1;
                      const group = inSelection ? selectedNotes : [hit];
                      if (event.ctrlKey || event.metaKey) {
                        drag.current = { kind: "duplicate", step: hit.step, midi: hit.midi,
                          grabStep: step - hit.step, grabMidi: midi - hit.midi,
                          length: hit.length, velocity: hit.velocity, group };
                        setSelectedKeys(new Set(group.map(keyOf)));
                      } else if (inSelection && !nearEnd) {
                        drag.current = { kind: "group", step: hit.step, midi: hit.midi,
                          grabStep: step - hit.step, grabMidi: midi - hit.midi,
                          length: hit.length, velocity: hit.velocity, group };
                      } else {
                        drag.current = {
                          kind: nearEnd ? "resize" : "move",
                          step: hit.step, midi: hit.midi,
                          grabStep: step - hit.step, grabMidi: midi - hit.midi,
                          length: hit.length, velocity: hit.velocity,
                        };
                        setSelected({ step: hit.step, midi: hit.midi });
                      }
                      lastLength.current = hit.length;
                      return;
                    }
                    if (event.shiftKey) {
                      drag.current = { kind: "select", step, midi, grabStep: 0, grabMidi: 0,
                        length: 1, fromStep: step, fromMidi: midi };
                      setSelectedKeys(new Set());
                      return;
                    }
                    const snapped = Math.min(length - 1, Math.floor(step / div) * div);
                    const noteLength = Math.max(div, Math.min(length - snapped, lastLength.current));
                    drag.current = { kind: "draw", step: snapped, midi, grabStep: 0, grabMidi: 0, length: noteLength };
                    replace({ step: snapped, midi }, { step: snapped, midi, length: noteLength });
                    audition(midi, 1);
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
                      const keys = selectedKeys.has(keyOf(hit)) && selectedNotes.length > 1
                        ? new Set(selectedNotes.map(keyOf)) : new Set([keyOf(hit)]);
                      setNotes(latest.current.filter((note) => !keys.has(keyOf(note))));
                      setSelected(null);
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
                        if (next.midi !== hit.midi) audition(next.midi, hit.velocity ?? 1);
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
                    audition(midi, 1);
                  }} />
              );
            })}
          </Fragment>))}
          {renderEnd < length && <span aria-hidden="true"
            style={{ gridColumn: "1 / -1", height: (length - renderEnd) * 15 }} />}
        </div>
      </div>
      <div className="piano-roll-velocity nowheel" aria-label={`Velocity lane for ${label}`}
        title="Velocity: drag a bar sideways — selected notes move together">
        <span className="piano-roll-velocity-head">Vel</span>
        <div className="piano-roll-velocity-rows"
          style={{ transform: `translateY(${-scrollTop}px)` }}>
          <span aria-hidden="true" style={{ height: 16 }} />
          {Array.from({ length }, (_, step) => {
            const atStep = notes.filter((note) => note.step === step);
            const note = atStep.find((entry) => selectedKeys.has(keyOf(entry))) ?? atStep[0];
            const velocity = note?.velocity ?? 1;
            const setVelocity = (ratio: number) => {
              if (!note) return;
              const next = Math.max(0.05, Math.min(1, ratio));
              const delta = next - (velDrag.current?.startVelocity ?? velocity);
              const group = velDrag.current?.group
                ?? (selectedKeys.has(keyOf(note)) && selectedNotes.length > 1
                  ? selectedNotes : [note]);
              const keys = new Map(group.map((entry) => [keyOf(entry), entry]));
              setNotes(latest.current.map((entry) => {
                const source = keys.get(keyOf(entry));
                if (!source) return entry;
                return { ...entry, velocity: Math.max(0.05, Math.min(1,
                  (source.velocity ?? 1) + delta)) };
              }));
            };
            return (
              <div key={step} className="piano-roll-velocity-row"
                data-velocity-step={step}
                onPointerDown={(event) => {
                  if (!note || event.button !== 0) return;
                  event.preventDefault();
                  velDrag.current = { step, startVelocity: velocity,
                    group: selectedKeys.has(keyOf(note)) && selectedNotes.length > 1
                      ? selectedNotes : [note] };
                  if (!selectedKeys.has(keyOf(note))) setSelected(note);
                  const rect = event.currentTarget.getBoundingClientRect();
                  setVelocity((event.clientX - rect.left) / rect.width);
                  audition(note.midi, velocity);
                }}
                onPointerMove={(event) => {
                  if (!velDrag.current || velDrag.current.step !== step || !(event.buttons & 1)) return;
                  const rect = event.currentTarget.getBoundingClientRect();
                  setVelocity((event.clientX - rect.left) / rect.width);
                }}
                onPointerUp={() => { velDrag.current = undefined; }}>
                {note && <span className={`piano-roll-velocity-bar${selectedKeys.has(keyOf(note)) ? " piano-roll-velocity-selected" : ""}`}
                  role="slider" aria-label={`Velocity step ${step + 1}`}
                  aria-valuemin={5} aria-valuemax={100}
                  aria-valuenow={Math.round(velocity * 100)}
                  style={{ width: `${velocity * 100}%` }} />}
              </div>
            );
          })}
        </div>
      </div>
      </div>
    </div>
  );
}
