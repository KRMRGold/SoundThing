export type MultisampleZone = {
  id: string;
  name: string;
  sourceId: string;
  sourceName: string;
  rootNote: number;
  lowNote: number;
  highNote: number;
  lowVelocity: number;
  highVelocity: number;
  duration: number;
  start: number;
  end: number;
  volumeDb: number;
};

export const maxMultisampleZones = 32;

const noteOffsets: Record<string, number> = {
  c: 0, "c#": 1, db: 1, d: 2, "d#": 3, eb: 3, e: 4, f: 5,
  "f#": 6, gb: 6, g: 7, "g#": 8, ab: 8, a: 9, "a#": 10, bb: 10, b: 11,
};

export function noteName(note: number) {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const bounded = Math.max(0, Math.min(127, Math.round(note)));
  return `${names[bounded % 12]}${Math.floor(bounded / 12) - 1}`;
}

/** Find a note in names like "Piano_C3.wav", "bass-F#2-soft.wav". */
export function rootNoteFromName(name: string): number | undefined {
  const matches = [...name.matchAll(/(?:^|[^a-z])([a-g](?:#|b)?)(-?\d)(?=$|[^0-9])/gi)];
  for (const match of matches.reverse()) {
    const offset = noteOffsets[match[1].toLowerCase()];
    const octave = Number(match[2]);
    if (offset === undefined || octave < -1 || octave > 9) continue;
    const note = (octave + 1) * 12 + offset;
    if (note >= 0 && note <= 127) return note;
  }
  return undefined;
}

function bounded(value: unknown, low: number, high: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(low, Math.min(high, value)) : fallback;
}

export function normalizeMultisampleZone(value: unknown): MultisampleZone | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const zone = value as Partial<MultisampleZone>;
  if (typeof zone.id !== "string" || !zone.id
    || typeof zone.sourceId !== "string" || !zone.sourceId
    || typeof zone.sourceName !== "string" || !zone.sourceName) return undefined;
  const rootNote = Math.round(bounded(zone.rootNote, 0, 127, 60));
  const lowNote = Math.round(bounded(zone.lowNote, 0, rootNote, Math.max(0, rootNote - 6)));
  const highNote = Math.round(bounded(zone.highNote, rootNote, 127, Math.min(127, rootNote + 6)));
  const lowVelocity = Math.round(bounded(zone.lowVelocity, 1, 127, 1));
  const highVelocity = Math.round(bounded(zone.highVelocity, lowVelocity, 127, 127));
  const duration = bounded(zone.duration, 0.001, 3600, 1);
  const start = bounded(zone.start, 0, duration - 0.001, 0);
  const end = bounded(zone.end, start + 0.001, duration, duration);
  return {
    id: zone.id,
    name: typeof zone.name === "string" && zone.name ? zone.name : zone.sourceName,
    sourceId: zone.sourceId,
    sourceName: zone.sourceName,
    rootNote, lowNote, highNote, lowVelocity, highVelocity,
    duration, start, end,
    volumeDb: bounded(zone.volumeDb, -30, 12, 0),
  };
}

export function normalizeMultisampleZones(value: unknown): MultisampleZone[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const zones = value.slice(0, maxMultisampleZones)
    .map(normalizeMultisampleZone)
    .filter((zone): zone is MultisampleZone => Boolean(zone));
  return zones.length ? zones : undefined;
}

export function validMultisampleZones(value: unknown) {
  return value === undefined || (Array.isArray(value)
    && value.length <= maxMultisampleZones
    && value.every((zone) => normalizeMultisampleZone(zone) !== undefined));
}

/** Give a freshly added set of zones non-overlapping ranges around roots. */
export function assignMultisampleRanges(zones: MultisampleZone[]): MultisampleZone[] {
  if (zones.length <= 1) return zones.map((zone) => ({
    ...zone,
    lowNote: Math.max(0, zone.rootNote - 6),
    highNote: Math.min(127, zone.rootNote + 6),
  }));
  const ordered = [...zones].sort((a, b) => a.rootNote - b.rootNote);
  return ordered.map((zone, index) => ({
    ...zone,
    lowNote: index === 0 ? Math.max(0, zone.rootNote - 12)
      : Math.floor((ordered[index - 1].rootNote + zone.rootNote) / 2) + 1,
    highNote: index === ordered.length - 1 ? Math.min(127, zone.rootNote + 12)
      : Math.floor((zone.rootNote + ordered[index + 1].rootNote) / 2),
  }));
}

export function matchingMultisampleZones(
  zones: MultisampleZone[] | undefined,
  note: number,
  velocity: number,
) {
  const midiVelocity = Math.max(1, Math.min(127, Math.round(velocity * 127)));
  return (zones ?? []).filter((zone) =>
    note >= zone.lowNote && note <= zone.highNote
    && midiVelocity >= zone.lowVelocity && midiVelocity <= zone.highVelocity);
}
