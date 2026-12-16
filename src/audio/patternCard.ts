// Pattern Card: an ordered sequence of references to other cards.
// Each entry plays its card for `beats` beats at the master BPM, `repeats`
// times in a row, then the sequence advances and loops. Source cards stay
// where they are; entries only reference them by id. No nesting: an entry
// may not reference another Pattern Card.

export type PatternEntry = {
  cardId: string;
  beats: number;
  repeats: number;
};

export type PatternSettings = {
  entries: PatternEntry[];
};

export const maxPatternEntries = 64;
export const minPatternBeats = 0.25;
export const maxPatternBeats = 64;
export const maxPatternRepeats = 64;
export const defaultPatternEntryBeats = 4;

export const defaultPatternSettings: PatternSettings = { entries: [] };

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

export function normalizePatternEntry(value: unknown): PatternEntry | undefined {
  if (!isRecord(value) || typeof value.cardId !== "string" || !value.cardId) return undefined;
  return {
    cardId: value.cardId,
    beats: normalizePatternBeats(value.beats),
    repeats: normalizePatternRepeats(value.repeats),
  };
}

export function normalizePatternSettings(value: unknown): PatternSettings {
  const entries = isRecord(value) && Array.isArray(value.entries) ? value.entries : [];
  return {
    entries: entries
      .map(normalizePatternEntry)
      .filter((entry): entry is PatternEntry => entry !== undefined)
      .slice(0, maxPatternEntries),
  };
}

/** Strict shape check for project files; normalizePatternSettings is the lenient path. */
export function isPatternSettings(value: unknown): value is PatternSettings {
  if (!isRecord(value) || !Array.isArray(value.entries) || value.entries.length > maxPatternEntries) return false;
  return value.entries.every((entry) => isRecord(entry)
    && typeof entry.cardId === "string" && entry.cardId.length > 0
    && typeof entry.beats === "number" && Number.isFinite(entry.beats)
    && entry.beats >= minPatternBeats && entry.beats <= maxPatternBeats
    && normalizePatternBeats(entry.beats) === entry.beats
    && typeof entry.repeats === "number" && Number.isInteger(entry.repeats)
    && entry.repeats >= 1 && entry.repeats <= maxPatternRepeats);
}

export type PatternStep = {
  entryIndex: number;
  repeatIndex: number;
  cardId: string;
  beats: number;
};

/** Expand entries into the flat list of timed steps playback walks, in order. */
export function expandPattern(settings: PatternSettings): PatternStep[] {
  const steps: PatternStep[] = [];
  settings.entries.forEach((entry, entryIndex) => {
    for (let repeatIndex = 0; repeatIndex < entry.repeats; repeatIndex += 1) {
      steps.push({ entryIndex, repeatIndex, cardId: entry.cardId, beats: entry.beats });
    }
  });
  return steps;
}

export function patternStepSeconds(beats: number, bpm: number): number {
  return beats * 60 / bpm;
}

export function patternTotalBeats(settings: PatternSettings): number {
  return settings.entries.reduce((total, entry) => total + entry.beats * entry.repeats, 0);
}

export function addPatternEntry(settings: PatternSettings, cardId: string): PatternSettings {
  if (!cardId || settings.entries.length >= maxPatternEntries) return settings;
  return { entries: [...settings.entries, { cardId, beats: defaultPatternEntryBeats, repeats: 1 }] };
}

export function updatePatternEntry(settings: PatternSettings, index: number, changes: Partial<PatternEntry>): PatternSettings {
  if (!settings.entries[index]) return settings;
  const entries = settings.entries.map((entry, entryIndex) => entryIndex === index
    ? normalizePatternEntry({ ...entry, ...changes }) ?? entry
    : entry);
  return { entries };
}

export function removePatternEntry(settings: PatternSettings, index: number): PatternSettings {
  if (!settings.entries[index]) return settings;
  return { entries: settings.entries.filter((_, entryIndex) => entryIndex !== index) };
}

export function movePatternEntry(settings: PatternSettings, from: number, to: number): PatternSettings {
  if (!settings.entries[from] || to < 0 || to >= settings.entries.length || from === to) return settings;
  const entries = settings.entries.slice();
  const [entry] = entries.splice(from, 1);
  entries.splice(to, 0, entry);
  return { entries };
}
