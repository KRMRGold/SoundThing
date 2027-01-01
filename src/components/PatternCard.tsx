import { blockedChildren, type ChainNode } from "../audio/chainGraph";
import { Handle, Position, useReactFlow } from "@xyflow/react";
import { createContext, useContext, useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, useRef } from "react";
import {
  addPatternCell, addPatternColumn, chainRange, duplicatePatternCell, duplicatePatternColumn, maxPatternBeats, maxLaneBeats, maxPatternEntries,
  insertPatternCells, minPatternBeats, movePatternCellTo, movePatternColumn, pastePatternColumn, patternBpm, patternEntryCount,
  removePatternCell, removePatternColumn, softMaxPatternColumns, togglePatternCellMuted,
  togglePatternColumnStopped, updatePatternCellBeats, updatePatternCellCard, updatePatternCellControl,
  updatePatternCellPlayMode, updatePatternMode,
  updatePatternColumnControl, updatePatternColumnLength, updatePatternColumnRange,
  type PatternCell, type PatternColumn, type PatternSettings,
} from "../audio/patternCard";
import { cardColorHex, type CardColor } from "../audio/cardPresentation";
import { cardAudioType, carriesAudio } from "./audioDrop";
import CardHeading, { CardIdentity } from "./CardHeading";
import { BpmInput } from "./TempoControls";
import DjSyncStrip from "./DjSyncStrip";
import CardKnob from "./CardKnob";
import ModeSegmented from "./ModeSegmented";

export type PatternSource = ChainNode & { cycle?: number; name: string; kind: string; color?: CardColor;
  /** Effect cards: Sequencer rows only (Chains never trigger effects). */
  effect?: import("../audio/routing").EffectSettings;
  /** Drum racks: each pad's trigger mode, for tied-step display. */
  padModes?: readonly string[];
  /** Synth/Resonator/Cross-synthesis/Physical: playable with notes. */
  playable?: boolean;
  rootNote?: number;
  /** Card has its own Sequence/groove a Chain step can run whole. */
  sequence?: boolean;
  parameters?: readonly import("../audio/modulation").ParameterId[] };

/** Potential sources shared by Chains and Sequencers. */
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
      if (Number.isFinite(next)) { setDraft(text); onCommit(next); }
      else setDraft(text);
    }}
    onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />;
}

