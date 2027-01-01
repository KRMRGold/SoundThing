// Pattern Card: tracker columns referencing other cards (Renoise prior
// art, squarish cells). Each column is a vertical sequence of cells and
// loops independently over its own beat length, so columns of different
// lengths keep going against each other (polymeter). A cell holds a card
// reference or a Pause (cardId null) and occupies `beats`; cells play in
// order, then silence fills any remainder of the column length. Playback
// flows seamlessly cell to cell: a card continuing into the next cell is
// neither stopped nor retriggered, and only a Pause (or Stop) silences a
// column. Nested Chains share one transport per card.

import { isDjSync, normalizeDjSync, type DjSync } from "./tempo";
export type { DjSync };

/** How a Chain step plays its whole card:
 * sample = one-shot the loaded sound, ignore its Sequence;
 * sequence = run the card's own Sequence/groove for its full length;
 * gate = card is live only while this step is active.
 * Omit = auto (sequence when the card has one, else sample). */
export type ChainPlayMode = "sample" | "sequence" | "gate";

export type PatternCell = {
  playMode?: ChainPlayMode;
  /** Beats of silence before this step sounds (omit = 0). */
  offsetBeats?: number;
  /** Sequence/gate starts at this bar of the card's sequence (omit = 1). */
  startBar?: number;
  /** Play only this % of the whole thing (omit = 100). */
  lengthPct?: number;
  /** Referenced card, or null for an explicit Pause cell. */
  cardId: string | null;
  beats: number;
  /** Explicit passes divide the total beats into equal retrigger intervals. */
  repeats?: number;
  /** Muted cells keep their beats but sound nothing. */
  muted?: boolean;
  /** Probability 0-100 this step sounds each pass (omit = 100). */
  chance?: number;
  /** Conditional: sounds only every Nth pass, 1st pass counts (omit = 1). */
  every?: number;
  /** Phase offset for Every: 0 = 1st pass, 1 = 2nd, ... (omit = 0). */
  everyOffset?: number;
  /** Note this step plays (instrument/Synth/Device; omit = root/loop). */
  note?: number;
  /** Drum-rack pad this step plays (omit = whole rack/groove). */
  pad?: number;
  /** Step velocity % (omit = 100). */
  velocity?: number;
  /** Gate % of the step that sounds before release (omit = Chain gate). */
  gate?: number;
  /** Slice of the target card's selection this step plays, % (omit = whole). */
  regionStart?: number;
  regionEnd?: number;
  /** P-locks: offsets applied only while this step sounds, then restored. */
  lockPitch?: number;
  lockLevel?: number;
  lockPan?: number;
};

export type PatternColumn = {
  cells: PatternCell[];
  /** Column loop length in beats, independent of other columns. */
  lengthBeats: number;
  /** Stopped columns keep looping silently; other columns keep going. */
  stopped?: boolean;
  /** Per-lane clip range (0-based inclusive steps); overrides the
   * Chain-wide Start-End selection for this lane only. */
  rangeStart?: number;
  rangeEnd?: number;
  /** Lane speed divider: 2 = steps take twice as long (omit = 1). */
  divider?: number;
  /** Lane step probability % (omit = 100). */
  chance?: number;
  /** Lane default gate % (omit = Chain gate). */
  gate?: number;
  /** Play this lane's steps in reverse (XOR with Chain Reverse). */
  reverse?: boolean;
};

export type PatternSettings = {
  columns: PatternColumn[];
  /** steps (omit) = lanes play down their steps; launch = Ableton-style:
   * launching a row fires that step in every lane, each looping its own
   * length until another row launches. */
  mode?: "launch";
  /** Row launched first in launch mode (omit = 0). */
  launchRow?: number;
  bpm?: number;
  sync?: boolean;
  djSync?: DjSync;
  /** Chain speed multiplier % (omit = 100). */
  speed?: number;
  /** Global step probability % (omit = 100). */
  chance?: number;
  /** Swing %: odd steps start late (omit = 0). */
  swing?: number;
  /** Default step gate % (omit = 100). */
  gate?: number;
  /** Play every lane's steps in reverse order. */
  reverse?: boolean;
  /** false = play once through and stop (omit = loop). */
  loop?: boolean;
  /** Step selection (0-based, inclusive) each lane loops (omit = all steps). */
  rangeStart?: number;
  rangeEnd?: number;
  /** Step Play starts on, inside the selection (omit = selection start). */
  playheadStep?: number;
  /** Seed making Chance repeatable every Play (omit = live random). */
  seed?: number;
  /** Wait-for-cue: loop the Start-End section until Exit cue is pressed,
   * then play past the section to the end of each lane and stop. */
  cue?: boolean;
};

export const maxPatternEntries = 128;
export const maxPatternColumns = 16;
/** New Chains support up to six parallel columns. */
export const softMaxPatternColumns = 6;
export const maxPatternColumnCells = 64;
export const minPatternBeats = 0.25;
export const maxPatternBeats = 64;
export const maxPatternRepeats = 64;
export const maxLaneBeats = maxPatternColumnCells * maxPatternBeats * maxPatternRepeats;
function laneBeats(value: unknown, fallback = defaultPatternEntryBeats) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(maxLaneBeats, Math.max(minPatternBeats, Math.round(value * 4) / 4)) : fallback;
}

function resizedLength(column: PatternColumn, delta: number) {
  const total = column.cells.reduce((sum, cell) => sum + cell.beats, 0);
  return total === column.lengthBeats ? total + delta : column.lengthBeats;
}

export const defaultPatternEntryBeats = 4;
export const defaultPatternCellBeats = 1;
export const defaultPatternSettings: PatternSettings = { columns: [] };
export const minPatternBpm = 20;
export const maxPatternBpm = 400;

export function normalizePatternBpm(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    && value >= minPatternBpm && value <= maxPatternBpm ? value : undefined;
}

export function patternBpm(settings: PatternSettings, masterBpm: number): number {
  return settings.sync === false && settings.bpm !== undefined ? settings.bpm : masterBpm;
}

