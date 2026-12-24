import { createContext } from "react";

/**
 * Shared octave page for a sample card's piano keys and the piano
 * roll directly above them: Oct −/+ shifts both together by one
 * octave (C3–C5 → C4–C6 → C5–C7 …), so every roll column always
 * sits over the key that plays that pitch. View state only — it
 * never changes notes, root, or saved data.
 */
export const keysBaseDefault = 48; // C3, keys show C3–C5
export const keysBaseMin = 12; // C0–C2
export const keysBaseMax = 96; // C7–C9

export type KeysOctave = {
  /** MIDI note of the leftmost key / roll column (a C). */
  base: number;
  /** Move the page by semitones (Oct −/+ passes ∓12), clamped. */
  shift: (semitones: number) => void;
};

export const keysOctaveContext = createContext<KeysOctave | null>(null);

export function clampKeysBase(base: number): number {
  return Math.max(keysBaseMin, Math.min(keysBaseMax, base));
}
