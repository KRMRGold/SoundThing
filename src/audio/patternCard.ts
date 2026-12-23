// Pattern Card: tracker columns referencing other cards (Renoise prior
// art, squarish cells). Each column is a vertical sequence of cells and
// loops independently over its own beat length, so columns of different
// lengths keep going against each other (polymeter). A cell holds a card
// reference or a Pause (cardId null) and occupies `beats`; cells play in
// order, then silence fills any remainder of the column length. Playback
// flows seamlessly cell to cell: a card continuing into the next cell is
// neither stopped nor retriggered, and only a Pause (or Stop) silences a
// column. Nested Chains share one transport per card.
//
// Legacy shapes migrate in normalizePatternSettings:
// - format 38 flat { entries: [{ cardId, beats, repeats }] } -> one column.
// - format 39 { rows: [{ entries, beats, repeats }] } (entries beside each
//   other played together) -> transposed: entry j of every row becomes
//   column j, missing slots become Pauses, every column length is the old
//   total, so playback timing is preserved exactly.

import { isDjSync, normalizeDjSync, type DjSync } from "./tempo";
export type { DjSync };

export type PatternCell = {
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
};

export type PatternSettings = {
  columns: PatternColumn[];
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
  return { cardId: value.cardId, beats,
    ...(repeats > 1 && value.cardId && validBeats(beats / repeats) && { repeats }),
    ...(value.muted === true && { muted: true }),
    ...(value.cardId && chance !== undefined && chance < 100 && { chance }),
    ...(value.cardId && every > 1 && { every }),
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
  return { cells, lengthBeats: laneBeats(value.lengthBeats, sum),
    ...(value.stopped === true && { stopped: true }),
    ...(rangeStart !== undefined && { rangeStart }),
    ...(rangeEnd !== undefined && { rangeEnd }) };
}

function columnsFromRows(rows: unknown[]): PatternColumn[] {
  const parsed = rows.flatMap((row) => {
    if (!isRecord(row) || !Array.isArray(row.entries)) return [];
    const cardIds = row.entries.flatMap((entry) =>
      isRecord(entry) && typeof entry.cardId === "string" && entry.cardId ? [entry.cardId] : []);
    if (!cardIds.length) return [];
    return [{ cardIds, beats: normalizePatternBeats(row.beats) * normalizePatternRepeats(row.repeats) }];
  });
  if (!parsed.length) return [];
  const width = Math.max(...parsed.map((row) => row.cardIds.length));
  const total = parsed.reduce((sum, row) => sum + row.beats, 0);
  return Array.from({ length: width }, (_, columnIndex) => ({
    cells: parsed.map((row) => ({
      cardId: row.cardIds[columnIndex] ?? null,
      beats: Math.min(maxPatternBeats, row.beats),
    })),
    lengthBeats: Math.min(maxPatternBeats, Math.max(minPatternBeats, total)),
  }));
}

function columnsFromFlatEntries(entries: unknown[]): PatternColumn[] {
  const cells = entries.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.cardId !== "string" || !entry.cardId) return [];
    const beats = normalizePatternBeats(entry.beats) * normalizePatternRepeats(entry.repeats);
    return [{ cardId: entry.cardId, beats: Math.min(maxPatternBeats, beats) }];
  });
  if (!cells.length) return [];
  const total = cells.reduce((sum, cell) => sum + cell.beats, 0);
  return [{ cells, lengthBeats: Math.min(maxPatternBeats, Math.max(minPatternBeats, total)) }];
}

export function patternEntryCount(settings: PatternSettings): number {
  return settings.columns.reduce((total, column) => total + column.cells.length, 0);
}

