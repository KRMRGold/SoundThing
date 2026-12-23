// Arpeggiator / Note Player: a note-wire processor. Like NoteEcho it
// sits in the note graph (no audio DSP). Each held note arpeggiates
// its chord tones across octaves at a tempo-synced rate until release
// (one full cycle for one-shots). Pressing Play on the card holds the
// chosen root note itself, so wiring it to a card and pressing Play
// plays that card — no input note needed. (Chord/Scale modes were
// removed 0.238; old projects carrying them load as an arp.)
import { validEffectGainDb } from "./effectGain";

export const noteFxModes = ["arp", "chord", "scale", "strum"] as const;
export type NoteFxMode = typeof noteFxModes[number];
export const arpPatterns = ["up", "down", "updown", "random"] as const;
export type ArpPattern = typeof arpPatterns[number];
export const chordTypes = {
  major: [0, 4, 7], minor: [0, 3, 7], maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10], dom7: [0, 4, 7, 10], sus4: [0, 5, 7],
  power: [0, 7, 12], octave: [0, 12],
} as const;
export type ChordType = keyof typeof chordTypes;
export const scaleTypes = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10],
  pentMajor: [0, 2, 4, 7, 9], pentMinor: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10], wholeTone: [0, 2, 4, 6, 8, 10],
} as const;
export type ScaleType = keyof typeof scaleTypes;
export const noteFxDivisions = [
  { beats: 0.25, label: "1/16" }, { beats: 0.5, label: "1/8" },
  { beats: 0.75, label: "Dotted 1/8" }, { beats: 1, label: "1/4" },
] as const;
export const noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

export type NoteFxSettings = {
  type: "noteFx";
  mode: NoteFxMode;
  /** Arp step length in beats. */
  beats: typeof noteFxDivisions[number]["beats"];
  pattern: ArpPattern;
  chord: ChordType;
  scale: ScaleType;
  /** Scale root pitch class 0-11. */
  root: number;
  /** Arp/chord span in octaves, 1-3. */
  octaves: number;
  /** Arp gate length, percent of the step. */
  gate: number;
  /** Note Player root note (MIDI) held while Play is on. Format 87. */
  note?: number;
  /** Hold/latch: input notes keep arpeggiating after release until a
   * new note replaces them or Hold/Bypass/Panic stops them. Format 99. */
  hold?: boolean;
  /** Strum spread: ms between chord tones in Strum mode. Format 103. */
  strumMs?: number;
  /** Velocity curve -100 (hard: quiet notes stay quiet) .. 100 (soft:
   * quiet notes boosted). Format 103. */
  velocityCurve?: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultNoteFx: NoteFxSettings = {
  type: "noteFx", mode: "arp", beats: 0.25, pattern: "up", chord: "minor",
  scale: "minor", root: 9, octaves: 2, gate: 80, bypass: false,
};
export const defaultPlayerNote = 57; // A3
export const noteFxPresets: Record<"Arpeggiator" | "NotePlayer", NoteFxSettings> = {
  Arpeggiator: defaultNoteFx,
  NotePlayer: { ...defaultNoteFx, note: defaultPlayerNote },
};

const bounded = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
export function isNoteFxSettings(value: unknown): value is NoteFxSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<NoteFxSettings>;
  return s.type === "noteFx" && noteFxModes.includes(s.mode as NoteFxMode)
    && noteFxDivisions.some(({ beats }) => beats === s.beats)
    && arpPatterns.includes(s.pattern as ArpPattern)
    && typeof s.chord === "string" && s.chord in chordTypes
    && typeof s.scale === "string" && s.scale in scaleTypes
    && bounded(s.root, 0, 11) && bounded(s.octaves, 1, 3) && bounded(s.gate, 10, 100)
    && (s.note === undefined || bounded(s.note, 0, 127))
    && (s.hold === undefined || typeof s.hold === "boolean")
    && (s.strumMs === undefined || bounded(s.strumMs, 0, 250))
    && (s.velocityCurve === undefined || bounded(s.velocityCurve, -100, 100))
    && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}

/** Snap a note to the nearest scale tone (ties go down). */
export function snapToScale(note: number, root: number, scale: ScaleType): number {
  const intervals = scaleTypes[scale] as readonly number[];
  let best = note, bestDistance = Infinity;
  for (let candidate = note - 6; candidate <= note + 6; candidate++) {
    const pitchClass = ((candidate - root) % 12 + 12) % 12;
    if (!intervals.includes(pitchClass)) continue;
    const distance = Math.abs(candidate - note);
    if (distance < bestDistance) { best = candidate; bestDistance = distance; }
  }
  return best;
}

/** Chord tones for a root note, spanning the chosen octaves. */
export function chordNotes(note: number, chord: ChordType, octaves: number): number[] {
  const intervals = chordTypes[chord] as readonly number[];
  const notes = new Set<number>();
  for (let octave = 0; octave < Math.round(octaves); octave++) {
    for (const interval of intervals) notes.add(note + interval + octave * 12);
  }
  if (octaves > 1) notes.add(note + Math.round(octaves) * 12);
  return [...notes].filter((entry) => entry >= 0 && entry <= 127).sort((a, b) => a - b);
}

