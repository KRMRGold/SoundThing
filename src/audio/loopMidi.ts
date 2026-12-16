export const loopMidiActions = ["playStop", "overdub", "undoOverdub"] as const;
export const recordMidiActions = ["record"] as const;
export const allLoopMidiActions = [...loopMidiActions, ...recordMidiActions];
export type LoopMidiAction = typeof allLoopMidiActions[number];
export type MidiTrigger = { type: "note" | "cc"; channel: number; number: number };
export type LoopMidiBindings = Partial<Record<LoopMidiAction, MidiTrigger>>;

export const loopMidiLabels: Record<LoopMidiAction, string> = {
  record: "Record",
  playStop: "Play / Stop",
  overdub: "Overdub",
  undoOverdub: "Undo overdub",
};

export function midiTriggerKey(trigger: MidiTrigger) {
  return `${trigger.type}:${trigger.channel}:${trigger.number}`;
}

export function isLoopMidiBindings(value: unknown, actions: readonly LoopMidiAction[]): value is LoopMidiBindings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([action, trigger]: [string, unknown]) => {
    if (!actions.some((key) => key === action) || !trigger || typeof trigger !== "object") return false;
    const { type, channel, number } = trigger as Partial<MidiTrigger>;
    return (type === "note" || type === "cc") && typeof channel === "number" && Number.isInteger(channel)
      && channel >= 1 && channel <= 16 && typeof number === "number" && Number.isInteger(number)
      && number >= 0 && number <= (type === "cc" ? 119 : 127);
  });
}