export function normalizePatternSettings(value: unknown): PatternSettings {
  if (!isRecord(value)) return { columns: [] };
  let columns: PatternColumn[];
  if (Array.isArray(value.columns)) {
    columns = value.columns.map(normalizeColumn)
      .filter((column): column is PatternColumn => column !== undefined);
  } else if (Array.isArray(value.rows)) {
    columns = columnsFromRows(value.rows);
  } else if (Array.isArray(value.entries)) {
    columns = columnsFromFlatEntries(value.entries);
  } else {
    columns = [];
  }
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
  if (rangeStart !== undefined && rangeEnd !== undefined && rangeEnd < rangeStart) rangeEnd = rangeStart;
  const maxCells = Math.max(0, ...kept.map((c) => c.cells.length));
  if (rangeStart === 0 && (rangeEnd === undefined || rangeEnd >= maxCells - 1)) { rangeStart = undefined; rangeEnd = undefined; }
  let playheadStep = stepIndex(value.playheadStep);
  if (playheadStep !== undefined) {
    playheadStep = Math.min(Math.max(playheadStep, rangeStart ?? 0), rangeEnd ?? Math.max(0, maxCells - 1));
    if (playheadStep === (rangeStart ?? 0)) playheadStep = undefined;
  }
  const seed = typeof value.seed === "number" && Number.isFinite(value.seed) && value.seed >= 1
    ? Math.min(9999, Math.round(value.seed)) : undefined;
  const gate = clampPct(value.gate, 5);
  return { columns: kept, ...(bpm !== undefined && { bpm }), ...(sync !== undefined && { sync }),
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
    && (cell.chance === undefined || (typeof cell.chance === "number" && cell.chance >= 0 && cell.chance < 100))
    && (cell.every === undefined || (typeof cell.every === "number" && Number.isInteger(cell.every) && cell.every >= 2 && cell.every <= 8))
    && (cell.gate === undefined || (typeof cell.gate === "number" && cell.gate >= 5 && cell.gate < 100))
    && ((cell.regionStart === undefined && cell.regionEnd === undefined)
      || (typeof cell.regionStart === "number" && typeof cell.regionEnd === "number"
        && normalizeRegion(cell.regionStart, cell.regionEnd)?.start === cell.regionStart
        && normalizeRegion(cell.regionStart, cell.regionEnd)?.end === cell.regionEnd))
    && (cell.lockPitch === undefined || (typeof cell.lockPitch === "number" && Number.isInteger(cell.lockPitch) && cell.lockPitch !== 0 && cell.lockPitch >= -24 && cell.lockPitch <= 24))
    && (cell.lockLevel === undefined || (typeof cell.lockLevel === "number" && Number.isInteger(cell.lockLevel) && cell.lockLevel !== 0 && cell.lockLevel >= -24 && cell.lockLevel <= 12))
    && (cell.lockPan === undefined || (typeof cell.lockPan === "number" && Number.isInteger(cell.lockPan) && cell.lockPan !== 0 && cell.lockPan >= -100 && cell.lockPan <= 100));
}

function validLegacyTiming(value: Record<string, unknown>): boolean {
  return validBeats(value.beats)
    && typeof value.repeats === "number" && Number.isInteger(value.repeats)
    && value.repeats >= 1 && value.repeats <= maxPatternRepeats;
}

/** Strict shape check for project files; accepts every legacy shape too. */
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
  if (value.seed !== undefined && (typeof value.seed !== "number" || !Number.isInteger(value.seed) || value.seed < 1 || value.seed > 9999)) return false;
  if (Array.isArray(value.columns)) {
    if (value.columns.length > maxPatternColumns) return false;
    let total = 0;
    return value.columns.every((column) => {
      if (!isRecord(column) || !Array.isArray(column.cells)
        || column.cells.length === 0 || column.cells.length > maxPatternColumnCells
        || typeof column.lengthBeats !== "number" || column.lengthBeats <= 0 || laneBeats(column.lengthBeats) !== column.lengthBeats || !column.cells.every(validCell)
        || (column.stopped !== undefined && typeof column.stopped !== "boolean")
        || (column.rangeStart !== undefined && (typeof column.rangeStart !== "number" || !Number.isInteger(column.rangeStart) || column.rangeStart < 0 || column.rangeStart >= maxPatternColumnCells))
        || (column.rangeEnd !== undefined && (typeof column.rangeEnd !== "number" || !Number.isInteger(column.rangeEnd) || column.rangeEnd < 0 || column.rangeEnd >= maxPatternColumnCells))
        || (typeof column.rangeStart === "number" && typeof column.rangeEnd === "number" && column.rangeEnd < column.rangeStart)) return false;
      total += column.cells.length;
      return total <= maxPatternEntries;
    });
  }
  if (Array.isArray(value.rows)) {
    return value.rows.every((row) => isRecord(row) && Array.isArray(row.entries)
      && row.entries.length > 0 && validLegacyTiming(row)
      && row.entries.every((entry) => isRecord(entry)
        && typeof entry.cardId === "string" && entry.cardId.length > 0));
  }
  if (!Array.isArray(value.entries) || value.entries.length > maxPatternEntries) return false;
  return value.entries.every((entry) => isRecord(entry)
    && typeof entry.cardId === "string" && entry.cardId.length > 0
    && validLegacyTiming(entry));
}