/** Arp sequence in pattern order (random picks at play time). */
export function arpSequence(note: number, chord: ChordType, octaves: number, pattern: ArpPattern): number[] {
  const notes = chordNotes(note, chord, octaves);
  if (pattern === "down") return [...notes].reverse();
  if (pattern === "updown" && notes.length > 2) return [...notes, ...notes.slice(1, -1).reverse()];
  return notes;
}

export type NoteFxSpec = {
  /** Card id, so Hold can latch/replace per card. */
  id?: string;
  hold?: boolean;
  strumMs?: number;
  velocityCurve?: number;
  mode: NoteFxMode;
  intervalMs: number;
  pattern: ArpPattern;
  chord: ChordType;
  scale: ScaleType;
  root: number;
  octaves: number;
  gate: number;
};

export function noteFxSpec(settings: NoteFxSettings, bpm: number, id?: string): NoteFxSpec | undefined {
  if (settings.bypass) return undefined;
  return {
    id, hold: settings.hold || undefined,
    strumMs: settings.strumMs, velocityCurve: settings.velocityCurve,
    // Chord/Scale were removed: any legacy mode plays as an arp.
    mode: settings.mode === "strum" ? "strum" : "arp",
    intervalMs: settings.beats * 60_000 / Math.max(20, bpm),
    pattern: settings.pattern, chord: settings.chord, scale: settings.scale,
    root: Math.round(settings.root), octaves: Math.round(settings.octaves),
    gate: settings.gate / 100,
  };
}

type Fire = (note: number, velocity: number) => (() => void) | void;

/** Velocity curve: +100 soft (quiet boosted), -100 hard (quiet squashed). */
export function shapeVelocity(velocity: number, curve?: number): number {
  const v = Math.max(0, Math.min(1, velocity));
  if (!curve) return v;
  const exponent = 2 ** (-Math.max(-100, Math.min(100, curve)) / 50);
  return Math.max(0, Math.min(1, v ** exponent));
}

// Latched (Hold) arps by card id: release is ignored, a new note on
// the same card replaces the latch, stopHeldNoteFx ends it.
const heldArps = new Map<string, () => void>();
export function stopHeldNoteFx(id?: string) {
  if (id === undefined) { for (const stop of [...heldArps.values()]) stop(); heldArps.clear(); return; }
  heldArps.get(id)?.(); heldArps.delete(id);
}

/**
 * Play one input note through a chain of Note FX specs into `fire`.
 * Returns a cleanup: releasing it stops an arp and releases every
 * sounding transformed note. `sustain=false` (one-shot sources) lets
 * an arp run one full sequence cycle and then stop on its own.
 */
export function playTransformedNote(
  specs: readonly NoteFxSpec[] | undefined, note: number, velocity: number,
  fire: Fire, sustain = true,
): () => void {
  if (!specs?.length) {
    const release = fire(note, velocity);
    return () => { release?.(); };
  }
  const [spec, ...rest] = specs;
  const shaped = shapeVelocity(velocity, spec.velocityCurve);
  if (spec.mode === "strum") {
    // Strum: chord tones land one after another like strings, each a
    // little quieter, and ring together until release.
    const tones = arpSequence(note, spec.chord, spec.octaves, spec.pattern === "down" ? "down" : "up");
    const spread = Math.max(0, Math.min(250, spec.strumMs ?? 45));
    const releases: (() => void)[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    let stopped = false;
    tones.forEach((tone, index) => {
      const fireTone = () => {
        if (stopped) return;
        const release = playTransformedNote(rest, tone, shaped * Math.max(0.35, 1 - index * 0.07), fire, sustain);
        releases.push(release);
      };
      if (index === 0 || spread === 0) fireTone();
      else timers.push(setTimeout(fireTone, spread * index));
    });
    const stop = () => {
      stopped = true;
      timers.forEach(clearTimeout);
      releases.splice(0).forEach((release) => release());
    };
    if (!sustain && !spec.hold) timers.push(setTimeout(stop, spread * tones.length + 400));
    if (spec.hold && spec.id) {
      heldArps.get(spec.id)?.();
      heldArps.set(spec.id, stop);
      return () => {};
    }
    return stop;
  }
  // Arp: step through the sequence while held.
  const sequence = arpSequence(note, spec.chord, spec.octaves, spec.pattern);
  let stopped = false;
  let step = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gateTimer: ReturnType<typeof setTimeout> | undefined;
  let current: (() => void) | undefined;
  const releaseCurrent = () => { current?.(); current = undefined; };
  const tick = () => {
    if (stopped) return;
    if (!sustain && !spec.hold && step >= sequence.length) { stopped = true; return; }
    const atNote = spec.pattern === "random"
      ? sequence[Math.floor(Math.random() * sequence.length)]
      : sequence[step % sequence.length];
    step += 1;
    releaseCurrent();
    current = playTransformedNote(rest, atNote, shaped, fire, sustain);
    if (spec.gate < 1) {
      gateTimer = setTimeout(releaseCurrent, Math.max(20, spec.intervalMs * spec.gate));
    }
    timer = setTimeout(tick, spec.intervalMs);
  };
  tick();
  const stop = () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    if (gateTimer !== undefined) clearTimeout(gateTimer);
    releaseCurrent();
  };
  if (spec.hold && spec.id) {
    // Latch: replace any previous held arp on this card; releasing
    // the input note does not stop this one.
    heldArps.get(spec.id)?.();
    heldArps.set(spec.id, stop);
    return () => {};
  }
  return stop;
}