function clampPct(value: unknown, min = 0): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(100, Math.max(min, Math.round(value))) : undefined;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizePatternBeats(value: unknown, fallback = defaultPatternEntryBeats): number {
  const beats = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  const quarter = Math.round(beats / minPatternBeats) * minPatternBeats;
  return Math.min(maxPatternBeats, Math.max(minPatternBeats, quarter));
}

export function normalizePatternRepeats(value: unknown): number {
  const repeats = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 1;
  return Math.min(maxPatternRepeats, Math.max(1, repeats));
}

/** Region % pair, or undefined for the whole selection. Min slice 5%. */
export function normalizeRegion(start: unknown, end: unknown): { start: number; end: number } | undefined {
  if (typeof start !== "number" || typeof end !== "number"
    || !Number.isFinite(start) || !Number.isFinite(end)) return undefined;
  const lo = Math.min(95, Math.max(0, Math.round(start / 5) * 5));
  const hi = Math.min(100, Math.max(lo + 5, Math.round(end / 5) * 5));
  return lo <= 0 && hi >= 100 ? undefined : { start: lo, end: hi };
}

function normalizeCell(value: unknown): PatternCell | undefined {
  if (!isRecord(value)) return undefined;
  if (value.cardId !== null && (typeof value.cardId !== "string" || !value.cardId)) return undefined;
  const repeats = normalizePatternRepeats(value.repeats);
  const beats = value.cardId && typeof value.beats === "number" && validBeats(value.beats / repeats)
    ? value.beats : normalizePatternBeats(value.beats, defaultPatternCellBeats);
  const chance = clampPct(value.chance); const gate = clampPct(value.gate, 5);
  const region = normalizeRegion(value.regionStart, value.regionEnd);
  const lock = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, Math.round(v))) : 0;
  const lockPitch = lock(value.lockPitch, -24, 24);
  const lockLevel = lock(value.lockLevel, -24, 12);
  const lockPan = lock(value.lockPan, -100, 100);
  const every = typeof value.every === "number" && Number.isFinite(value.every)
    ? Math.min(8, Math.max(1, Math.round(value.every))) : 1;
  const everyOffset = typeof value.everyOffset === "number" && Number.isFinite(value.everyOffset)
    ? Math.min(7, Math.max(0, Math.round(value.everyOffset))) : 0;
  const note = typeof value.note === "number" && Number.isInteger(value.note)
    && value.note >= 0 && value.note <= 127 ? value.note : undefined;
  const pad = typeof value.pad === "number" && Number.isInteger(value.pad)
    && value.pad >= 0 && value.pad < 512 ? value.pad : undefined;
  const velocity = clampPct(value.velocity, 5);
  const playMode = value.playMode === "sample" || value.playMode === "sequence"
    || value.playMode === "gate" ? value.playMode : undefined;
  const offsetBeats = typeof value.offsetBeats === "number" && Number.isFinite(value.offsetBeats)
    ? Math.min(16, Math.max(0, Math.round(value.offsetBeats * 4) / 4)) : 0;
  const startBar = typeof value.startBar === "number" && Number.isFinite(value.startBar)
    ? Math.min(16, Math.max(1, Math.round(value.startBar))) : 1;
  const lengthPct = typeof value.lengthPct === "number" && Number.isFinite(value.lengthPct)
    ? Math.min(100, Math.max(5, Math.round(value.lengthPct / 5) * 5)) : 100;
  return { cardId: value.cardId, beats,
    ...(value.cardId && playMode && { playMode }),
    ...(value.cardId && offsetBeats > 0 && { offsetBeats }),
    ...(value.cardId && startBar > 1 && { startBar }),
    ...(value.cardId && lengthPct < 100 && { lengthPct }),
    ...(repeats > 1 && value.cardId && validBeats(beats / repeats) && { repeats }),
    ...(value.muted === true && { muted: true }),
    ...(value.cardId && chance !== undefined && chance < 100 && { chance }),
    ...(value.cardId && every > 1 && { every }),
     ...(value.cardId && every > 1 && everyOffset % every > 0 && { everyOffset: everyOffset % every }),
    ...(value.cardId && note !== undefined && pad === undefined && { note }),
    ...(value.cardId && pad !== undefined && { pad }),
    ...(value.cardId && velocity !== undefined && velocity < 100 && { velocity }),
    ...(value.cardId && gate !== undefined && gate < 100 && { gate }),
    ...(value.cardId && region && { regionStart: region.start, regionEnd: region.end }),
    ...(value.cardId && lockPitch && { lockPitch }),
    ...(value.cardId && lockLevel && { lockLevel }),
    ...(value.cardId && lockPan && { lockPan }) };
}

function normalizeColumn(value: unknown): PatternColumn | undefined {
  if (!isRecord(value) || !Array.isArray(value.cells)) return undefined;
  const cells = value.cells.map(normalizeCell)
    .filter((cell): cell is PatternCell => cell !== undefined)
    .slice(0, maxPatternColumnCells);
  if (!cells.length) return undefined;
  const sum = cells.reduce((total, cell) => total + cell.beats, 0);
  const step = (v: unknown) => typeof v === "number" && Number.isFinite(v)
    ? Math.min(cells.length - 1, Math.max(0, Math.round(v))) : undefined;
  let rangeStart = step(value.rangeStart); let rangeEnd = step(value.rangeEnd);
  if (rangeStart !== undefined && rangeEnd !== undefined && rangeEnd < rangeStart) rangeEnd = rangeStart;
  if (rangeStart === 0 && (rangeEnd === undefined || rangeEnd >= cells.length - 1)) { rangeStart = undefined; rangeEnd = undefined; }
  const divider = typeof value.divider === "number" && Number.isFinite(value.divider)
    ? Math.min(8, Math.max(1, Math.round(value.divider))) : 1;
  const laneChance = clampPct(value.chance); const laneGate = clampPct(value.gate, 5);
  return { cells, lengthBeats: laneBeats(value.lengthBeats, sum),
    ...(value.stopped === true && { stopped: true }),
    ...(divider > 1 && { divider }),
    ...(laneChance !== undefined && laneChance < 100 && { chance: laneChance }),
    ...(laneGate !== undefined && laneGate < 100 && { gate: laneGate }),
    ...(value.reverse === true && { reverse: true }),
    ...(rangeStart !== undefined && { rangeStart }),
    ...(rangeEnd !== undefined && { rangeEnd }) };
}