export function patternSettingsForProject(settings: PatternSettings): unknown {
  return settings;
}

/** True when the settings need format 40 (any Pattern Card columns). */
export function patternNeedsColumnsFormat(settings: PatternSettings): boolean {
  return settings.columns.length > 0 || settings.bpm !== undefined || settings.sync === false;
}

export type PatternSegment = {
  cellIndex: number;
  cardId: string | null;
  beats: number;
  startBeats: number;
  retrigger?: boolean;
  chance?: number;
  every?: number;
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

/** True when per-lane clip ranges need format 104. */
export function patternUsesClipLaunch(settings: PatternSettings): boolean {
  return (settings.columns ?? []).some((column) =>
    column.rangeStart !== undefined || column.rangeEnd !== undefined);
}

export function expandPatternColumn(column: PatternColumn, merge = true, reverse = false,
  range?: { start: number; end: number }): PatternSegment[] {
  const sliced = range && (range.start > 0 || range.end < column.cells.length - 1);
  const lengthBeats = sliced
    ? column.cells.slice(range.start, range.end + 1).reduce((sum, cell) => sum + cell.beats, 0)
    : column.lengthBeats;
  if (column.stopped) {
    return [{ cellIndex: -1, cardId: null, beats: lengthBeats, startBeats: 0 }];
  }
  const segments: PatternSegment[] = [];
  let start = 0;
  const ordered = column.cells.map((cell, cellIndex) => ({ cell, cellIndex }))
    .filter(({ cellIndex }) => !range || (cellIndex >= range.start && cellIndex <= range.end));
  if (reverse) ordered.reverse();
  ordered.forEach(({ cell, cellIndex }) => {
    if (start >= lengthBeats) return;
    const beats = Math.min(cell.beats, lengthBeats - start);
    const cardId = cell.muted ? null : cell.cardId;
    const previous = segments[segments.length - 1];
    if (cell.repeats && cell.repeats > 1 && cardId) {
      const interval = cell.beats / cell.repeats;
      for (let pass = 0; pass < cell.repeats && pass * interval < beats; pass++) {
        segments.push({ cellIndex, cardId, beats: Math.min(interval, beats - pass * interval),
          startBeats: start + pass * interval, retrigger: true,
          ...(cell.chance !== undefined && { chance: cell.chance }),
          ...(cell.every !== undefined && { every: cell.every }),
          ...(cell.gate !== undefined && { gate: cell.gate }),
          ...(cell.regionStart !== undefined && { regionStart: cell.regionStart, regionEnd: cell.regionEnd }),
          ...(cell.lockPitch !== undefined && { lockPitch: cell.lockPitch }),
          ...(cell.lockLevel !== undefined && { lockLevel: cell.lockLevel }),
          ...(cell.lockPan !== undefined && { lockPan: cell.lockPan }) });
      }
    } else if (merge && previous && previous.cardId === cardId && cardId !== null && !previous.retrigger
      && previous.chance === cell.chance && previous.every === cell.every && previous.gate === cell.gate
      && previous.regionStart === cell.regionStart && previous.regionEnd === cell.regionEnd
      && previous.lockPitch === cell.lockPitch && previous.lockLevel === cell.lockLevel
      && previous.lockPan === cell.lockPan) {
      previous.beats += beats;
    } else {
      segments.push({ cellIndex, cardId, beats, startBeats: start,
        ...(cell.chance !== undefined && { chance: cell.chance }),
        ...(cell.every !== undefined && { every: cell.every }),
        ...(cell.gate !== undefined && { gate: cell.gate }),
        ...(cell.regionStart !== undefined && { regionStart: cell.regionStart, regionEnd: cell.regionEnd }),
        ...(cell.lockPitch !== undefined && { lockPitch: cell.lockPitch }),
        ...(cell.lockLevel !== undefined && { lockLevel: cell.lockLevel }),
        ...(cell.lockPan !== undefined && { lockPan: cell.lockPan }) });
    }
    start += cell.beats;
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
    columns: settings.columns.map((column) => ({
      lengthBeats: column.lengthBeats, rangeStart: column.rangeStart, rangeEnd: column.rangeEnd,
      cells: column.cells.map((cell) => ({ cardId: cell.cardId, beats: cell.beats, repeats: cell.repeats,
        regionStart: cell.regionStart, regionEnd: cell.regionEnd })),
    })) };
}

/** True when Chain controls/step conditionals need format 95. */
export function patternUsesControls(settings: PatternSettings): boolean {
  return settings.speed !== undefined || settings.chance !== undefined || settings.swing !== undefined
    || settings.gate !== undefined || settings.reverse === true || settings.loop === false
    || (settings.columns ?? []).some((column) => column.cells.some((cell) =>
      cell.chance !== undefined || cell.every !== undefined || cell.gate !== undefined));
}

/** True when region/range/playhead/seed need format 96. */
export function patternUsesChainV2(settings: PatternSettings): boolean {
  return settings.rangeStart !== undefined || settings.rangeEnd !== undefined
    || settings.playheadStep !== undefined || settings.seed !== undefined
    || (settings.columns ?? []).some((column) => column.cells.some((cell) => cell.regionStart !== undefined));
}

/** True when p-locks / wait-for-cue need format 101. */
export function patternUsesLocksCue(settings: PatternSettings): boolean {
  return settings.cue === true
    || (settings.columns ?? []).some((column) => column.cells.some((cell) =>
      cell.lockPitch !== undefined || cell.lockLevel !== undefined || cell.lockPan !== undefined));
}

/** Deterministic Chance roll 0-100 for a seed: same Play, same pattern. */
export function seededChanceRoll(seed: number, column: number, cell: number, cycle: number): number {
  let hash = (seed * 2654435761 + column * 40503 + cell * 65599 + cycle * 12207031) >>> 0;
  hash ^= hash << 13; hash ^= hash >>> 17; hash ^= hash << 5;
  return (hash >>> 0) % 10000 / 100;
}

/** Set one step's Chance/Every/Gate knob (defaults clear the field). */
export function updatePatternCellControl(settings: PatternSettings, columnIndex: number, cellIndex: number,
  control: "chance" | "every" | "gate" | "regionStart" | "regionEnd" | "lockPitch" | "lockLevel" | "lockPan", value: number): PatternSettings {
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
        else if (control === "every") { const v = Math.min(8, Math.max(1, Math.round(value))); if (v > 1) next.every = v; else delete next.every; }
        else { const v = Math.min(100, Math.max(control === "gate" ? 5 : 0, Math.round(value)));
          if (v < 100) next[control] = v; else delete next[control]; }
        return next;
      }) } : column) };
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
