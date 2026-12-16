import { useReactFlow } from "@xyflow/react";
import { createContext, useContext, useEffect, useState } from "react";
import {
  addPatternCell, addPatternColumn, maxPatternBeats, maxPatternColumns, maxPatternEntries,
  minPatternBeats, movePatternCell, movePatternColumn, patternBpm, patternEntryCount,
  removePatternCell, removePatternColumn, updatePatternCellBeats, updatePatternColumnLength,
  type PatternSettings,
} from "../audio/patternCard";
import { cardAudioType, carriesAudio } from "./audioDrop";
import CardHeading, { CardIdentity } from "./CardHeading";
import { BpmInput } from "./TempoControls";

export type PatternSource = { id: string; name: string; kind: string };

/** Cards a Pattern Card may reference (sound, instrument and drum rack cards). */
export const patternSourcesContext = createContext<readonly PatternSource[]>([]);

/** Number field that commits on blur/Enter, like BpmInput. */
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

export default function PatternCard({ id, name, settings, playing, currentCells, bpm, onChange, onPlay, onStop, onDuplicate }: {
  id: string;
  name: string;
  settings: PatternSettings;
  playing: boolean;
  /** Sounding cell index per column while playing (-1 = silent remainder). */
  currentCells?: readonly (number | undefined)[];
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
  const entryCount = patternEntryCount(settings);
  const full = entryCount >= maxPatternEntries;

  // Only listed sources may be referenced: no Pattern Cards, effects,
  // modulators, blank cards, or this card itself. Null adds a Pause.
  function addColumn(cardId: string | null) {
    if (cardId === null || names.has(cardId)) onChange(addPatternColumn(settings, cardId));
  }
  function addCell(columnIndex: number, cardId: string | null) {
    if (cardId === null || names.has(cardId)) onChange(addPatternCell(settings, columnIndex, cardId));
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
        addColumn(event.dataTransfer.getData(cardAudioType));
      }}
    >
      <div className="sound-thing-top">
        <CardHeading name={name}>
          <small>{settings.columns.length} {settings.columns.length === 1 ? "column" : "columns"} · {entryCount} {entryCount === 1 ? "cell" : "cells"}</small>
        </CardHeading>
        <button type="button" className="icon-button nodrag nopan nowheel" title="Create another pattern card"
          aria-label="Create another pattern card" onClick={onDuplicate}>+</button>
        <button type="button" className="icon-button delete-card nodrag nopan nowheel" title="Delete card" aria-label="Delete card"
          onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>
      </div>

      <div className="transport nodrag nopan nowheel pattern-transport">
        <button type="button" className={playing ? "transport-button active" : "transport-button"}
          disabled={!settings.columns.length && !playing} onClick={() => playing ? onStop() : onPlay()}>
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

      {settings.columns.length > 0 && (
        <div className="pattern-columns nodrag nopan nowheel">
          {settings.columns.map((column, columnIndex) => (
            <section key={columnIndex} className="pattern-column"
              aria-label={`Column ${columnIndex + 1}`}
              onDragOver={(event) => {
                if (!carriesAudio(event.dataTransfer)) return;
                event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "copy";
              }}
              onDrop={(event) => {
                if (!carriesAudio(event.dataTransfer)) return;
                event.preventDefault(); event.stopPropagation();
                addCell(columnIndex, event.dataTransfer.getData(cardAudioType));
              }}>
              <header className="pattern-column-head">
                <span className="pattern-column-title">{columnIndex + 1}</span>
                <label className="pattern-entry-field" title="Column loop length in beats">Length
                  <PatternNumberInput label={`Length for column ${columnIndex + 1}`} min={minPatternBeats}
                    max={maxPatternBeats} step={minPatternBeats} value={column.lengthBeats}
                    onCommit={(length) => onChange(updatePatternColumnLength(settings, columnIndex, length))} />
                </label>
                <button type="button" className="card-action" aria-label={`Move column ${columnIndex + 1} left`}
                  disabled={columnIndex === 0}
                  onClick={() => onChange(movePatternColumn(settings, columnIndex, columnIndex - 1))}>←</button>
                <button type="button" className="card-action" aria-label={`Move column ${columnIndex + 1} right`}
                  disabled={columnIndex === settings.columns.length - 1}
                  onClick={() => onChange(movePatternColumn(settings, columnIndex, columnIndex + 1))}>→</button>
                <button type="button" className="card-action" aria-label={`Remove column ${columnIndex + 1}`}
                  onClick={() => onChange(removePatternColumn(settings, columnIndex))}>×</button>
              </header>
              <ol className="pattern-cells">
                {column.cells.map((cell, cellIndex) => {
                  const source = cell.cardId ? names.get(cell.cardId) : undefined;
                  const label = cell.cardId === null ? "Pause" : source ? source.name : "Missing card";
                  const active = playing && currentCells?.[columnIndex] === cellIndex;
                  return (
                    <li key={cellIndex}
                      className={`pattern-cell${active ? " pattern-cell-active" : ""}${cell.cardId === null ? " pattern-cell-pause" : ""}`}
                      aria-current={active ? "true" : undefined}>
                      <span className="pattern-cell-name"
                        title={cell.cardId === null ? "Silence for this cell"
                          : source ? `${source.kind} · ${source.name}` : "This card was deleted"}>
                        {label}
                      </span>
                      <span className="pattern-cell-controls">
                        <label className="pattern-entry-field">Beats
                          <PatternNumberInput label={`Beats for ${label} in column ${columnIndex + 1}`}
                            min={minPatternBeats} max={maxPatternBeats} step={minPatternBeats} value={cell.beats}
                            onCommit={(beats) => onChange(updatePatternCellBeats(settings, columnIndex, cellIndex, beats))} />
                        </label>
                        <button type="button" className="card-action"
                          aria-label={`Move ${label} up in column ${columnIndex + 1}`} disabled={cellIndex === 0}
                          onClick={() => onChange(movePatternCell(settings, columnIndex, cellIndex, cellIndex - 1))}>↑</button>
                        <button type="button" className="card-action"
                          aria-label={`Move ${label} down in column ${columnIndex + 1}`}
                          disabled={cellIndex === column.cells.length - 1}
                          onClick={() => onChange(movePatternCell(settings, columnIndex, cellIndex, cellIndex + 1))}>↓</button>
                        <button type="button" className="card-action"
                          aria-label={`Remove ${label} from column ${columnIndex + 1}`}
                          onClick={() => onChange(removePatternCell(settings, columnIndex, cellIndex))}>×</button>
                      </span>
                    </li>
                  );
                })}
              </ol>
              <div className="pattern-column-add">
                <select aria-label={`Add cell to column ${columnIndex + 1}`} value=""
                  disabled={full || sources.length === 0}
                  title="Add a card below in this column"
                  onChange={(event) => addCell(columnIndex, event.currentTarget.value)}>
                  <option value="" disabled hidden>+ cell</option>
                  {sourceOptions}
                </select>
                <button type="button" className="card-action" disabled={full}
                  aria-label={`Add pause to column ${columnIndex + 1}`}
                  title="Add a Pause cell — silence, and stops what this column started"
                  onClick={() => addCell(columnIndex, null)}>+ Pause</button>
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="pattern-add nodrag nopan nowheel">
        <label>Add column
          <select aria-label="Add column" value=""
            disabled={full || settings.columns.length >= maxPatternColumns || sources.length === 0}
            onChange={(event) => addColumn(event.currentTarget.value)}>
            <option value="" disabled hidden>{sources.length ? "Choose a card" : "No sound cards yet"}</option>
            {sourceOptions}
          </select>
        </label>
        <p className="pattern-hint">Each column loops over its own Length in beats, so columns keep going against each other. Cells flow into each other without stopping — put a Pause where you want silence. Drag a card's audio onto the card for a new column, or onto a column to add a cell.</p>
      </div>
    </article>
  );
}