export function patternEntryCount(settings: PatternSettings): number {
  return settings.columns.reduce((total, column) => total + column.cells.length, 0);
}

export function normalizePatternSettings(value: unknown): PatternSettings {
  if (!isRecord(value)) return { columns: [] };
  const columns: PatternColumn[] = Array.isArray(value.columns)
    ? value.columns.map(normalizeColumn)
      .filter((column): column is PatternColumn => column !== undefined)
    : [];
  const bpm = normalizePatternBpm(value.bpm);
  const sync = typeof value.sync === "boolean" ? value.sync : undefined;
  const kept: PatternColumn[] = [];
  let total = 0;
  for (const column of columns.slice(0, maxPatternColumns)) {
    if (total >= maxPatternEntries) break;
    const cells = column.cells.slice(0, maxPatternEntries - total);
    total += cells.length;
    kept.push({ ...column, cells });
  }
  const djSync = normalizeDjSync(value.djSync);
  const speed = typeof value.speed === "number" && Number.isFinite(value.speed)
    ? Math.min(200, Math.max(25, Math.round(value.speed / 5) * 5)) : undefined;
  const chance = clampPct(value.chance); const swing = clampPct(value.swing);
  const stepIndex = (v: unknown) => typeof v === "number" && Number.isFinite(v)
    ? Math.min(maxPatternColumnCells - 1, Math.max(0, Math.round(v))) : undefined;
  let rangeStart = stepIndex(value.rangeStart); let rangeEnd = stepIndex(value.rangeEnd);
  const maxCells = Math.max(0, ...kept.map((c) => c.cells.length));
  if (rangeStart !== undefined) rangeStart = Math.min(rangeStart, Math.max(0, maxCells - 1));
  if (rangeEnd !== undefined) rangeEnd = Math.min(rangeEnd, Math.max(0, maxCells - 1));
  if (rangeStart !== undefined && rangeEnd !== undefined && rangeEnd < rangeStart) rangeEnd = rangeStart;
  if (rangeStart === 0 && (rangeEnd === undefined || rangeEnd >= maxCells - 1)) { rangeStart = undefined; rangeEnd = undefined; }
  let playheadStep = stepIndex(value.playheadStep);
  if (playheadStep !== undefined) {
    playheadStep = Math.min(Math.max(playheadStep, rangeStart ?? 0), rangeEnd ?? Math.max(0, maxCells - 1));
    if (playheadStep === (rangeStart ?? 0)) playheadStep = undefined;
  }
  const seed = typeof value.seed === "number" && Number.isFinite(value.seed) && value.seed >= 1
    ? Math.min(9999, Math.round(value.seed)) : undefined;
  const gate = clampPct(value.gate, 5);
  const launchRow = typeof value.launchRow === "number" && Number.isFinite(value.launchRow)
    ? Math.min(Math.max(0, maxCells - 1), Math.max(0, Math.round(value.launchRow))) : 0;
  return { columns: kept,
    ...(value.mode === "launch" && { mode: "launch" as const }),
    ...(value.mode === "launch" && launchRow > 0 && { launchRow }), ...(bpm !== undefined && { bpm }), ...(sync !== undefined && { sync }),
    ...(djSync && { djSync }),
    ...(speed !== undefined && speed !== 100 && { speed }),
    ...(chance !== undefined && chance < 100 && { chance }),
    ...(swing !== undefined && swing > 0 && { swing: Math.min(50, swing) }),
    ...(gate !== undefined && gate < 100 && { gate }),
    ...(value.reverse === true && { reverse: true }),
    ...(value.loop === false && { loop: false }),
    ...(rangeStart !== undefined && { rangeStart }),
    ...(rangeEnd !== undefined && { rangeEnd }),
    ...(playheadStep !== undefined && { playheadStep }),
    ...(seed !== undefined && { seed }),
    ...(value.cue === true && { cue: true }) };
}

function validBeats(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value)
    && value >= minPatternBeats && value <= maxPatternBeats
    && normalizePatternBeats(value) === value;
}

function validCell(cell: unknown): boolean {
  return isRecord(cell)
    && (cell.cardId === null || (typeof cell.cardId === "string" && cell.cardId.length > 0))
    && typeof cell.beats === "number"
    && (cell.repeats === undefined ? validBeats(cell.beats) : (cell.cardId !== null
      && cell.repeats === normalizePatternRepeats(cell.repeats) && validBeats(cell.beats / cell.repeats)))
    && (cell.muted === undefined || typeof cell.muted === "boolean")
    && (cell.playMode === undefined || cell.playMode === "sample"
      || cell.playMode === "sequence" || cell.playMode === "gate")
    && (cell.offsetBeats === undefined || (typeof cell.offsetBeats === "number"
      && cell.offsetBeats > 0 && cell.offsetBeats <= 16
      && Math.round(cell.offsetBeats * 4) / 4 === cell.offsetBeats))
    && (cell.startBar === undefined || (typeof cell.startBar === "number"
      && Number.isInteger(cell.startBar) && cell.startBar >= 2 && cell.startBar <= 16))
    && (cell.lengthPct === undefined || (typeof cell.lengthPct === "number"
      && cell.lengthPct >= 5 && cell.lengthPct < 100 && cell.lengthPct % 5 === 0))
    && (cell.chance === undefined || (typeof cell.chance === "number" && cell.chance >= 0 && cell.chance < 100))
    && (cell.every === undefined || (typeof cell.every === "number" && Number.isInteger(cell.every) && cell.every >= 2 && cell.every <= 8))
    && (cell.everyOffset === undefined || (typeof cell.everyOffset === "number" && Number.isInteger(cell.everyOffset) && cell.everyOffset >= 1 && cell.everyOffset <= 7 && cell.every !== undefined && cell.everyOffset < cell.every))
    && (cell.note === undefined || (typeof cell.note === "number" && Number.isInteger(cell.note) && cell.note >= 0 && cell.note <= 127))
    && (cell.pad === undefined || (typeof cell.pad === "number" && Number.isInteger(cell.pad) && cell.pad >= 0 && cell.pad < 512))
    && !(cell.note !== undefined && cell.pad !== undefined)
    && (cell.velocity === undefined || (typeof cell.velocity === "number" && cell.velocity >= 5 && cell.velocity < 100))
    && (cell.gate === undefined || (typeof cell.gate === "number" && cell.gate >= 5 && cell.gate < 100))
    && ((cell.regionStart === undefined && cell.regionEnd === undefined)
      || (typeof cell.regionStart === "number" && typeof cell.regionEnd === "number"
        && normalizeRegion(cell.regionStart, cell.regionEnd)?.start === cell.regionStart
        && normalizeRegion(cell.regionStart, cell.regionEnd)?.end === cell.regionEnd))
    && (cell.lockPitch === undefined || (typeof cell.lockPitch === "number" && Number.isInteger(cell.lockPitch) && cell.lockPitch !== 0 && cell.lockPitch >= -24 && cell.lockPitch <= 24))
    && (cell.lockLevel === undefined || (typeof cell.lockLevel === "number" && Number.isInteger(cell.lockLevel) && cell.lockLevel !== 0 && cell.lockLevel >= -24 && cell.lockLevel <= 12))
    && (cell.lockPan === undefined || (typeof cell.lockPan === "number" && Number.isInteger(cell.lockPan) && cell.lockPan !== 0 && cell.lockPan >= -100 && cell.lockPan <= 100));
}

