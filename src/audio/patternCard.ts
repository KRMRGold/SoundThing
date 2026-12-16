// Pattern Card: an ordered sequence of rows referencing other cards.
// Entries side by side in one row trigger together (Renoise-style tracks
// in a pattern); rows advance in sequence and loop. A row plays for
// `beats` beats at the master BPM, `repeats` times, then the next row
// starts. Source cards stay where they are; entries only reference them
// by id. No nesting: an entry may not reference another Pattern Card.
//
// Legacy shape (format 38): { entries: [{ cardId, beats, repeats }] } —
// each entry was its own row. normalizePatternSettings migrates it.

export type PatternEntry = {
  cardId: string;
};

export type PatternRow = {
  entries: PatternEntry[];
  beats: number;
  repeats: number;
};

export type PatternSettings = {
  rows: PatternRow[];
  /** Card BPM, used when sync is off. Defaults to following the master. */
  bpm?: number;
  /** Follow the master BPM (default true). */
  sync?: boolean;
};

export const maxPatternEntries = 64;
export const maxPatternRows = 64;
export const maxPatternRowEntries = 16;
export const minPatternBeats = 0.25;
export const maxPatternBeats = 64;
export const maxPatternRepeats = 64;
export const defaultPatternEntryBeats = 4;

export const defaultPatternSettings: PatternSettings = { rows: [] };
export const minPatternBpm = 20;
export const maxPatternBpm = 400;

export function normalizePatternBpm(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    && value >= minPatternBpm && value <= maxPatternBpm ? value : undefined;
}

