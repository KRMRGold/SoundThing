import { useReactFlow } from "@xyflow/react";
import { createContext, useContext, useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import {
  addPatternCell, addPatternColumn, maxPatternBeats, maxPatternEntries,
  minPatternBeats, movePatternCellTo, movePatternColumn, patternBpm, patternEntryCount,
  removePatternCell, removePatternColumn, softMaxPatternColumns, togglePatternCellMuted,
  togglePatternColumnStopped, updatePatternCellBeats, updatePatternColumnLength,
  type PatternSettings,
} from "../audio/patternCard";
import { cardColorHex, type CardColor } from "../audio/cardPresentation";
import { cardAudioType, carriesAudio } from "./audioDrop";
import CardHeading, { CardIdentity } from "./CardHeading";
import { BpmInput } from "./TempoControls";
import DjSyncStrip from "./DjSyncStrip";

export type PatternSource = { id: string; name: string; kind: string; color?: CardColor };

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

export default function PatternCard({ id, name, settings, playing, currentCells, bpm, onChange, onPlay, onStop, onDuplicate, onDjNudge, onDjBend }: {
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
  onDjNudge?: (direction: -1 | 1) => void;
  onDjBend?: (factor: number) => void;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const sources = useContext(patternSourcesContext);
  const names = new Map(sources.map((source) => [source.id, source]));
  const entryCount = patternEntryCount(settings);
  const [cellDrag, setCellDrag] = useState<{ column: number; cell: number } | null>(null);
  const [dropAt, setDropAt] = useState<{ column: number; index: number } | null>(null);
  // Pointer drag (native HTML5 drag from inside the canvas node is flaky):
  // press a cell name, move, release over a cell/column to insert there.
  function cellPointerDown(event: ReactPointerEvent, column: number, cell: number) {
    if (event.button !== 0) return;
    const startX = event.clientX; const startY = event.clientY;
    const target = event.currentTarget as HTMLElement;
    let active = false;
    const locate = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      const li = el?.closest<HTMLElement>("[data-pattern-cell]");
      if (li) {
        const rect = li.getBoundingClientRect();
        return { column: Number(li.dataset.column), index: Number(li.dataset.cell) + (y > rect.top + rect.height / 2 ? 1 : 0) };
      }
      const section = el?.closest<HTMLElement>("[data-pattern-column]");
      if (section) {
        const col = Number(section.dataset.patternColumn);
        return { column: col, index: settings.columns[col]?.cells.length ?? 0 };
      }
      return null;
    };
    const move = (e: PointerEvent) => {
      if (!active && Math.hypot(e.clientX - startX, e.clientY - startY) < 4) return;
      if (!active) { active = true; setCellDrag({ column, cell }); }
      setDropAt(locate(e.clientX, e.clientY));
    };
    const up = (e: PointerEvent) => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      const at = active ? locate(e.clientX, e.clientY) : null;
      setCellDrag(null); setDropAt(null);
      if (at) onChange(movePatternCellTo(settings, column, cell, at.column, at.index));
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    event.preventDefault(); event.stopPropagation();
    target.focus({ preventScroll: true });
  }
  const full = entryCount >= maxPatternEntries;
  const atColumnLimit = settings.columns.length >= softMaxPatternColumns;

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
        <CardHeading name={name} actions={<>
          <button type="button" className="header-glyph nodrag nopan nowheel" title="Create another pattern card"
            aria-label="Create another pattern card" onClick={onDuplicate}>+</button>
          <button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card" aria-label="Delete card"
            onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>
        </>}>
          <small>{settings.columns.length} {settings.columns.length === 1 ? "column" : "columns"} · {entryCount} {entryCount === 1 ? "cell" : "cells"}</small>
        </CardHeading>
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

      <DjSyncStrip sync={settings.djSync} onNudge={onDjNudge} onBend={onDjBend}
        onChange={(djSync) => onChange({ ...settings, djSync, ...(djSync && { sync: true }) })} />
      <div className="pattern-columns nodrag nopan nowheel">
        {settings.columns.map((column, columnIndex) => {
          const cellsBeats = column.cells.reduce((sum, cell) => sum + cell.beats, 0);
          let cellStart = 0;
          return (
            <section key={columnIndex}
              className={`pattern-column${column.stopped ? " pattern-column-stopped" : ""}`}
              aria-label={`Column ${columnIndex + 1}`} data-pattern-column={columnIndex}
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
                <span className="pattern-column-title" draggable
                  title="Drag to reorder column"
                  onDragStart={(event) => {
                    event.stopPropagation();
                    event.dataTransfer.setData("application/x-soundthing-pattern-column", String(columnIndex));
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(event) => {
                    if (!event.dataTransfer.types.includes("application/x-soundthing-pattern-column")) return;
                    event.preventDefault(); event.stopPropagation();
                  }}
                  onDrop={(event) => {
                    const from = Number(event.dataTransfer.getData("application/x-soundthing-pattern-column"));
                    if (!Number.isInteger(from)) return;
                    event.preventDefault(); event.stopPropagation();
                    onChange(movePatternColumn(settings, from, columnIndex));
                  }}>{columnIndex + 1}</span>
                <button type="button" className="card-action pattern-column-stop"
                  aria-label={column.stopped ? `Play column ${columnIndex + 1}` : `Stop column ${columnIndex + 1}`}
                  aria-pressed={Boolean(column.stopped)}
                  title={column.stopped ? "Column stopped — click to play it again" : "Stop just this column"}
                  onClick={() => onChange(togglePatternColumnStopped(settings, columnIndex))}>
                  {column.stopped ? "▶" : "■"}
                </button>
                <button type="button" className="card-action" aria-label={`Remove column ${columnIndex + 1}`}
                  onClick={() => onChange(removePatternColumn(settings, columnIndex))}>×</button>
              </header>
              <label className="pattern-entry-field pattern-length" title="Column loop length in beats">
                <span>Length</span>
                <PatternNumberInput label={`Length for column ${columnIndex + 1}`} min={minPatternBeats}
                  max={maxPatternBeats} step={minPatternBeats} value={column.lengthBeats}
                  onCommit={(length) => onChange(updatePatternColumnLength(settings, columnIndex, length))} />
              </label>
              <ol className="pattern-cells">
                {column.cells.map((cell, cellIndex) => {
                  const source = cell.cardId ? names.get(cell.cardId) : undefined;
                  const baseLabel = cell.cardId === null ? "Pause" : source ? source.name : "Missing card";
                  const occurrence = cell.cardId === null ? 0
                    : column.cells.slice(0, cellIndex).filter((entry) => entry.cardId === cell.cardId).length;
                  const label = occurrence ? `${baseLabel} ${occurrence + 1}` : baseLabel;
                  const active = playing && !column.stopped && currentCells?.[columnIndex] === cellIndex;
                  const clipped = cellStart >= column.lengthBeats;
                  cellStart += cell.beats;
                  const tint = source?.color ? cardColorHex[source.color] : undefined;
                  return (
                    <li key={cellIndex}
                      className={`pattern-cell${active ? " pattern-cell-active" : ""}${cell.cardId === null ? " pattern-cell-pause" : ""}${cell.muted ? " pattern-cell-muted" : ""}${clipped ? " pattern-cell-clipped" : ""}${cellDrag?.column === columnIndex && cellDrag.cell === cellIndex ? " pattern-cell-dragging" : ""}${dropAt?.column === columnIndex && dropAt.index === cellIndex ? " pattern-cell-drop-before" : ""}${dropAt?.column === columnIndex && dropAt.index === cellIndex + 1 && cellIndex === column.cells.length - 1 ? " pattern-cell-drop-after" : ""}`}
                      style={tint ? { "--cell-tint": tint } as CSSProperties : undefined}
                      aria-current={active ? "true" : undefined} data-pattern-cell="" data-column={columnIndex} data-cell={cellIndex}
>
                      <span className="pattern-cell-name" tabIndex={0}
                        role="button"
                        aria-label={`Drag ${label} to reorder, or Alt and arrow keys`}
                        onPointerDown={(event) => cellPointerDown(event, columnIndex, cellIndex)}
                        onKeyDown={(event) => {
                          if (!event.altKey) return;
                          const moves: Record<string, [number, number]> = {
                            ArrowUp: [columnIndex, cellIndex - 1],
                            ArrowDown: [columnIndex, cellIndex + 2],
                            ArrowLeft: [columnIndex - 1, settings.columns[columnIndex - 1]?.cells.length ?? 0],
                            ArrowRight: [columnIndex + 1, settings.columns[columnIndex + 1]?.cells.length ?? 0],
                          };
                          const target = moves[event.key];
                          if (!target || target[0] < 0 || target[0] >= settings.columns.length) return;
                          event.preventDefault(); event.stopPropagation();
                          onChange(movePatternCellTo(settings, columnIndex, cellIndex, target[0], target[1]));
                        }}
                        title={clipped ? `Past the column Length (${column.lengthBeats} beats) — this cell never plays until Length grows`
                          : "Drag to move this cell up, down, or to another column"}>
                        {tint && <span className="pattern-cell-dot" aria-hidden="true" />}
                        {label}
                      </span>
                      <span className="pattern-cell-controls">
                        <label className="pattern-entry-field">
                          <PatternNumberInput label={`Beats for ${label} in column ${columnIndex + 1}`}
                            min={minPatternBeats} max={maxPatternBeats} step={minPatternBeats} value={cell.beats}
                            onCommit={(beats) => onChange(updatePatternCellBeats(settings, columnIndex, cellIndex, beats))} />
                          <span aria-hidden="true">bt</span>
                        </label>
                        <button type="button" className="card-action pattern-cell-mute"
                          aria-label={`Mute ${label} in column ${columnIndex + 1}`}
                          aria-pressed={Boolean(cell.muted)}
                          title={cell.muted ? "Muted — click to unmute" : "Mute just this cell"}
                          onClick={() => onChange(togglePatternCellMuted(settings, columnIndex, cellIndex))}>M</button>
                        <button type="button" className="card-action"
                          aria-label={`Remove ${label} from column ${columnIndex + 1}`}
                          onClick={() => onChange(removePatternCell(settings, columnIndex, cellIndex))}>×</button>
                      </span>
                    </li>
                  );
                })}
              </ol>
              {cellsBeats < column.lengthBeats && (
                <p className="pattern-remainder" title="Silence until the column loops">
                  silence {Number((column.lengthBeats - cellsBeats).toFixed(2))} bt
                </p>
              )}
              <div className="pattern-column-add">
                <select aria-label={`Add cell to column ${columnIndex + 1}`} value=""
                  disabled={full || sources.length === 0}
                  title="Add a card below in this column"
                  onChange={(event) => addCell(columnIndex, event.currentTarget.value)}>
                  <option value="" disabled hidden>+ Cell</option>
                  {sourceOptions}
                </select>
                <button type="button" className="card-action" disabled={full}
                  aria-label={`Add pause to column ${columnIndex + 1}`}
                  title="Add a Pause cell — silence, and stops what this column started"
                  onClick={() => addCell(columnIndex, null)}>+ Pause</button>
              </div>
            </section>
          );
        })}
        {!atColumnLimit && (
          <div className="pattern-ghost-column">
            <select aria-label="Add column" value=""
              disabled={full || sources.length === 0}
              title={sources.length ? "Add a column beside the last one" : "No sound cards yet"}
              onChange={(event) => addColumn(event.currentTarget.value)}>
              <option value="" disabled hidden>+ Column</option>
              {sourceOptions}
            </select>
          </div>
        )}
      </div>

      <p className="pattern-hint nodrag nopan nowheel">
        Each column loops over its own Length, so columns keep going against each other.
        Cells flow into each other without stopping — Pause or M for silence, ■ stops one column.
        Drag a card's audio onto a column to add a cell; drag a cell by its name to move it.
      </p>
    </article>
  );
}