/** Strict shape check for project files (columns shape only). */
export function isPatternSettings(value: unknown): value is PatternSettings {
  if (!isRecord(value)) return false;
  if (value.bpm !== undefined && normalizePatternBpm(value.bpm) === undefined) return false;
  if (value.sync !== undefined && typeof value.sync !== "boolean") return false;
  if (value.djSync !== undefined && !isDjSync(value.djSync)) return false;
  if (value.speed !== undefined && (typeof value.speed !== "number" || value.speed < 25 || value.speed > 200)) return false;
  if (value.chance !== undefined && (typeof value.chance !== "number" || value.chance < 0 || value.chance >= 100)) return false;
  if (value.swing !== undefined && (typeof value.swing !== "number" || value.swing <= 0 || value.swing > 50)) return false;
  if (value.gate !== undefined && (typeof value.gate !== "number" || value.gate < 5 || value.gate >= 100)) return false;
  if (value.reverse !== undefined && value.reverse !== true) return false;
  if (value.loop !== undefined && value.loop !== false) return false;
  for (const key of ["rangeStart", "rangeEnd", "playheadStep"] as const) {
    const v = value[key];
    if (v !== undefined && (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v >= maxPatternColumnCells)) return false;
  }
  if (typeof value.rangeStart === "number" && typeof value.rangeEnd === "number" && value.rangeEnd < value.rangeStart) return false;
  if (value.cue !== undefined && value.cue !== true) return false;
  if (value.mode !== undefined && value.mode !== "launch") return false;
  if (value.launchRow !== undefined && (value.mode !== "launch"
    || typeof value.launchRow !== "number" || !Number.isInteger(value.launchRow)
    || value.launchRow < 1 || value.launchRow >= maxPatternColumnCells)) return false;
  if (value.seed !== undefined && (typeof value.seed !== "number" || !Number.isInteger(value.seed) || value.seed < 1 || value.seed > 9999)) return false;
  if (!Array.isArray(value.columns) || value.columns.length > maxPatternColumns) return false;
  let total = 0;
  return value.columns.every((column) => {
    if (!isRecord(column) || !Array.isArray(column.cells)
      || column.cells.length === 0 || column.cells.length > maxPatternColumnCells
      || typeof column.lengthBeats !== "number" || column.lengthBeats <= 0 || laneBeats(column.lengthBeats) !== column.lengthBeats || !column.cells.every(validCell)
      || (column.stopped !== undefined && typeof column.stopped !== "boolean")
      || (column.divider !== undefined && !(typeof column.divider === "number" && Number.isInteger(column.divider) && column.divider >= 2 && column.divider <= 8))
      || (column.chance !== undefined && !(typeof column.chance === "number" && column.chance >= 0 && column.chance < 100))
      || (column.gate !== undefined && !(typeof column.gate === "number" && column.gate >= 5 && column.gate < 100))
      || (column.reverse !== undefined && column.reverse !== true)
      || (column.rangeStart !== undefined && (typeof column.rangeStart !== "number" || !Number.isInteger(column.rangeStart) || column.rangeStart < 0 || column.rangeStart >= maxPatternColumnCells))
      || (column.rangeEnd !== undefined && (typeof column.rangeEnd !== "number" || !Number.isInteger(column.rangeEnd) || column.rangeEnd < 0 || column.rangeEnd >= maxPatternColumnCells))
      || (typeof column.rangeStart === "number" && typeof column.rangeEnd === "number" && column.rangeEnd < column.rangeStart)) return false;
    total += column.cells.length;
    return total <= maxPatternEntries;
  });
}

export type PatternSegment = {
  cellIndex: number;
  cardId: string | null;
  beats: number;
  startBeats: number;
  playMode?: ChainPlayMode;
  /** Silence at the start of this segment before the card sounds. */
  offsetBeats?: number;
  startBar?: number;
  lengthPct?: number;
  retrigger?: boolean;
  chance?: number;
  every?: number;
  everyOffset?: number;
  note?: number;
  pad?: number;
  velocity?: number;
  gate?: number;
  regionStart?: number;
  regionEnd?: number;
  /** P-locks: offsets applied only while this step sounds, then restored. */
  lockPitch?: number;
  lockLevel?: number;
  lockPan?: number;
};

/**
 * One column loop as timed segments: cells in order, clipped at the
 * column length, silent remainder when cells end early. Consecutive
 * segments for the same card merge, so playback flows across the
 * boundary without stopping or retriggering (seamless advance).
 */
/** Inclusive step selection for one lane, clamped to its cells. */
export function chainRange(settings: PatternSettings, column: PatternColumn): { start: number; end: number } {
  const last = Math.max(0, column.cells.length - 1);
  const start = Math.min(column.rangeStart ?? settings.rangeStart ?? 0, last);
  return { start, end: Math.min(Math.max(column.rangeEnd ?? settings.rangeEnd ?? last, start), last) };
}

