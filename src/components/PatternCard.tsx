import { useReactFlow } from "@xyflow/react";
import { createContext, useContext, useEffect, useState } from "react";
import {
  addPatternEntryToRow, addPatternRow, maxPatternBeats, maxPatternEntries, maxPatternRepeats,
  maxPatternRowEntries, minPatternBeats, movePatternEntryInRow, movePatternRow, patternEntryCount,
  patternTotalBeats, removePatternEntry, updatePatternRow, type PatternSettings,
} from "../audio/patternCard";
import { cardAudioType, carriesAudio } from "./audioDrop";
import CardHeading, { CardIdentity } from "./CardHeading";
import { BpmInput } from "./TempoControls";
import { patternBpm } from "../audio/patternCard";

export type PatternSource = { id: string; name: string; kind: string };

/** Cards a Pattern Card may reference (sound, instrument and drum rack cards). */
export const patternSourcesContext = createContext<readonly PatternSource[]>([]);


/** Number field that commits on blur/Enter, like BpmInput, so typing is not normalized mid-edit. */
function PatternNumberInput({ label, value, min, max, step, onCommit }: {
  label: string; value: number; min: number; max: number; step: number; onCommit: (value: number) => void;
}) {
  const text = value.toString();
  const [draft, setDraft] = useState(text);
  useEffect(() => { setDraft(text); }, [text]);
  return <input type="number" aria-label={label} min={min} max={max} step={step} value={draft}
    onChange={(event) => setDraft(event.target.value)}
    onBlur={(event) => {
      if (event.target.value === text) return;
      const next = event.target.valueAsNumber;
      if (Number.isFinite(next)) onCommit(next);
      else setDraft(text);
    }}
    onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />;
}

