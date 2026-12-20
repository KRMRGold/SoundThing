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
};

export type PatternColumn = {
  cells: PatternCell[];
  /** Column loop length in beats, independent of other columns. */
  lengthBeats: number;
  /** Stopped columns keep looping silently; other columns keep going. */
  stopped?: boolean;
};

export type PatternSettings = {
  columns: PatternColumn[];
  bpm?: number;
  sync?: boolean;
  djSync?: DjSync;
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

function normalizeCell(value: unknown): PatternCell | undefined {
  if (!isRecord(value)) return undefined;
  if (value.cardId !== null && (typeof value.cardId !== "string" || !value.cardId)) return undefined;
  const repeats = normalizePatternRepeats(value.repeats);
  const beats = value.cardId && typeof value.beats === "number" && validBeats(value.beats / repeats)
    ? value.beats : normalizePatternBeats(value.beats, defaultPatternCellBeats);
  return { cardId: value.cardId, beats,
    ...(repeats > 1 && value.cardId && validBeats(beats / repeats) && { repeats }),
    ...(value.muted === true && { muted: true }) };
}

function normalizeColumn(value: unknown): PatternColumn | undefined {
  if (!isRecord(value) || !Array.isArray(value.cells)) return undefined;
  const cells = value.cells.map(normalizeCell)
    .filter((cell): cell is PatternCell => cell !== undefined)
    .slice(0, maxPatternColumnCells);
  if (!cells.length) return undefined;
  const sum = cells.reduce((total, cell) => total + cell.beats, 0);
  return { cells, lengthBeats: laneBeats(value.lengthBeats, sum),
    ...(value.stopped === true && { stopped: true }) };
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
  return { columns: kept, ...(bpm !== undefined && { bpm }), ...(sync !== undefined && { sync }),
    ...(djSync && { djSync }) };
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
    && (cell.muted === undefined || typeof cell.muted === "boolean");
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
  if (Array.isArray(value.columns)) {
    if (value.columns.length > maxPatternColumns) return false;
    let total = 0;
    return value.columns.every((column) => {
      if (!isRecord(column) || !Array.isArray(column.cells)
        || column.cells.length === 0 || column.cells.length > maxPatternColumnCells
        || typeof column.lengthBeats !== "number" || column.lengthBeats <= 0 || laneBeats(column.lengthBeats) !== column.lengthBeats || !column.cells.every(validCell)
        || (column.stopped !== undefined && typeof column.stopped !== "boolean")) return false;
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
};

/**
 * One column loop as timed segments: cells in order, clipped at the
 * column length, silent remainder when cells end early. Consecutive
 * segments for the same card merge, so playback flows across the
 * boundary without stopping or retriggering (seamless advance).
 */
export function expandPatternColumn(column: PatternColumn, merge = true): PatternSegment[] {
  if (column.stopped) {
    return [{ cellIndex: -1, cardId: null, beats: column.lengthBeats, startBeats: 0 }];
  }
  const segments: PatternSegment[] = [];
  let start = 0;
  column.cells.forEach((cell, cellIndex) => {
    if (start >= column.lengthBeats) return;
    const beats = Math.min(cell.beats, column.lengthBeats - start);
    const cardId = cell.muted ? null : cell.cardId;
    const previous = segments[segments.length - 1];
    if (cell.repeats && cell.repeats > 1 && cardId) {
      const interval = cell.beats / cell.repeats;
      for (let pass = 0; pass < cell.repeats && pass * interval < beats; pass++) {
        segments.push({ cellIndex, cardId, beats: Math.min(interval, beats - pass * interval),
          startBeats: start + pass * interval, retrigger: true });
      }
    } else if (merge && previous && previous.cardId === cardId && cardId !== null && !previous.retrigger) {
      previous.beats += beats;
    } else {
      segments.push({ cellIndex, cardId, beats, startBeats: start });
    }
    start += cell.beats;
  });
  if (start < column.lengthBeats) {
    segments.push({ cellIndex: -1, cardId: null, beats: column.lengthBeats - start, startBeats: start });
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
  return settings.columns.map((column) => ({
    lengthBeats: column.lengthBeats,
    cells: column.cells.map((cell) => ({ cardId: cell.cardId, beats: cell.beats, repeats: cell.repeats })),
  }));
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