/** Set one lane's clip range; full range clears back to Chain-wide. */
export function updatePatternColumnRange(settings: PatternSettings, columnIndex: number,
  rangeStart: number, rangeEnd: number): PatternSettings {
  const column = settings.columns[columnIndex];
  if (!column) return settings;
  const lo = Math.min(column.cells.length - 1, Math.max(0, Math.round(Math.min(rangeStart, rangeEnd))));
  const hi = Math.min(column.cells.length - 1, Math.max(lo, Math.round(Math.max(rangeStart, rangeEnd))));
  const full = lo === 0 && hi >= column.cells.length - 1;
  return { ...settings, columns: settings.columns.map((entry, index) => index === columnIndex
    ? { ...entry, rangeStart: full ? undefined : lo, rangeEnd: full ? undefined : hi } : entry) };
}

/** Explicit independent copy of a lane (clip-launch duplicate). */
export function duplicatePatternColumn(settings: PatternSettings, columnIndex: number): PatternSettings {
  const column = settings.columns[columnIndex];
  if (!column || settings.columns.length >= softMaxPatternColumns || !canAdd(settings)) return settings;
  const copy = { ...column, cells: column.cells.map((cell) => ({ ...cell })) };
  return { ...settings, columns: [...settings.columns.slice(0, columnIndex + 1), copy,
    ...settings.columns.slice(columnIndex + 1)] };
}

/** Reconnect a missing-target step to another card. */
export function updatePatternCellCard(settings: PatternSettings, columnIndex: number,
  cellIndex: number, cardId: string): PatternSettings {
  if (!cardId || !settings.columns[columnIndex]?.cells[cellIndex]) return settings;
  return { ...settings, columns: settings.columns.map((column, index) => index === columnIndex
    ? { ...column, cells: column.cells.map((cell, at) => at === cellIndex ? { ...cell, cardId } : cell) }
    : column) };
}

/** Whole-card length in beats for a Chain target, when known. */
export type ChainCycleBeats = (cardId: string) => number | undefined;

/** One pass of a step, in beats. Sequence mode runs the card's own
 * Sequence/groove full length (cycleBeats) instead of the step's bt;
 * Length % plays only that fraction of the whole thing; Start bar
 * skips into it, so the window is [startBar-1 bars, Length %]. */
export function chainStepPassBeats(cell: PatternCell, cycleBeats?: ChainCycleBeats): number {
  const repeats = Math.max(1, cell.repeats ?? 1);
  const cycle = cell.cardId && cell.playMode === "sequence" ? cycleBeats?.(cell.cardId) : undefined;
  const whole = cycle !== undefined && cycle > 0 ? cycle : cell.beats / repeats;
  const end = whole * (cell.lengthPct ?? 100) / 100;
  const skip = cell.playMode !== "sample" ? ((cell.startBar ?? 1) - 1) * 4 : 0;
  return Math.max(minPatternBeats, end - skip);
}

/** Total beats a step occupies in its lane: offset silence, then
 * Repeat passes of the whole thing. */
export function chainStepBeats(cell: PatternCell, cycleBeats?: ChainCycleBeats): number {
  if (!cell.cardId) return cell.beats;
  return (cell.offsetBeats ?? 0)
    + chainStepPassBeats(cell, cycleBeats) * Math.max(1, cell.repeats ?? 1);
}

export function expandPatternColumn(column: PatternColumn, merge = true, reverse = false,
  range?: { start: number; end: number },
  options?: { cycleBeats?: ChainCycleBeats; launchRow?: number }): PatternSegment[] {
  const cycleBeats = options?.cycleBeats;
  const launchRow = options?.launchRow;
  const sliced = range && (range.start > 0 || range.end < column.cells.length - 1);
  const autoTotal = column.lengthBeats
    === column.cells.reduce((sum, cell) => sum + cell.beats, 0);
  const lengthBeats = launchRow !== undefined
    ? (column.cells[launchRow] ? chainStepBeats(column.cells[launchRow], cycleBeats) : 4)
    : sliced
      ? column.cells.slice(range.start, range.end + 1)
        .reduce((sum, cell) => sum + chainStepBeats(cell, cycleBeats), 0)
      : autoTotal
        ? column.cells.reduce((sum, cell) => sum + chainStepBeats(cell, cycleBeats), 0)
        : column.lengthBeats;
  if (column.stopped) {
    return [{ cellIndex: -1, cardId: null, beats: lengthBeats, startBeats: 0 }];
  }
  const segments: PatternSegment[] = [];
  let start = 0;
  const ordered = column.cells.map((cell, cellIndex) => ({ cell, cellIndex }))
    .filter(({ cellIndex }) => launchRow !== undefined
      ? cellIndex === launchRow
      : !range || (cellIndex >= range.start && cellIndex <= range.end));
  if (reverse && launchRow === undefined) ordered.reverse();
  if (launchRow !== undefined && !ordered.length) {
    return [{ cellIndex: -1, cardId: null, beats: lengthBeats, startBeats: 0 }];
  }
  ordered.forEach(({ cell, cellIndex }) => {
    if (start >= lengthBeats) return;
    const total = chainStepBeats(cell, cycleBeats);
    const beats = Math.min(total, lengthBeats - start);
    const cardId = cell.muted ? null : cell.cardId;
    const previous = segments[segments.length - 1];
    const fields = {
      ...(cell.playMode !== undefined && { playMode: cell.playMode }),
      ...(cell.startBar !== undefined && { startBar: cell.startBar }),
      ...(cell.lengthPct !== undefined && { lengthPct: cell.lengthPct }),
      ...(cell.chance !== undefined && { chance: cell.chance }),
      ...(cell.every !== undefined && { every: cell.every }),
      ...(cell.everyOffset !== undefined && { everyOffset: cell.everyOffset }),
      ...(cell.note !== undefined && { note: cell.note }),
      ...(cell.pad !== undefined && { pad: cell.pad }),
      ...(cell.velocity !== undefined && { velocity: cell.velocity }),
      ...(cell.gate !== undefined && { gate: cell.gate }),
      ...(cell.regionStart !== undefined && { regionStart: cell.regionStart, regionEnd: cell.regionEnd }),
      ...(cell.lockPitch !== undefined && { lockPitch: cell.lockPitch }),
      ...(cell.lockLevel !== undefined && { lockLevel: cell.lockLevel }),
      ...(cell.lockPan !== undefined && { lockPan: cell.lockPan }),
    };
    if (cell.repeats && cell.repeats > 1 && cardId) {
      const pass = chainStepPassBeats(cell, cycleBeats);
      const offset = cell.offsetBeats ?? 0;
      for (let at = 0; at < cell.repeats; at++) {
        const segBeats = pass + (at === 0 ? offset : 0);
        const segStart = start + (at === 0 ? 0 : offset + at * pass);
        if (segStart >= start + beats) break;
        segments.push({ cellIndex, cardId,
          beats: Math.min(segBeats, start + beats - segStart),
          startBeats: segStart, retrigger: true,
          ...(at === 0 && offset > 0 && { offsetBeats: offset }), ...fields });
      }
    } else if (merge && previous && previous.cardId === cardId && cardId !== null && !previous.retrigger
      && !cell.offsetBeats && previous.playMode === cell.playMode
      && previous.startBar === cell.startBar && previous.lengthPct === cell.lengthPct
      && previous.chance === cell.chance && previous.every === cell.every
      && previous.everyOffset === cell.everyOffset && previous.note === cell.note
      && previous.pad === cell.pad && previous.velocity === cell.velocity && previous.gate === cell.gate
      && previous.regionStart === cell.regionStart && previous.regionEnd === cell.regionEnd
      && previous.lockPitch === cell.lockPitch && previous.lockLevel === cell.lockLevel
      && previous.lockPan === cell.lockPan) {
      previous.beats += beats;
    } else {
      segments.push({ cellIndex, cardId, beats, startBeats: start,
        ...(cell.cardId && cell.offsetBeats ? { offsetBeats: cell.offsetBeats } : {}),
        ...fields });
    }
    start += total;
  });
  if (start < lengthBeats) {
    segments.push({ cellIndex: -1, cardId: null, beats: lengthBeats - start, startBeats: start });
  }
  return segments;
}

