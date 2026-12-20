import { isCardColor, type CardColor } from "./cardPresentation";
import { isLoopMidiBindings, type MidiTrigger } from "./loopMidi";

export type Scene = { name: string; cards: string[]; color?: CardColor; quantize?: "beat" | "now"; bars?: number; trigger?: MidiTrigger };

// Scenes reference existing cards. Audio, routing and knob values stay live.
export function readScenes(value: unknown, cards: readonly { id: string }[]): Scene[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set(cards.map(card => card.id));
  return value.flatMap(scene => {
    if (!scene || typeof scene.name !== "string" || !scene.name.trim() || !Array.isArray(scene.cards)) return [];
    const members = [...new Set<string>(scene.cards.filter((id: unknown) => typeof id === "string" && ids.has(id)))];
    return members.length ? [{ name: scene.name.trim().slice(0, 40), cards: members,
      ...(Number.isInteger(scene.bars) && scene.bars > 0 && scene.bars <= 64 && { bars: scene.bars }),
      ...(isCardColor(scene.color) && { color: scene.color }),
      ...((scene.quantize === "beat" || scene.quantize === "now") && { quantize: scene.quantize }),
      ...(scene.trigger && isLoopMidiBindings({ playStop: scene.trigger }, ["playStop"]) && { trigger: scene.trigger }),
    }] : [];
  });
}