export default function PatternCard({ id, name, settings, playing, currentCells, currentCycles, progress, bpm, cueState, onCueExit, onChange, onPlay, onStop, onDuplicate, onDjNudge, onDjBend, onLaunchLane, queuedLanes, onLaunchAll, onLaunchRow }: {
  id: string;
  name: string;
  settings: PatternSettings;
  playing: boolean;
  /** Sounding cell index per column while playing (-1 = silent remainder). */
  progress?: (id: string, lane: number) => number;
  currentCells?: readonly (number | undefined)[];
  currentCycles?: readonly number[];
  bpm: number;
  cueState?: "waiting" | "exiting";
  onCueExit?: () => void;
  onChange: (settings: PatternSettings) => void;
  onPlay: (startCell?: number) => void;
  onStop: () => void;
  onDuplicate: () => void;
  onDjNudge?: (direction: -1 | 1) => void;
  onDjBend?: (factor: number) => void;
  /** Clip-launch one lane: start the Chain with only it; while
   * playing, queue a quantized relaunch from its Clip start. */
  onLaunchLane?: (lane: number) => void;
  /** Lanes with a queued relaunch waiting for their next segment. */
  queuedLanes?: readonly boolean[];
  /** Launch every lane from its Clip start (queued while playing). */
  onLaunchAll?: () => void;
  /** Launch mode: fire this row in every lane (Ableton-style). */
  onLaunchRow?: (row: number) => void;
}) {
  const { deleteElements } = useReactFlow();
  const { compact } = useContext(CardIdentity);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    if (!playing || !progress || compact) return;
    const timer = window.setInterval(() => bars.current.forEach((bar, lane) => {
      if (bar) bar.style.transform = "scaleX(" + progress(id, lane) + ")";
    }), 40);
    return () => window.clearInterval(timer);
  }, [playing, progress, compact, id]);
  const candidates = useContext(patternSourcesContext);
  const blocked = blockedChildren(candidates, id);
  const sources = candidates.filter(card => !blocked.has(card.id) && (!card.effect || card.playable));
  const names = new Map(sources.map((source) => [source.id, source]));
  const entryCount = patternEntryCount(settings);
  const [cellDrag, setCellDrag] = useState<{ column: number; cell: number } | null>(null);
  const [selected, setSelected] = useState<{ column: number; cell: number }>({ column: 0, cell: 0 });
  const [multi, setMulti] = useState<ReadonlySet<string>>(new Set());
  const [clipboard, setClipboard] = useState<
    { kind: "steps"; cells: PatternCell[] } | { kind: "lane"; column: PatternColumn } | null>(null);
  const cellKey = (column: number, cell: number) => `${column}:${cell}`;
  const selectCell = (column: number, cell: number, toggleMulti = false) => {
    setSelected({ column, cell });
    if (toggleMulti) setMulti((current) => {
      const next = new Set(current);
      if (next.has(cellKey(column, cell))) next.delete(cellKey(column, cell));
      else next.add(cellKey(column, cell));
      return next;
    });
    else setMulti(new Set([cellKey(column, cell)]));
  };
  const copySteps = () => {
    const keys = multi.size ? [...multi] : [cellKey(selected.column, selected.cell)];
    const cells = keys.map((key) => key.split(":").map(Number))
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .flatMap(([column, cell]) => settings.columns[column]?.cells[cell]
        ? [{ ...settings.columns[column].cells[cell] }] : []);
    if (cells.length) setClipboard({ kind: "steps", cells });
  };
  const pasteClipboard = () => {
    if (!clipboard) return;
    if (clipboard.kind === "steps") {
      onChange(insertPatternCells(settings, selected.column, selected.cell + 1, clipboard.cells));
    } else onChange(pastePatternColumn(settings, clipboard.column, selected.column));
  };
  // Keep the selected-step editor on a real step after remove/undo/load
  // shrinks the Chain, instead of the editor vanishing.
  useEffect(() => {
    if (!settings.columns.length) return;
    const column = Math.min(selected.column, settings.columns.length - 1);
    const cell = Math.min(selected.cell, settings.columns[column].cells.length - 1);
    if (column !== selected.column || cell !== selected.cell) setSelected({ column, cell });
  }, [settings.columns, selected]);
  const [dropAt, setDropAt] = useState<{ column: number; index: number } | null>(null);
  // Pointer drag (native HTML5 drag from inside the canvas node is flaky):
  // press a cell name, move, release over a cell/column to insert there.
  function cellPointerDown(event: ReactPointerEvent, column: number, cell: number) {
    if (event.button !== 0) return;
    const startX = event.clientX; const startY = event.clientY;
    const target = event.currentTarget as HTMLElement;
    let active = false;
    let lastAt: { column: number; index: number } | null = null;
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
      lastAt = locate(e.clientX, e.clientY);
      setDropAt(lastAt);
    };
    const up = (e: PointerEvent) => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      // Drop where the indicator showed: it is what the user saw as
      // the insert point. The release point can resolve to a
      // different cell if layout shifted under load between the last
      // move and release (CI #471), silently turning the move into a
      // no-op; only fall back to it if no indicator ever showed.
      const at = active ? lastAt ?? locate(e.clientX, e.clientY) : null;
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

  // A nested transport starts with enough time for its longest lane.
  function append(next: PatternSettings, lane: number, cardId: string | null) {
    if (next === settings) return;
    const cycle = cardId && names.get(cardId)?.cycle;
    onChange(cycle ? updatePatternCellBeats(next, lane, next.columns[lane].cells.length - 1, cycle * patternBpm(settings, bpm) / bpm) : next);
  }
  function resize(lane: number, index: number, beats: number, repeats: number) {
    onChange(updatePatternCellBeats(settings, lane, index, beats, repeats));
  }
  function addColumn(cardId: string | null) {
    if (cardId === null || names.has(cardId)) append(addPatternColumn(settings, cardId), settings.columns.length, cardId);
  }
  function addCell(columnIndex: number, cardId: string | null) {
    if (cardId === null || names.has(cardId)) append(addPatternCell(settings, columnIndex, cardId), columnIndex, cardId);
  }

  const sourceOptions = sources.map((source) => (
    <option key={source.id} value={source.id}>{source.kind} · {source.name}</option>
  ));

  return (
    <article
      className={`sound-thing pattern-card${compact ? " card-compact" : ""}`}
      aria-label={name}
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
      <Handle type="target" position={Position.Left} id="modulation-in" className="modulation-port"
        aria-label={`Modulation input for ${name}`} title="Connect an LFO or automation pattern to Speed/Chance/Swing/Gate (or right-click a knob)" />
      <Handle type="target" position={Position.Left} id="event-in" className="event-port"
        aria-label={`Event input for ${name}`} title="A loop event can play, stop, toggle, randomize or advance this Chain (one lane or all)" />
      <Handle type="source" position={Position.Right} id="event-out" className="event-port"
        aria-label={`Event output for ${name}`} title="When this Chain wraps, exits its cue, or finishes, trigger another card" />
      <div className="sound-thing-top">
        <CardHeading name={name} actions={<>
          <button type="button" className="header-glyph nodrag nopan nowheel" title="Create another chain card"
            aria-label="Create another chain card" onClick={onDuplicate}>+</button>
          <button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card" aria-label="Delete card"
            onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>
        </>}>
          <small>{settings.columns.length} {settings.columns.length === 1 ? "lane" : "lanes"} · {entryCount} {entryCount === 1 ? "step" : "steps"}</small>
        </CardHeading>
      </div>

      <div className="transport nodrag nopan nowheel pattern-transport">
        <button type="button" className={playing ? "transport-button active" : "transport-button"}
          disabled={!settings.columns.length && !playing} onClick={() => playing ? onStop() : onPlay()}>
          {playing ? "Stop" : "Play"}
        </button>
        {settings.columns.length > 1 && (
          <button type="button" className="transport-button"
            title={playing
              ? "Relaunch every lane from its Clip start, each at its next step boundary"
              : "Play every lane from its Clip start"}
            onClick={() => onLaunchAll?.()}>Launch all</button>
        )}
        {playing && settings.cue && (
          <button type="button" className="transport-button" aria-pressed={cueState === "exiting"}
            title={cueState === "exiting"
              ? "Leaving the section at its end — click to cancel and keep looping"
              : "Loop this section until you press Exit cue, then play past it and stop"}
            onClick={onCueExit}>{cueState === "exiting" ? "Exiting…" : "Exit cue"}</button>
        )}
        <ModeSegmented label="Chain mode" value={settings.mode === "launch" ? "launch" : "steps"}
          options={[
            { value: "steps", label: "Steps", title: "Lanes play down their steps, whole cards in order" },
            { value: "launch", label: "Launch", title: "Ableton-style: launch a row, every lane loops that step's whole card until another row launches" },
          ]}
          onChange={(mode) => onChange(updatePatternMode(settings, mode, settings.launchRow ?? 0))} />
        <label className="pattern-bpm">BPM
          <BpmInput label="Chain BPM" value={patternBpm(settings, bpm)}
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
      <div className="pattern-knobs nodrag nopan nowheel" aria-label="Chain controls">
        <CardKnob label="Speed" modulationParameter="chainSpeed" min={25} max={200} step={5} resetValue={100} value={settings.speed ?? 100}
          display={(v) => `${(v / 100).toFixed(2)}×`} title="Chain speed multiplier"
          onChange={(speed) => onChange({ ...settings, speed: speed === 100 ? undefined : speed })} />
        <CardKnob label="Chance" modulationParameter="chainChance" min={0} max={100} step={5} resetValue={100} value={settings.chance ?? 100}
          display={(v) => `${v}%`} title="Chance each step sounds"
          onChange={(chance) => onChange({ ...settings, chance: chance === 100 ? undefined : chance })} />
        <CardKnob label="Swing" modulationParameter="chainSwing" min={0} max={50} step={5} resetValue={0} value={settings.swing ?? 0}
          display={(v) => `${v}%`} title="Odd steps start late"
          onChange={(swing) => onChange({ ...settings, swing: swing === 0 ? undefined : swing })} />
        <CardKnob label="Gate" modulationParameter="chainGate" min={5} max={100} step={5} resetValue={100} value={settings.gate ?? 100}
          display={(v) => `${v}%`} title="How much of each step sounds"
          onChange={(gate) => onChange({ ...settings, gate: gate === 100 ? undefined : gate })} />
      {settings.columns.length > 0 && (() => {
        const maxSteps = Math.max(...settings.columns.map((c) => c.cells.length));
        const start = settings.rangeStart ?? 0;
        const end = settings.rangeEnd ?? maxSteps - 1;
        const setRange = (nextStart: number, nextEnd: number, playhead = settings.playheadStep) => {
          const lo = Math.min(nextStart, nextEnd); const hi = Math.max(nextStart, nextEnd);
          onChange({ ...settings,
            rangeStart: lo === 0 && hi >= maxSteps - 1 ? undefined : lo,
            rangeEnd: lo === 0 && hi >= maxSteps - 1 ? undefined : hi,
            playheadStep: playhead === undefined ? undefined
              : Math.min(Math.max(playhead, lo), hi) === lo ? undefined : Math.min(Math.max(playhead, lo), hi) });
        };
        return <div className="pattern-selection-knobs" aria-label="Chain selection controls">
          <CardKnob label="Start" min={1} max={maxSteps} step={1} resetValue={1} value={start + 1}
            display={(v) => `step ${v}`} title="First step of the selection each lane loops"
            onChange={(v) => setRange(v - 1, Math.max(end, v - 1))} />
          <CardKnob label="End" min={1} max={maxSteps} step={1} resetValue={maxSteps} value={end + 1}
            display={(v) => `step ${v}`} title="Last step of the selection each lane loops"
            onChange={(v) => setRange(Math.min(start, v - 1), v - 1)} />
          <CardKnob label="Playhead" min={1} max={maxSteps} step={1} resetValue={start + 1}
            value={(settings.playheadStep ?? start) + 1}
            display={(v) => `step ${v}`} title="Where Play starts, inside the Start-End selection"
            onChange={(v) => setRange(start, end, v - 1)} />
          <CardKnob label="Seed" min={0} max={9999} step={1} resetValue={0} value={settings.seed ?? 0}
            display={(v) => v === 0 ? "off" : `#${v}`}
            title="Seeded Chance: same seed, same pattern every Play"
            onChange={(v) => onChange({ ...settings, seed: v === 0 ? undefined : v })} />
        </div>;
      })()}
        <div className="pattern-toggles">
          <button type="button" className="card-action" aria-pressed={Boolean(settings.reverse)}
            title="Play steps in reverse order"
            onClick={() => onChange({ ...settings, reverse: settings.reverse ? undefined : true })}>Reverse</button>
          <button type="button" className="card-action" aria-pressed={settings.loop !== false}
            title="Loop the Chain, or play once and stop"
            onClick={() => onChange({ ...settings, loop: settings.loop === false ? undefined : false })}>Loop</button>
          <button type="button" className="card-action" aria-pressed={Boolean(settings.cue)}
            title="Wait for cue: loop the Start-End section until Exit cue, then play past it and stop"
            onClick={() => onChange({ ...settings, cue: settings.cue ? undefined : true })}>Wait cue</button>
          <button type="button" className="card-action" title="Roll a new Chance seed"
            onClick={() => onChange({ ...settings, seed: 1 + Math.floor(Math.random() * 999) })}>New seed</button>
        </div>
      </div>
      {settings.mode === "launch" && settings.columns.length > 0 && (
        <div className="pattern-launch-rows nodrag nopan nowheel" aria-label="Launch rows">
          <span>Launch row</span>
          {Array.from({ length: Math.max(...settings.columns.map((c) => c.cells.length)) },
            (_, row) => (
              <button key={row} type="button" className="card-action"
                aria-label={`Launch row ${row + 1}`}
                aria-pressed={(settings.launchRow ?? 0) === row}
                title={`Fire step ${row + 1} in every lane; each loops its whole card until another row launches`}
                onClick={() => onLaunchRow?.(row)}>{row + 1}</button>
            ))}
        </div>
      )}
      <div className="pattern-columns nodrag nopan nowheel">
        {settings.columns.map((column, columnIndex) => {
          const cellsBeats = column.cells.reduce((sum, cell) => sum + cell.beats, 0);
          let cellStart = 0;
          return (
            <section key={columnIndex}
              className={`pattern-column${column.stopped ? " pattern-column-stopped" : ""}${selected.column === columnIndex ? " pattern-column-selected" : ""}`}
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
              <header className="pattern-column-head"
                onPointerDown={(event) => {
                  // Clicking a lane selects it (its first step, or the
                  // step already selected in it) — buttons keep working.
                  if ((event.target as HTMLElement).closest("button, input, select")) return;
                  setSelected((current) => current.column === columnIndex
                    && column.cells[current.cell] ? current
                    : { column: columnIndex, cell: 0 });
                }}>
                <span className="pattern-column-title" draggable
                  title="Drag to reorder lanes"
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
                  title={column.stopped ? "Lane stopped — click to play it again" : "Stop just this lane"}
                  onClick={() => onChange(togglePatternColumnStopped(settings, columnIndex))}>
                  {column.stopped ? "▶" : "■"}
                </button>
                <button type="button" className={`card-action pattern-lane-launch${queuedLanes?.[columnIndex] ? " pattern-lane-queued" : ""}`}
                  aria-label={queuedLanes?.[columnIndex]
                    ? `Lane ${columnIndex + 1} queued to relaunch — click to cancel`
                    : `Launch lane ${columnIndex + 1}`}
                  aria-pressed={Boolean(queuedLanes?.[columnIndex])}
                  title={queuedLanes?.[columnIndex]
                    ? "Queued: relaunches from Clip start at the next step boundary — click to cancel"
                    : "Clip-launch this lane (stopped: plays it alone; playing: queues a relaunch from Clip start at the next step boundary)"}
                  onClick={() => onLaunchLane ? onLaunchLane(columnIndex)
                    : onChange({ ...settings, columns: settings.columns.map((entry, at) =>
                        ({ ...entry, stopped: at === columnIndex ? undefined : true })) })}>▶</button>
                <button type="button" className="card-action" aria-label={`Duplicate lane ${columnIndex + 1}`}
                  title="Duplicate this lane as an independent copy"
                  onClick={() => onChange(duplicatePatternColumn(settings, columnIndex))}>⧉</button>
                <button type="button" className="card-action" aria-label={`Remove column ${columnIndex + 1}`}
                  onClick={() => onChange(removePatternColumn(settings, columnIndex))}>×</button>
              </header>
              <div className="pattern-entry-field pattern-length">
                {cellsBeats === column.lengthBeats ? <span>Total</span> :
                  <button type="button" className="card-action" title="Use the sum of all steps"
                    onClick={() => onChange(updatePatternColumnLength(settings, columnIndex, cellsBeats))}>Auto</button>}
                <PatternNumberInput label={`Length for column ${columnIndex + 1}`} min={minPatternBeats}
                  max={maxLaneBeats} step={minPatternBeats} value={column.lengthBeats}
                  onCommit={(length) => onChange(updatePatternColumnLength(settings, columnIndex, length))} />
                <span>beats</span>
              </div>
              <div className="pattern-entry-field pattern-lane-range" title="Clip range for this lane only (steps, 1-based). Full range follows the Chain Start-End.">
                <span>Clip</span>
                <PatternNumberInput label={`Clip start for lane ${columnIndex + 1}`} min={1}
                  max={column.cells.length} step={1} value={chainRange(settings, column).start + 1}
                  onCommit={(start) => onChange(updatePatternColumnRange(settings, columnIndex,
                    start - 1, Math.max(chainRange(settings, column).end, start - 1)))} />
                <span>–</span>
                <PatternNumberInput label={`Clip end for lane ${columnIndex + 1}`} min={1}
                  max={column.cells.length} step={1} value={chainRange(settings, column).end + 1}
                  onCommit={(end) => onChange(updatePatternColumnRange(settings, columnIndex,
                    Math.min(chainRange(settings, column).start, end - 1), end - 1))} />
              </div>
              <div className="pattern-lane-controls nodrag nopan nowheel" aria-label={`Lane ${columnIndex + 1} controls`}>
                <label title="Lane speed divider: 2 = steps take twice as long">÷
                  <select aria-label={`Divider for lane ${columnIndex + 1}`} value={column.divider ?? 1}
                    onChange={(event) => onChange(updatePatternColumnControl(settings, columnIndex, "divider", Number(event.currentTarget.value)))}>
                    {[1, 2, 3, 4, 6, 8].map((divider) => <option key={divider} value={divider}>{divider}</option>)}
                  </select>
                </label>
                <label title="Lane Chance: probability each step sounds">%
                  <PatternNumberInput label={`Chance for lane ${columnIndex + 1}`} min={0} max={100} step={5}
                    value={column.chance ?? 100}
                    onCommit={(value) => onChange(updatePatternColumnControl(settings, columnIndex, "chance", value))} />
                </label>
                <label title="Lane Gate: how much of each step sounds">Gate
                  <PatternNumberInput label={`Gate for lane ${columnIndex + 1}`} min={5} max={100} step={5}
                    value={column.gate ?? settings.gate ?? 100}
                    onCommit={(value) => onChange(updatePatternColumnControl(settings, columnIndex, "gate", value))} />
                </label>
                <button type="button" className="card-action" aria-pressed={Boolean(column.reverse)}
                  aria-label={`Reverse lane ${columnIndex + 1}`}
                  title="Play this lane's steps in reverse order"
                  onClick={() => onChange(updatePatternColumnControl(settings, columnIndex, "reverse", !column.reverse))}>Rev</button>
              </div>
              <ol className="pattern-cells nowheel">
                {column.cells.map((cell, cellIndex) => {
                  const source = cell.cardId ? names.get(cell.cardId) : undefined;
                  const baseLabel = cell.cardId === null ? "Pause" : source ? source.name : "Missing card";
                  const occurrence = cell.cardId === null ? 0
                    : column.cells.slice(0, cellIndex).filter((entry) => entry.cardId === cell.cardId).length;
                  const label = occurrence ? `${baseLabel} ${occurrence + 1}` : baseLabel;
                  const active = playing && !column.stopped && currentCells?.[columnIndex] === cellIndex;
                  const clipped = cellStart >= column.lengthBeats;
                  const laneRange = chainRange(settings, column);
                  const outsideRange = cellIndex < laneRange.start || cellIndex > laneRange.end;
                  cellStart += cell.beats;
                  const tint = source?.color ? cardColorHex[source.color] : undefined;
                  return (
                    <li key={cellIndex}
                      className={`pattern-cell${selected.column === columnIndex && selected.cell === cellIndex ? " pattern-cell-selected" : ""}${multi.has(cellKey(columnIndex, cellIndex)) && multi.size > 1 ? " pattern-cell-multi" : ""}${active ? " pattern-cell-active" : ""}${cell.cardId === null ? " pattern-cell-pause" : ""}${cell.muted ? " pattern-cell-muted" : ""}${clipped || outsideRange ? " pattern-cell-clipped" : ""}${cellDrag?.column === columnIndex && cellDrag.cell === cellIndex ? " pattern-cell-dragging" : ""}${dropAt?.column === columnIndex && dropAt.index === cellIndex ? " pattern-cell-drop-before" : ""}${dropAt?.column === columnIndex && dropAt.index === cellIndex + 1 && cellIndex === column.cells.length - 1 ? " pattern-cell-drop-after" : ""}`}
                      style={tint ? { "--cell-tint": tint } as CSSProperties : undefined}
                      aria-current={active ? "true" : undefined} data-pattern-cell="" data-column={columnIndex} data-cell={cellIndex}
                      onPointerDown={(event) => selectCell(columnIndex, cellIndex, event.shiftKey || event.metaKey || event.ctrlKey)}>
                      {active && <span className="step-progress" ref={el => { bars.current[columnIndex] = el; }} />}
                      <span className="pattern-cell-name nodrag nopan" tabIndex={0}
                        role="button"
                        aria-pressed={selected.column === columnIndex && selected.cell === cellIndex}
                        aria-label={`Select ${label} step, drag to reorder, or Alt and arrow keys`}
                        onPointerDown={(event) => {
                          const toggle = event.shiftKey || event.metaKey || event.ctrlKey;
                          selectCell(columnIndex, cellIndex, toggle);
                          if (!toggle) cellPointerDown(event, columnIndex, cellIndex);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault(); event.stopPropagation();
                            setSelected({ column: columnIndex, cell: cellIndex });
                            return;
                          }
                          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "c") {
                            event.preventDefault(); event.stopPropagation(); copySteps(); return;
                          }
                          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "v") {
                            event.preventDefault(); event.stopPropagation(); pasteClipboard(); return;
                          }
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
                          : "Drag to move this step left, right, or to another lane"}>
                        {tint && <span className="pattern-cell-dot" aria-hidden="true" />}
                        {label}
                      </span>
                      <span className="pattern-cell-preview" aria-hidden="true">
                        <span style={{ width: `${Math.min(100, cell.beats / 8 * 100)}%` }} />
                      </span>
                      {(cell.chance !== undefined || cell.every !== undefined || cell.gate !== undefined
                        || cell.regionStart !== undefined || settings.playheadStep === cellIndex
                        || cell.lockPitch !== undefined || cell.lockLevel !== undefined || cell.lockPan !== undefined
                        || cell.note !== undefined || cell.pad !== undefined || cell.velocity !== undefined
                        || cell.playMode !== undefined || cell.offsetBeats !== undefined
                        || cell.startBar !== undefined || cell.lengthPct !== undefined
                        || (playing && cell.every !== undefined)) &&
                        <span className="pattern-cell-badges">
                          {settings.playheadStep === cellIndex && <span>▶ start</span>}
                          {cell.playMode !== undefined && <span>{cell.playMode}</span>}
                          {cell.offsetBeats !== undefined && <span>+{cell.offsetBeats} bt</span>}
                          {cell.startBar !== undefined && <span>bar {cell.startBar}</span>}
                          {cell.lengthPct !== undefined && <span>{cell.lengthPct}% long</span>}
                          {cell.regionStart !== undefined && <span>{cell.regionStart}–{cell.regionEnd}%</span>}
                          {cell.chance !== undefined && <span>{cell.chance}%</span>}
                          {cell.every !== undefined && <span>1:{cell.every}{cell.everyOffset ? `+${cell.everyOffset}` : ""}</span>}
                          {cell.note !== undefined && <span>note {cell.note}</span>}
                          {cell.pad !== undefined && <span>pad {cell.pad + 1}</span>}
                          {cell.velocity !== undefined && <span>vel {cell.velocity}%</span>}
                          {playing && cell.every !== undefined && <span>pass {currentCycles?.[columnIndex] ?? 1}</span>}
                          {cell.gate !== undefined && <span>gate {cell.gate}%</span>}
                          {cell.lockPitch !== undefined && <span>{cell.lockPitch > 0 ? "+" : ""}{cell.lockPitch}st</span>}
                          {cell.lockLevel !== undefined && <span>{cell.lockLevel > 0 ? "+" : ""}{cell.lockLevel}dB</span>}
                          {cell.lockPan !== undefined && <span>pan {cell.lockPan > 0 ? `R${cell.lockPan}` : `L${-cell.lockPan}`}</span>}
                        </span>}
                      <span className="pattern-cell-controls">
                        <button type="button" className="card-action pattern-cell-launch"
                          aria-label={`Launch Chain from ${label} in column ${columnIndex + 1}`}
                          title="Play the Chain from this step"
                          onClick={() => onPlay(cellIndex)}>▶</button>
                        <label className="pattern-entry-field">
                          <PatternNumberInput label={`Beats for ${label} in column ${columnIndex + 1}`}
                            min={minPatternBeats} max={maxPatternBeats} step={minPatternBeats} value={cell.beats / (cell.repeats ?? 1)}
                            onCommit={(beats) => resize(columnIndex, cellIndex, beats, cell.repeats ?? 1)} />
                          <span aria-hidden="true" title="Beats per pass">bt</span>
                        </label>
                        {cell.cardId && <label className="pattern-entry-field" title="Number of passes at this beat length">
                          ×<PatternNumberInput label={"Repeat " + label} min={1} max={64} step={1} value={cell.repeats ?? 1}
                            onCommit={passes => resize(columnIndex, cellIndex, cell.beats / (cell.repeats ?? 1), passes)} />
                        </label>}
                        {cell.cardId && !source && <select aria-label={`Reconnect ${label} in column ${columnIndex + 1}`}
                          value="" title="This step's card is missing — reconnect it to another card"
                          onChange={(event) => onChange(updatePatternCellCard(settings, columnIndex, cellIndex, event.currentTarget.value))}>
                          <option value="" disabled hidden>Reconnect…</option>
                          {sourceOptions}
                        </select>}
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
                  title="Append the next step"
                  onChange={(event) => addCell(columnIndex, event.currentTarget.value)}>
                  <option value="" disabled hidden>+ Step</option>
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
      </div>
      {!atColumnLimit && (
          <div className="pattern-ghost-column">
            <select aria-label="Add column" value=""
              disabled={full || sources.length === 0}
              title={sources.length ? "Start an independent parallel lane" : "Add a sound, rack, Sequencer or another Chain first"}
              onChange={(event) => addColumn(event.currentTarget.value)}>
              <option value="" disabled hidden>{settings.columns.length ? "+ Parallel lane" : "+ First step"}</option>
              {sourceOptions}
            </select>
          </div>
        )}

      {(() => {
        const column = settings.columns[selected.column];
        const cell = column?.cells[selected.cell];
        if (!column || !cell) return null;
        const source = cell.cardId ? names.get(cell.cardId) : undefined;
        const label = cell.cardId === null ? "Pause" : source ? source.name : "Missing card";
        return <div className="pattern-step-editor nodrag nopan nowheel" aria-label="Selected step controls">
          <span className="pattern-step-title">Step · {label}{multi.size > 1 ? ` · ${multi.size} selected` : ""}
            <button type="button" className="card-action" aria-label="Duplicate selected step"
              title="Duplicate this step right after itself"
              onClick={() => onChange(duplicatePatternCell(settings, selected.column, selected.cell))}>⧉</button>
            <button type="button" className="card-action" aria-label="Copy selected steps"
              title="Copy the selected step(s) — Shift-click steps to select several (Ctrl/Cmd+C)"
              onClick={copySteps}>Copy</button>
            <button type="button" className="card-action" aria-label="Paste after selected step"
              title={clipboard ? "Paste after the selected step (Ctrl/Cmd+V)" : "Copy steps or a lane first"}
              disabled={!clipboard} onClick={pasteClipboard}>Paste</button>
            <button type="button" className="card-action" aria-label="Copy lane"
              title="Copy this whole lane; Paste inserts it after this lane"
              onClick={() => setClipboard({ kind: "lane", column: { ...column, cells: column.cells.map((entry) => ({ ...entry })) } })}>Copy lane</button>
            <select aria-label="Insert step at selection" value=""
              title="Insert a step before the selected step"
              onChange={(event) => {
                const value = event.currentTarget.value;
                onChange(insertPatternCells(settings, selected.column, selected.cell,
                  [{ cardId: value === "__pause" ? null : value, beats: 1 }]));
              }}>
              <option value="" disabled hidden>+ Insert</option>
              <option value="__pause">Pause</option>
              {sourceOptions}
            </select>
          </span>
          <div className="pattern-knobs">
            <CardKnob label="Beats" ariaLabel="Step Beats" min={0.25} max={64} step={0.25} resetValue={1}
              value={cell.beats / (cell.repeats ?? 1)} display={(v) => `${v} bt`}
              onChange={(beats) => resize(selected.column, selected.cell, beats, cell.repeats ?? 1)} />
            {cell.cardId !== null && <CardKnob label="Repeats" ariaLabel="Step Repeats" min={1} max={64} step={1} resetValue={1} value={cell.repeats ?? 1}
              display={(v) => `×${v}`}
              onChange={(passes) => resize(selected.column, selected.cell, cell.beats / (cell.repeats ?? 1), passes)} />}
            {cell.cardId !== null && <>
            <ModeSegmented label="Step play mode"
              value={cell.playMode ?? (source?.sequence && cell.regionStart === undefined
                && cell.note === undefined && cell.pad === undefined ? "sequence" : "sample")}
              options={[
                { value: "sample", label: "Sample", title: "One-shot the loaded sound, ignore its Sequence" },
                { value: "sequence", label: "Sequence", title: "Run the card's own Sequence/groove for its full length, then advance" },
                { value: "gate", label: "Gate", title: "Card is live only while this step is active (Beats long)" },
              ]}
              onChange={(mode) => onChange(updatePatternCellPlayMode(
                settings, selected.column, selected.cell, mode))} />
            <CardKnob label="Offset" ariaLabel="Step Offset" min={0} max={16} step={0.25} resetValue={0} value={cell.offsetBeats ?? 0}
              display={(v) => v === 0 ? "on time" : `+${v} bt`}
              title="Beats of silence before this step's card starts"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "offsetBeats", v))} />
            <CardKnob label="Start bar" ariaLabel="Step Start bar" min={1} max={16} step={1} resetValue={1} value={cell.startBar ?? 1}
              display={(v) => `bar ${v}`}
              title="Start the card's Sequence at this bar (skip its intro)"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "startBar", v))} />
            <CardKnob label="Length" ariaLabel="Step Length" min={5} max={100} step={5} resetValue={100} value={cell.lengthPct ?? 100}
              display={(v) => v === 100 ? "whole" : `${v}%`}
              title="Play only this much of the whole card/sequence"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "lengthPct", v))} />
            <CardKnob label="Chance" ariaLabel="Step Chance" min={0} max={100} step={5} resetValue={100} value={cell.chance ?? 100}
              display={(v) => `${v}%`} title="Chance this step sounds each pass"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "chance", v))} />
            <CardKnob label="Every" ariaLabel="Step Every" min={1} max={8} step={1} resetValue={1} value={cell.every ?? 1}
              display={(v) => v === 1 ? "always" : `1:${v}`} title="Sounds only every Nth pass"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "every", v))} />
            {(cell.every ?? 1) > 1 && <CardKnob label="Every offset" ariaLabel="Step Every offset" min={0} max={(cell.every ?? 1) - 1} step={1} resetValue={0} value={cell.everyOffset ?? 0}
              display={(v) => `+${v}`} title="Every phase: offset 1 sounds on passes 2, 4, 6... for Every 2"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "everyOffset", v))} />}
            {source?.kind === "Drum rack"
              ? <CardKnob label="Pad" ariaLabel="Step Pad" min={0} max={32} step={1} resetValue={0} value={(cell.pad ?? -1) + 1}
                  display={(v) => v === 0 ? "rack" : `pad ${v}`}
                  title="Play just this pad on this step (rack = whole groove/pads in order)"
                  onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "pad", v - 1))} />
              : <CardKnob label="Note" ariaLabel="Step Note" min={-1} max={127} step={1} resetValue={-1} value={cell.note ?? -1}
                  display={(v) => v < 0 ? "root" : `${v}`}
                  title="Play this MIDI note on this step (root = loop/root note)"
                  onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "note", v))} />}
            <CardKnob label="Velocity" ariaLabel="Step Velocity" min={5} max={100} step={5} resetValue={100} value={cell.velocity ?? 100}
              display={(v) => `${v}%`} title="How hard this step plays its note/pad"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "velocity", v))} />
            <CardKnob label="Gate" ariaLabel="Step Gate" min={5} max={100} step={5} resetValue={100} value={cell.gate ?? settings.gate ?? 100}
              display={(v) => `${v}%`} title="How much of this step sounds"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "gate", v))} />
            <CardKnob label="Region start" ariaLabel="Step Region start" min={0} max={95} step={5} resetValue={0} value={cell.regionStart ?? 0}
              display={(v) => `${v}%`} title="Slice of the card this step plays, from"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "regionStart", v))} />
            <CardKnob label="Region end" ariaLabel="Step Region end" min={5} max={100} step={5} resetValue={100} value={cell.regionEnd ?? 100}
              display={(v) => `${v}%`} title="Slice of the card this step plays, to"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "regionEnd", v))} />
            <CardKnob label="Lock pitch" ariaLabel="Step Lock pitch" min={-24} max={24} step={1} resetValue={0} value={cell.lockPitch ?? 0}
              display={(v) => v === 0 ? "off" : `${v > 0 ? "+" : ""}${v} st`}
              title="P-lock: pitch offset only while this step sounds, then restored"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "lockPitch", v))} />
            <CardKnob label="Lock level" ariaLabel="Step Lock level" min={-24} max={12} step={1} resetValue={0} value={cell.lockLevel ?? 0}
              display={(v) => v === 0 ? "off" : `${v > 0 ? "+" : ""}${v} dB`}
              title="P-lock: level offset only while this step sounds, then restored"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "lockLevel", v))} />
            <CardKnob label="Lock pan" ariaLabel="Step Lock pan" min={-100} max={100} step={5} resetValue={0} value={cell.lockPan ?? 0}
              display={(v) => v === 0 ? "off" : v > 0 ? `R${v}` : `L${-v}`}
              title="P-lock: pan offset only while this step sounds, then restored"
              onChange={(v) => onChange(updatePatternCellControl(settings, selected.column, selected.cell, "lockPan", v))} />
            </>}
          </div>
          {cell.cardId !== null && <div className="pattern-region-presets">
            {([["Whole", 0, 100], ["½ A", 0, 50], ["½ B", 50, 100], ["¼ A", 0, 25], ["¼ D", 75, 100]] as const).map(([label, lo, hi]) => (
              <button key={label} type="button" className="card-action"
                aria-pressed={(cell.regionStart ?? 0) === lo && (cell.regionEnd ?? 100) === hi}
                title={`Play ${label === "Whole" ? "the whole card" : `${lo}-${hi}% of the card`} on this step`}
                onClick={() => onChange(updatePatternCellControl(
                  updatePatternCellControl(settings, selected.column, selected.cell, "regionStart", lo),
                  selected.column, selected.cell, "regionEnd", hi))}>{label}</button>
            ))}
          </div>}
        </div>;
      })()}
    </article>
  );
}
