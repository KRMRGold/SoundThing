// NoteEcho: a note-wire processor. It receives notes from an armed /
// linked instrument and repeats them to downstream instruments/racks
// at a tempo-synced interval, decaying and optionally transposing.
export const noteEchoDivisions = [
  { beats: 0.25, label: "1/16" }, { beats: 0.5, label: "1/8" },
  { beats: 0.75, label: "Dotted 1/8" }, { beats: 1, label: "1/4" },
  { beats: 2, label: "1/2" },
] as const;

export type NoteEchoSettings = {
  type: "noteEcho";
  beats: typeof noteEchoDivisions[number]["beats"];
  repeats: number;
  decay: number;
  transpose: number;
  dry: boolean;
  outputGainDb?: number;
  bypass: boolean;
};

export const defaultNoteEcho: NoteEchoSettings = {
  type: "noteEcho", beats: 0.5, repeats: 3, decay: 65, transpose: 0, dry: true, bypass: false,
};

const bounded = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export function isNoteEchoSettings(value: unknown): value is NoteEchoSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<NoteEchoSettings>;
  return s.type === "noteEcho"
    && noteEchoDivisions.some(({ beats }) => beats === s.beats)
    && bounded(s.repeats, 1, 8) && bounded(s.decay, 10, 95)
    && bounded(s.transpose, -12, 12) && typeof s.dry === "boolean"
    && (s.outputGainDb === undefined || bounded(s.outputGainDb, -24, 24))
    && typeof s.bypass === "boolean";
}

export type NoteEchoSpec = {
  delayMs: number;
  repeats: number;
  decay: number;
  transpose: number;
  dry: boolean;
};

export function noteEchoSpec(settings: NoteEchoSettings, bpm: number): NoteEchoSpec {
  if (settings.bypass) return { delayMs: 0, repeats: 0, decay: 1, transpose: 0, dry: true };
  return {
    delayMs: settings.beats * 60_000 / Math.max(20, bpm),
    repeats: Math.round(settings.repeats),
    decay: settings.decay / 100,
    transpose: Math.round(settings.transpose),
    dry: settings.dry,
  };
}

/** Combine two echoes in series (NoteEcho -> NoteEcho -> instrument). */
export function combineNoteEcho(a: NoteEchoSpec, b: NoteEchoSpec): NoteEchoSpec {
  return {
    delayMs: a.delayMs + b.delayMs,
    repeats: Math.min(16, a.repeats + b.repeats),
    decay: Math.sqrt(a.decay * b.decay),
    transpose: Math.max(-24, Math.min(24, a.transpose + b.transpose)),
    dry: a.dry && b.dry,
  };
}
