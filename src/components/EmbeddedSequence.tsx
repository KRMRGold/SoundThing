import { useContext, useRef, useState } from "react";
import {
  resizeSequencerRow, seedPianoRoll, sequencerRowLength, setSequencerStep,
  toggleSequencerStep, updateSequencerRoll, type SequencerSettings,
} from "../audio/sequencer";
import PianoRoll from "./PianoRoll";
import ClockRateSelect from "./ClockRateSelect";
import { keysOctaveContext } from "./keysOctave";

/** Sequencer at the bottom of a sound card: one self row of steps
 * plus the piano roll, playing this card's root/drawn notes. */
export default function EmbeddedSequence({ cardId, name, settings, rootNote, playing, currentStep,
  onChange, onPlay, onStop, onAudition }: {
  cardId: string;
  name: string;
  settings?: SequencerSettings;
  rootNote?: number;
  playing?: boolean;
  currentStep?: number;
  onChange: (settings: SequencerSettings) => void;
  onPlay: () => void;
  onStop: () => void;
  onAudition?: (midi: number, velocity: number) => void;
}) {
  const [rollOpen, setRollOpen] = useState(false);
  // Oct −/+ in the roll pages the card's piano keys with it.
  const keysOctave = useContext(keysOctaveContext);
  const fallback: SequencerSettings = { length: 16, rows: [{
    cardId, steps: Array.from({ length: 16 }, (_, step) => step % 4 === 0) }] };
  const current = settings?.rows.length ? settings : fallback;
  const row = current.rows[0];
  const length = sequencerRowLength(current, row);
  const latest = useRef(current);
  latest.current = current;
  const paint = useRef<boolean | undefined>(undefined);
  const apply = (next: SequencerSettings) => { latest.current = next; onChange(next); };
  const hasNotes = Boolean(row.roll?.length || row.steps.some(Boolean));
  return (
    <div className="own-sequence nodrag nopan nowheel" aria-label={`Sequencer for ${name}`}>
      <div className="own-sequence-head">
        <button type="button" className={playing ? "transport-button active" : "transport-button"}
          aria-label={playing ? `Stop sequence for ${name}` : `Play sequence for ${name}`}
          disabled={!hasNotes && !playing}
          title="Play this card's own sequence at the master BPM"
          onClick={() => playing ? onStop() : onPlay()}>{playing ? "Stop" : "Play"}</button>
        <span>Sequence</span>
        <label>Steps
          <select aria-label={`Steps for ${name} sequence`} value={length}
            title="This sequence's cycle length, any 1–256 (256 = 16 bars of 16ths)"
            onChange={(event) => apply(resizeSequencerRow(current, 0, Number(event.currentTarget.value)))}>
            {Array.from({ length: 256 }, (_, at) => at + 1)
              .map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <ClockRateSelect value={current.clockRate} label={`Clock rate for ${name} sequence`}
          onChange={(clockRate) => apply({ ...current, clockRate })} />
        <button type="button" className="card-action" aria-label={`Piano roll for ${name} sequence`}
          aria-pressed={rollOpen}
          title="Piano roll opens above the keys at the bottom of the card: time falls down, pitch left to right; same pattern as the steps — editing either edits both"
          onClick={() => {
            if (!rollOpen && !row.roll?.length && row.steps.some(Boolean)) {
              apply(updateSequencerRoll(current, 0, seedPianoRoll(row, rootNote)));
            }
            setRollOpen(!rollOpen);
          }}>Roll{row.roll?.length ? ` ${row.roll.length}` : ""}</button>
      </div>
      <div className="step-grid nowheel" role="group" aria-label={`Sequence steps for ${name}`}>
        {row.steps.map((on, step) => {
          const held = !on && row.roll?.some((note) =>
            step > note.step && step < note.step + note.length);
          return (
          <button key={step} type="button"
            className={`step-button${step % 4 === 0 ? " step-beat" : ""}${held ? " step-held" : ""}${playing && currentStep !== undefined && currentStep % length === step ? " step-current" : ""}`}
            aria-label={`${name} sequence step ${step + 1}`} aria-pressed={on}
            title={`${name} · step ${step + 1}${held ? " · held from an earlier roll note" : ""} · click-drag to paint`}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              paint.current = !on;
              apply(setSequencerStep(latest.current, 0, step, !on, rootNote));
            }}
            onPointerEnter={(event) => {
              if (paint.current === undefined || !(event.buttons & 1)) return;
              apply(setSequencerStep(latest.current, 0, step, paint.current, rootNote));
            }}
            onPointerUp={() => { paint.current = undefined; }}
            onClick={(event) => { if (event.detail === 0) apply(toggleSequencerStep(current, 0, step, rootNote)); }} />
          );
        })}
      </div>
      {rollOpen && (
        <PianoRoll label={name} notes={row.roll ?? []} length={length} division={row.rollDivision} alignKeys
          baseNote={keysOctave?.base}
          onBaseNoteChange={keysOctave ? (base) => keysOctave.shift(base - keysOctave.base) : undefined}
          playing={playing} currentStep={currentStep}
          onChange={(notes, division) => apply(updateSequencerRoll(latest.current, 0, notes ?? [], division))}
          onClear={() => apply(updateSequencerRoll(latest.current, 0, []))} onAudition={onAudition} />
      )}
    </div>
  );
}
