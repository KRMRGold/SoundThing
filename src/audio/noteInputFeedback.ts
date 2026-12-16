import { useCallback, useSyncExternalStore } from "react";

export const instrumentKeys = ["A", "W", "S", "E", "D", "F", "T", "G", "Y", "H", "U", "J", "K"];
export const pitchBendRange = 2;
const pitchNames = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

export function midiNoteName(note: number) {
  return `${pitchNames[note % 12]}${Math.floor(note / 12) - 1}`;
}

type NoteInput = { note: number; key?: string };
type Feedback = { held: readonly number[]; last?: NoteInput };
const empty: Feedback = { held: [] };
const listeners = new Map<string, Set<() => void>>();
const feedback = new Map<string, Feedback>();

export function updateNoteInput(id: string, next?: Partial<Feedback>) {
  if (next) feedback.set(id, { ...(feedback.get(id) ?? empty), ...next });
  else feedback.delete(id);
  listeners.get(id)?.forEach((listener) => listener());
}

export function useNoteInputFeedback(id: string) {
  const subscribe = useCallback((listener: () => void) => {
    const group = listeners.get(id) ?? new Set();
    listeners.set(id, group);
    group.add(listener);
    return () => {
      group.delete(listener);
      if (!group.size) listeners.delete(id);
    };
  }, [id]);
  const read = useCallback(() => feedback.get(id) ?? empty, [id]);
  return useSyncExternalStore(subscribe, read);
}