/** BPM playback uses: the card's own when sync is off, else the master. */
export function patternBpm(settings: PatternSettings, masterBpm: number): number {
  return settings.sync === false && settings.bpm !== undefined ? settings.bpm : masterBpm;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizePatternBeats(value: unknown): number {
  const beats = typeof value === "number" && Number.isFinite(value) ? value : defaultPatternEntryBeats;
  const quarter = Math.round(beats / minPatternBeats) * minPatternBeats;
  return Math.min(maxPatternBeats, Math.max(minPatternBeats, quarter));
}

export function normalizePatternRepeats(value: unknown): number {
  const repeats = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 1;
  return Math.min(maxPatternRepeats, Math.max(1, repeats));
}

function normalizeEntry(value: unknown): PatternEntry | undefined {
  if (!isRecord(value) || typeof value.cardId !== "string" || !value.cardId) return undefined;
  return { cardId: value.cardId };
}

function normalizeRow(value: unknown): PatternRow | undefined {
  if (!isRecord(value) || !Array.isArray(value.entries)) return undefined;
  const entries = value.entries
    .map(normalizeEntry)
    .filter((entry): entry is PatternEntry => entry !== undefined)
    .slice(0, maxPatternRowEntries);
  if (!entries.length) return undefined;
  return {
    entries,
    beats: normalizePatternBeats(value.beats),
    repeats: normalizePatternRepeats(value.repeats),
  };
}

export function patternEntryCount(settings: PatternSettings): number {
  return settings.rows.reduce((total, row) => total + row.entries.length, 0);
}

export function normalizePatternSettings(value: unknown): PatternSettings {
  if (!isRecord(value)) return { rows: [] };
  let rows: PatternRow[];
  if (Array.isArray(value.rows)) {
    rows = value.rows
      .map(normalizeRow)
      .filter((row): row is PatternRow => row !== undefined);
  } else if (Array.isArray(value.entries)) {
    // Legacy flat entries: each becomes a one-entry row, keeping its timing.
    rows = value.entries.flatMap((entry) => {
      const normalized = normalizeEntry(entry);
      if (!normalized || !isRecord(entry)) return [];
      return [{
        entries: [normalized],
        beats: normalizePatternBeats(entry.beats),
        repeats: normalizePatternRepeats(entry.repeats),
      }];
    });
  } else {
    rows = [];
  }
  const bpm = normalizePatternBpm(value.bpm);
  const sync = typeof value.sync === "boolean" ? value.sync : undefined;
  const kept: PatternRow[] = [];
  let total = 0;
  for (const row of rows.slice(0, maxPatternRows)) {
    if (total >= maxPatternEntries) break;
    const entries = row.entries.slice(0, maxPatternEntries - total);
    total += entries.length;
    kept.push({ ...row, entries });
  }
  return { rows: kept, ...(bpm !== undefined && { bpm }), ...(sync !== undefined && { sync }) };
}

function validTiming(row: Record<string, unknown>): boolean {
  return typeof row.beats === "number" && Number.isFinite(row.beats)
    && row.beats >= minPatternBeats && row.beats <= maxPatternBeats
    && normalizePatternBeats(row.beats) === row.beats
    && typeof row.repeats === "number" && Number.isInteger(row.repeats)
    && row.repeats >= 1 && row.repeats <= maxPatternRepeats;
}

function validEntry(entry: unknown): boolean {
  return isRecord(entry) && typeof entry.cardId === "string" && entry.cardId.length > 0;
}

/** Strict shape check for project files; accepts the legacy flat shape too. */
export function isPatternSettings(value: unknown): value is PatternSettings {
  if (!isRecord(value)) return false;
  if (value.bpm !== undefined && normalizePatternBpm(value.bpm) === undefined) return false;
  if (value.sync !== undefined && typeof value.sync !== "boolean") return false;
  if (Array.isArray(value.rows)) {
    if (value.rows.length > maxPatternRows) return false;
    let total = 0;
    return value.rows.every((row) => {
      if (!isRecord(row) || !Array.isArray(row.entries)
        || row.entries.length === 0 || row.entries.length > maxPatternRowEntries
        || !validTiming(row) || !row.entries.every(validEntry)) return false;
      total += row.entries.length;
      return total <= maxPatternEntries;
    });
  }
  if (!Array.isArray(value.entries) || value.entries.length > maxPatternEntries) return false;
  return value.entries.every((entry) => validEntry(entry) && isRecord(entry) && validTiming(entry));
}

/** True when any row plays entries simultaneously (needs the rows format). */
export function hasSimultaneousRows(settings: PatternSettings): boolean {
  return settings.rows.some((row) => row.entries.length > 1);
}

/**
 * Shape to write into a project file: legacy flat entries when every row
 * has one entry (older builds can still read it), rows otherwise.
 */
export function patternSettingsForProject(settings: PatternSettings): unknown {
  if (hasSimultaneousRows(settings)) return settings;
  return {
    entries: settings.rows.map((row) => ({
      cardId: row.entries[0].cardId, beats: row.beats, repeats: row.repeats,
    })),
    ...(settings.bpm !== undefined && { bpm: settings.bpm }),
    ...(settings.sync !== undefined && { sync: settings.sync }),
  };
}

/** True when the settings need format 39 (simultaneous rows or card BPM). */
export function patternNeedsRowsFormat(settings: PatternSettings): boolean {
  return hasSimultaneousRows(settings) || settings.bpm !== undefined || settings.sync === false;
}

export type PatternStep = {
  rowIndex: number;
  repeatIndex: number;
  cardIds: string[];
  beats: number;
};

/** Expand rows into the flat list of timed steps playback walks, in order. */
export function expandPattern(settings: PatternSettings): PatternStep[] {
  const steps: PatternStep[] = [];
  settings.rows.forEach((row, rowIndex) => {
    for (let repeatIndex = 0; repeatIndex < row.repeats; repeatIndex += 1) {
      steps.push({
        rowIndex, repeatIndex,
        cardIds: [...new Set(row.entries.map((entry) => entry.cardId))],
        beats: row.beats,
      });
    }
  });
  return steps;
}

export function patternStepSeconds(beats: number, bpm: number): number {
  return beats * 60 / bpm;
}

export function patternTotalBeats(settings: PatternSettings): number {
  return settings.rows.reduce((total, row) => total + row.beats * row.repeats, 0);
}

/** Append a new row holding one entry. */
export function addPatternRow(settings: PatternSettings, cardId: string): PatternSettings {
  if (!cardId || settings.rows.length >= maxPatternRows
    || patternEntryCount(settings) >= maxPatternEntries) return settings;
  return {
    ...settings,
    rows: [...settings.rows, {
      entries: [{ cardId }], beats: defaultPatternEntryBeats, repeats: 1,
    }],
  };
}

/** Add an entry beside the entries already in a row; they play together. */
export function addPatternEntryToRow(settings: PatternSettings, rowIndex: number, cardId: string): PatternSettings {
  const row = settings.rows[rowIndex];
  if (!cardId || !row || row.entries.length >= maxPatternRowEntries
    || patternEntryCount(settings) >= maxPatternEntries) return settings;
  return {
    ...settings,
    rows: settings.rows.map((entry, index) => index === rowIndex
      ? { ...entry, entries: [...entry.entries, { cardId }] }
      : entry),
  };
}

export function updatePatternRow(
  settings: PatternSettings, rowIndex: number, changes: Partial<Pick<PatternRow, "beats" | "repeats">>,
): PatternSettings {
  if (!settings.rows[rowIndex]) return settings;
  return {
    ...settings,
    rows: settings.rows.map((row, index) => index === rowIndex
      ? {
        ...row,
        beats: changes.beats === undefined ? row.beats : normalizePatternBeats(changes.beats),
        repeats: changes.repeats === undefined ? row.repeats : normalizePatternRepeats(changes.repeats),
      }
      : row),
  };
}

/** Remove one entry; a row left empty is removed too. */
export function removePatternEntry(settings: PatternSettings, rowIndex: number, entryIndex: number): PatternSettings {
  const row = settings.rows[rowIndex];
  if (!row?.entries[entryIndex]) return settings;
  const rows = settings.rows.flatMap((entry, index) => {
    if (index !== rowIndex) return [entry];
    const entries = entry.entries.filter((_, at) => at !== entryIndex);
    return entries.length ? [{ ...entry, entries }] : [];
  });
  return { ...settings, rows };
}

export function movePatternRow(settings: PatternSettings, from: number, to: number): PatternSettings {
  if (!settings.rows[from] || to < 0 || to >= settings.rows.length || from === to) return settings;
  const rows = settings.rows.slice();
  const [row] = rows.splice(from, 1);
  rows.splice(to, 0, row);
  return { ...settings, rows };
}

export function movePatternEntryInRow(
  settings: PatternSettings, rowIndex: number, from: number, to: number,
): PatternSettings {
  const row = settings.rows[rowIndex];
  if (!row?.entries[from] || to < 0 || to >= row.entries.length || from === to) return settings;
  const entries = row.entries.slice();
  const [entry] = entries.splice(from, 1);
  entries.splice(to, 0, entry);
  return {
    ...settings,
    rows: settings.rows.map((entry, index) => index === rowIndex ? { ...entry, entries } : entry),
  };
}