export default function PatternCard({ id, name, settings, playing, currentRow, bpm, onChange, onPlay, onStop, onDuplicate }: {
  id: string;
  name: string;
  settings: PatternSettings;
  playing: boolean;
  currentRow?: number;
  bpm: number;
  onChange: (settings: PatternSettings) => void;
  onPlay: () => void;
  onStop: () => void;
  onDuplicate: () => void;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const sources = useContext(patternSourcesContext);
  const names = new Map(sources.map((source) => [source.id, source]));
  const totalBeats = patternTotalBeats(settings);
  const entryCount = patternEntryCount(settings);
  const full = entryCount >= maxPatternEntries;

  // Only listed sources may be referenced: no Pattern Cards, effects,
  // modulators, blank cards, or this card itself.
  function addRow(cardId: string) {
    if (names.has(cardId)) onChange(addPatternRow(settings, cardId));
  }
  function addBeside(rowIndex: number, cardId: string) {
    if (names.has(cardId)) onChange(addPatternEntryToRow(settings, rowIndex, cardId));
  }

  const sourceOptions = sources.map((source) => (
    <option key={source.id} value={source.id}>{source.kind} · {source.name}</option>
  ));

  return (
    <article
      className={`sound-thing pattern-card${compact ? " card-compact" : ""}`}
      aria-label={`Pattern ${name}`}
      onDragOver={(event) => {
        if (!carriesAudio(event.dataTransfer)) return;
        event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        if (!carriesAudio(event.dataTransfer)) return;
        event.preventDefault(); event.stopPropagation();
        addRow(event.dataTransfer.getData(cardAudioType));
      }}
    >
      <div className="sound-thing-top">
        <CardHeading name={name}>
          <small>{settings.rows.length} {settings.rows.length === 1 ? "row" : "rows"} · {entryCount} {entryCount === 1 ? "entry" : "entries"} · {totalBeats} beats</small>
        </CardHeading>
        <button type="button" className="icon-button nodrag nopan nowheel" title="Create another pattern card"
          aria-label="Create another pattern card" onClick={onDuplicate}>+</button>
        <button type="button" className="icon-button delete-card nodrag nopan nowheel" title="Delete card" aria-label="Delete card"
          onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>
      </div>

      <div className="transport nodrag nopan nowheel pattern-transport">
        <button type="button" className={playing ? "transport-button active" : "transport-button"}
          disabled={!settings.rows.length && !playing} onClick={() => playing ? onStop() : onPlay()}>
          {playing ? "Stop" : "Play"}
        </button>
        <label className="pattern-bpm">BPM
          <BpmInput label="Pattern BPM" value={patternBpm(settings, bpm)}
            onChange={(next) => { if (next !== undefined) onChange({ ...settings, bpm: next, sync: false }); }} />
        </label>
        <label className="pattern-sync" title="Follow the master BPM">
          <input type="checkbox" aria-label="Sync to master BPM" checked={settings.sync !== false}
            onChange={(event) => onChange(event.currentTarget.checked
              ? { ...settings, sync: true }
              : { ...settings, bpm: patternBpm(settings, bpm), sync: false })} />
          Sync
        </label>
      </div>

      {settings.rows.length > 0 && (
        <ol className="pattern-rows nodrag nopan nowheel">
          {settings.rows.map((row, rowIndex) => {
            const active = playing && currentRow === rowIndex;
            return (
              <li key={rowIndex} className={active ? "pattern-row pattern-row-active" : "pattern-row"}
                aria-current={active ? "true" : undefined}
                onDragOver={(event) => {
                  if (!carriesAudio(event.dataTransfer)) return;
                  event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "copy";
                }}
                onDrop={(event) => {
                  if (!carriesAudio(event.dataTransfer)) return;
                  event.preventDefault(); event.stopPropagation();
                  addBeside(rowIndex, event.dataTransfer.getData(cardAudioType));
                }}>
                <div className="pattern-row-entries">
                  {row.entries.map((entry, entryIndex) => {
                    const source = names.get(entry.cardId);
                    const label = source ? source.name : "Missing card";
                    return (
                      <span key={entryIndex} className="pattern-entry">
                        <span className="pattern-entry-name" title={source ? `${source.kind} · ${source.name}` : "This card was deleted"}>
                          {label}
                        </span>
                        {row.entries.length > 1 && <>
                          <button type="button" className="card-action" aria-label={`Move ${label} left in row ${rowIndex + 1}`}
                            disabled={entryIndex === 0}
                            onClick={() => onChange(movePatternEntryInRow(settings, rowIndex, entryIndex, entryIndex - 1))}>←</button>
                          <button type="button" className="card-action" aria-label={`Move ${label} right in row ${rowIndex + 1}`}
                            disabled={entryIndex === row.entries.length - 1}
                            onClick={() => onChange(movePatternEntryInRow(settings, rowIndex, entryIndex, entryIndex + 1))}>→</button>
                        </>}
                        <button type="button" className="card-action" aria-label={`Remove ${label} from row ${rowIndex + 1}`}
                          onClick={() => onChange(removePatternEntry(settings, rowIndex, entryIndex))}>×</button>
                      </span>
                    );
                  })}
                  <select aria-label={`Add beside in row ${rowIndex + 1}`} className="pattern-beside" value=""
                    disabled={full || row.entries.length >= maxPatternRowEntries || sources.length === 0}
                    title="Add a card beside these — entries in a row play at the same time"
                    onChange={(event) => addBeside(rowIndex, event.currentTarget.value)}>
                    <option value="" disabled hidden>+ beside</option>
                    {sourceOptions}
                  </select>
                </div>
                <div className="pattern-row-controls">
                  <label className="pattern-entry-field">Beats
                    <PatternNumberInput label={`Beats for row ${rowIndex + 1}`} min={minPatternBeats} max={maxPatternBeats}
                      step={minPatternBeats} value={row.beats}
                      onCommit={(beats) => onChange(updatePatternRow(settings, rowIndex, { beats }))} />
                  </label>
                  <label className="pattern-entry-field">Repeats
                    <PatternNumberInput label={`Repeats for row ${rowIndex + 1}`} min={1} max={maxPatternRepeats}
                      step={1} value={row.repeats}
                      onCommit={(repeats) => onChange(updatePatternRow(settings, rowIndex, { repeats }))} />
                  </label>
                  <button type="button" className="card-action" aria-label={`Move row ${rowIndex + 1} up`} disabled={rowIndex === 0}
                    onClick={() => onChange(movePatternRow(settings, rowIndex, rowIndex - 1))}>↑</button>
                  <button type="button" className="card-action" aria-label={`Move row ${rowIndex + 1} down`}
                    disabled={rowIndex === settings.rows.length - 1}
                    onClick={() => onChange(movePatternRow(settings, rowIndex, rowIndex + 1))}>↓</button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="pattern-add nodrag nopan nowheel">
        <label>Add row
          <select aria-label="Add row" value="" disabled={full || sources.length === 0}
            onChange={(event) => addRow(event.currentTarget.value)}>
            <option value="" disabled hidden>{sources.length ? "Choose a card" : "No sound cards yet"}</option>
            {sourceOptions}
          </select>
        </label>
        <p className="pattern-hint">Rows play in order and loop. Entries beside each other in a row play at the same time. Drag a card's audio onto the card for a new row, or onto a row to add beside.</p>
      </div>
    </article>
  );
}