export function patternCellAtBeat(column: PatternColumn, beat: number): number {
  const position = ((beat % column.lengthBeats) + column.lengthBeats) % column.lengthBeats;
  let start = 0;
  for (let index = 0; index < column.cells.length; index += 1) {
    if (position < start + column.cells[index].beats) return index;
    start += column.cells[index].beats;
  }
  return -1;
}

export function patternStepSeconds(beats: number, bpm: number): number {
  return beats * 60 / bpm;
}

export function patternTotalBeats(settings: PatternSettings): number {
  return settings.columns.reduce((max, column) => Math.max(max, column.lengthBeats), 0);
}

function canAdd(settings: PatternSettings): boolean {
  return patternEntryCount(settings) < maxPatternEntries;
}

export function addPatternColumn(settings: PatternSettings, cardId: string | null): PatternSettings {
  if ((cardId !== null && !cardId) || settings.columns.length >= softMaxPatternColumns || !canAdd(settings)) {
    return settings;
  }
  return {
    ...settings,
    columns: [...settings.columns, {
      cells: [{ cardId, beats: defaultPatternCellBeats }],
      lengthBeats: defaultPatternCellBeats,
    }],
  };
}

export function addPatternCell(
  settings: PatternSettings, columnIndex: number, cardId: string | null,
): PatternSettings {
  const column = settings.columns[columnIndex];
  if ((cardId !== null && !cardId) || !column
    || column.cells.length >= maxPatternColumnCells || !canAdd(settings)) return settings;
  return {
    ...settings,
    columns: settings.columns.map((entry, index) => index === columnIndex
      ? {
        ...entry,
        cells: [...entry.cells, { cardId, beats: defaultPatternCellBeats }],
        lengthBeats: resizedLength(entry, defaultPatternCellBeats),
      }
      : entry),
  };
}

export function updatePatternColumnLength(
  settings: PatternSettings, columnIndex: number, lengthBeats: number,
): PatternSettings {
  if (!settings.columns[columnIndex]) return settings;
  return {
    ...settings,
    columns: settings.columns.map((column, index) => index === columnIndex
      ? { ...column, lengthBeats: laneBeats(lengthBeats) } : column),
  };
}

export function updatePatternCellBeats(
  settings: PatternSettings, columnIndex: number, cellIndex: number, beats: number, passes = 1,
): PatternSettings {
  const column = settings.columns[columnIndex];
  if (!column?.cells[cellIndex]) return settings;
  const repeats = column.cells[cellIndex].cardId ? normalizePatternRepeats(passes) : 1;
  const nextBeats = normalizePatternBeats(beats, defaultPatternCellBeats) * repeats;
  return {
    ...settings,
    columns: settings.columns.map((entry, index) => index === columnIndex
      ? {
        ...entry,
        cells: entry.cells.map((cell, at) => at === cellIndex
          ? { ...cell, beats: nextBeats, repeats: repeats > 1 ? repeats : undefined } : cell),
        lengthBeats: resizedLength(entry, nextBeats - entry.cells[cellIndex].beats),
      }
      : entry),
  };
}

export function togglePatternCellMuted(
  settings: PatternSettings, columnIndex: number, cellIndex: number,
): PatternSettings {
  if (!settings.columns[columnIndex]?.cells[cellIndex]) return settings;
  return {
    ...settings,
    columns: settings.columns.map((column, index) => index === columnIndex
      ? {
        ...column,
        cells: column.cells.map((cell, at) => at === cellIndex
          ? { ...cell, muted: cell.muted ? undefined : true } : cell),
      }
      : column),
  };
}

export function togglePatternColumnStopped(
  settings: PatternSettings, columnIndex: number,
): PatternSettings {
  if (!settings.columns[columnIndex]) return settings;
  return {
    ...settings,
    columns: settings.columns.map((column, index) => index === columnIndex
      ? { ...column, stopped: column.stopped ? undefined : true } : column),
  };
}

/** Settings with mute/stop flags removed, for structural comparison. */
export function patternStructure(settings: PatternSettings): unknown {
  return { rangeStart: settings.rangeStart, rangeEnd: settings.rangeEnd,
    mode: settings.mode, launchRow: settings.launchRow,
    columns: settings.columns.map((column) => ({
      lengthBeats: column.lengthBeats, rangeStart: column.rangeStart, rangeEnd: column.rangeEnd,
      cells: column.cells.map((cell) => ({ cardId: cell.cardId, beats: cell.beats, repeats: cell.repeats,
        playMode: cell.playMode, offsetBeats: cell.offsetBeats, startBar: cell.startBar,
        lengthPct: cell.lengthPct,
        regionStart: cell.regionStart, regionEnd: cell.regionEnd })),
    })) };
}

/** Deterministic Chance roll 0-100 for a seed: same Play, same pattern. */
export function seededChanceRoll(seed: number, column: number, cell: number, cycle: number): number {
  let hash = (seed * 2654435761 + column * 40503 + cell * 65599 + cycle * 12207031) >>> 0;
  hash ^= hash << 13; hash ^= hash >>> 17; hash ^= hash << 5;
  return (hash >>> 0) % 10000 / 100;
}

/** Set one step's Chance/Every/Gate knob (defaults clear the field). */
export function updatePatternCellControl(settings: PatternSettings, columnIndex: number, cellIndex: number,
  control: "chance" | "every" | "everyOffset" | "note" | "pad" | "velocity" | "gate" | "regionStart" | "regionEnd" | "lockPitch" | "lockLevel" | "lockPan" | "offsetBeats" | "startBar" | "lengthPct", value: number): PatternSettings {
  if (!settings.columns[columnIndex]?.cells[cellIndex]) return settings;
  return { ...settings, columns: settings.columns.map((column, index) => index === columnIndex
    ? { ...column, cells: column.cells.map((cell, at) => {
        if (at !== cellIndex) return cell;
        const next = { ...cell };
        if (control === "regionStart" || control === "regionEnd") {
          const region = normalizeRegion(
            control === "regionStart" ? value : cell.regionStart ?? 0,
            control === "regionEnd" ? value : cell.regionEnd ?? 100);
          if (region) { next.regionStart = region.start; next.regionEnd = region.end; }
          else { delete next.regionStart; delete next.regionEnd; }
        }
        else if (control.startsWith("lock")) {
          const ranges = { lockPitch: [-24, 24], lockLevel: [-24, 12], lockPan: [-100, 100] } as const;
          const [lo, hi] = ranges[control as keyof typeof ranges];
          const v = Math.min(hi, Math.max(lo, Math.round(value)));
          if (v !== 0) next[control as "lockPitch"] = v; else delete next[control as "lockPitch"];
        }
        else if (control === "every") { const v = Math.min(8, Math.max(1, Math.round(value)));
          if (v > 1) { next.every = v; if ((next.everyOffset ?? 0) >= v) delete next.everyOffset; }
          else { delete next.every; delete next.everyOffset; } }
        else if (control === "everyOffset") { const every = next.every ?? 1;
          const v = every > 1 ? ((Math.round(value) % every) + every) % every : 0;
          if (v > 0) next.everyOffset = v; else delete next.everyOffset; }
        else if (control === "note") { const v = Math.round(value);
          if (v >= 0 && v <= 127) { next.note = v; delete next.pad; } else delete next.note; }
        else if (control === "pad") { const v = Math.round(value);
          if (v >= 0 && v < 512) { next.pad = v; delete next.note; } else delete next.pad; }
        else if (control === "offsetBeats") { const v = Math.min(16, Math.max(0, Math.round(value * 4) / 4));
          if (v > 0) next.offsetBeats = v; else delete next.offsetBeats; }
        else if (control === "startBar") { const v = Math.min(16, Math.max(1, Math.round(value)));
          if (v > 1) next.startBar = v; else delete next.startBar; }
        else if (control === "lengthPct") { const v = Math.min(100, Math.max(5, Math.round(value / 5) * 5));
          if (v < 100) next.lengthPct = v; else delete next.lengthPct; }
        else if (control === "velocity") { const v = Math.min(100, Math.max(5, Math.round(value)));
          if (v < 100) next.velocity = v; else delete next.velocity; }
        else { const v = Math.min(100, Math.max(control === "gate" ? 5 : 0, Math.round(value)));
          if (v < 100) next[control] = v; else delete next[control]; }
        return next;
      }) } : column) };
}

/** Set one step's whole-card play mode (Sample / Sequence / Gate). */
export function updatePatternCellPlayMode(settings: PatternSettings, columnIndex: number,
  cellIndex: number, playMode: ChainPlayMode): PatternSettings {
  if (!settings.columns[columnIndex]?.cells[cellIndex]?.cardId) return settings;
  return { ...settings, columns: settings.columns.map((column, index) => index === columnIndex
    ? { ...column, cells: column.cells.map((cell, at) =>
        at === cellIndex ? { ...cell, playMode } : cell) } : column) };
}

/** Steps (lanes play down) vs Launch (rows launch together, Ableton-style). */
export function updatePatternMode(settings: PatternSettings,
  mode: "steps" | "launch", launchRow = 0): PatternSettings {
  if (mode === "steps") {
    if (!settings.mode) return settings;
    const next = { ...settings };
    delete next.mode; delete next.launchRow;
    return next;
  }
  const row = Math.min(63, Math.max(0, Math.round(launchRow)));
  return { ...settings, mode: "launch", launchRow: row > 0 ? row : undefined };
}

/** Independent copy of a step, inserted right after it. */
export function duplicatePatternCell(settings: PatternSettings, columnIndex: number,
  cellIndex: number): PatternSettings {
  const column = settings.columns[columnIndex];
  if (!column?.cells[cellIndex] || column.cells.length >= maxPatternColumnCells
    || !canAdd(settings)) return settings;
  return { ...settings, columns: settings.columns.map((entry, index) => index === columnIndex
    ? { ...entry, cells: [...entry.cells.slice(0, cellIndex + 1),
        { ...entry.cells[cellIndex] }, ...entry.cells.slice(cellIndex + 1)],
        lengthBeats: resizedLength(entry, entry.cells[cellIndex].beats) }
    : entry) };
}


/** Does an Every conditional sound on this 1-based pass? Offset
 * shifts the phase: Every 2 offset 1 sounds on passes 2, 4, 6... */
export function patternEverySounds(every: number | undefined,
  everyOffset: number | undefined, cycle: number): boolean {
  if (!every || every <= 1) return true;
  const offset = ((everyOffset ?? 0) % every + every) % every;
  return (cycle - 1 - offset) % every === 0;
}

/** Lane divider/Chance/Gate/Reverse (defaults clear the field). */
export function updatePatternColumnControl(settings: PatternSettings, columnIndex: number,
  control: "divider" | "chance" | "gate" | "reverse", value: number | boolean): PatternSettings {
  const column = settings.columns[columnIndex];
  if (!column) return settings;
  const next = { ...column };
  if (control === "reverse") { if (value) next.reverse = true; else delete next.reverse; }
  else if (control === "divider") { const v = Math.min(8, Math.max(1, Math.round(Number(value))));
    if (v > 1) next.divider = v; else delete next.divider; }
  else { const v = Math.min(100, Math.max(control === "gate" ? 5 : 0, Math.round(Number(value))));
    if (v < 100) next[control] = v; else delete next[control]; }
  if (JSON.stringify(next) === JSON.stringify(column)) return settings;
  return { ...settings, columns: settings.columns.map((entry, index) =>
    index === columnIndex ? next : entry) };
}

/** Insert copied steps at an index in a lane (paste / insert-at-selection). */
export function insertPatternCells(settings: PatternSettings, columnIndex: number,
  index: number, cells: readonly PatternCell[]): PatternSettings {
  const column = settings.columns[columnIndex];
  if (!column || !cells.length) return settings;
  const room = Math.min(maxPatternColumnCells - column.cells.length,
    maxPatternEntries - patternEntryCount(settings));
  const copies = cells.slice(0, Math.max(0, room)).map((cell) => ({ ...cell }));
  if (!copies.length) return settings;
  const at = Math.min(column.cells.length, Math.max(0, Math.round(index)));
  const beats = copies.reduce((sum, cell) => sum + cell.beats, 0);
  return { ...settings, columns: settings.columns.map((entry, atColumn) =>
    atColumn === columnIndex ? { ...entry,
      cells: [...entry.cells.slice(0, at), ...copies, ...entry.cells.slice(at)],
      lengthBeats: resizedLength(entry, beats) } : entry) };
}

/** Paste a copied lane after `afterIndex` (or at the end). */
export function pastePatternColumn(settings: PatternSettings, column: PatternColumn,
  afterIndex = settings.columns.length - 1): PatternSettings {
  if (settings.columns.length >= softMaxPatternColumns || !column.cells.length
    || patternEntryCount(settings) + column.cells.length > maxPatternEntries) return settings;
  const copy = { ...column, cells: column.cells.map((cell) => ({ ...cell })) };
  const at = Math.min(settings.columns.length, Math.max(0, afterIndex + 1));
  return { ...settings, columns: [...settings.columns.slice(0, at), copy,
    ...settings.columns.slice(at)] };
}

export function removePatternCell(
  settings: PatternSettings, columnIndex: number, cellIndex: number,
): PatternSettings {
  const column = settings.columns[columnIndex];
  if (!column?.cells[cellIndex]) return settings;
  const columns = settings.columns.flatMap((entry, index) => {
    if (index !== columnIndex) return [entry];
    const cells = entry.cells.filter((_, at) => at !== cellIndex);
    return cells.length ? [{ ...entry, cells, lengthBeats: resizedLength(entry, -entry.cells[cellIndex].beats) }] : [];
  });
  return { ...settings, columns };
}

export function removePatternColumn(settings: PatternSettings, columnIndex: number): PatternSettings {
  if (!settings.columns[columnIndex]) return settings;
  return { ...settings, columns: settings.columns.filter((_, index) => index !== columnIndex) };
}

export function movePatternColumn(settings: PatternSettings, from: number, to: number): PatternSettings {
  if (!settings.columns[from] || to < 0 || to >= settings.columns.length || from === to) return settings;
  const columns = settings.columns.slice();
  const [column] = columns.splice(from, 1);
  columns.splice(to, 0, column);
  return { ...settings, columns };
}

export function movePatternCell(
  settings: PatternSettings, columnIndex: number, from: number, to: number,
): PatternSettings {
  const column = settings.columns[columnIndex];
  if (!column?.cells[from] || to < 0 || to >= column.cells.length || from === to) return settings;
  const cells = column.cells.slice();
  const [cell] = cells.splice(from, 1);
  cells.splice(to, 0, cell);
  return {
    ...settings,
    columns: settings.columns.map((entry, index) => index === columnIndex ? { ...entry, cells } : entry),
  };
}

/**
 * Move a cell to an insert position in any column (0..cells.length).
 * Cross-column moves keep beats/mute; an emptied source column is
 * removed, like removePatternCell. Target Length grows to fit unless
 * it was already clipping on purpose.
 */
export function movePatternCellTo(
  settings: PatternSettings,
  fromColumn: number, fromCell: number,
  toColumn: number, toIndex: number,
): PatternSettings {
  const source = settings.columns[fromColumn];
  const target = settings.columns[toColumn];
  const cell = source?.cells[fromCell];
  if (!cell || !target || toIndex < 0 || toIndex > target.cells.length) return settings;
  if (fromColumn === toColumn && (toIndex === fromCell || toIndex === fromCell + 1)) return settings;
  if (fromColumn !== toColumn && target.cells.length >= maxPatternColumnCells) return settings;
  const columns = settings.columns.map((column) => ({ ...column, cells: column.cells.slice() }));
  if (fromColumn !== toColumn) columns[fromColumn].lengthBeats = resizedLength(source, -cell.beats);
  columns[fromColumn].cells.splice(fromCell, 1);
  let insertColumn = toColumn;
  let insertIndex = toIndex;
  if (fromColumn === toColumn && toIndex > fromCell) insertIndex -= 1;
  if (fromColumn !== toColumn && columns[fromColumn].cells.length === 0) {
    columns.splice(fromColumn, 1);
    if (toColumn > fromColumn) insertColumn -= 1;
  }
  const dest = columns[insertColumn];
  if (fromColumn !== toColumn) dest.lengthBeats = resizedLength(target, cell.beats);
  dest.cells.splice(insertIndex, 0, cell);
  return { ...settings, columns };
}
