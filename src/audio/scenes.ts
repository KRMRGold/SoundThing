import { isCardColor, type CardColor } from "./cardPresentation";
import { isLoopMidiBindings, type MidiTrigger } from "./loopMidi";

export type Scene = { name: string; cards: string[]; color?: CardColor; quantize?: "beat" | "now"; bars?: number; loopSize?: number; trigger?: MidiTrigger };

export type SceneRange = { start: number; end: number };

export function sceneRange(list: Scene[]): SceneRange | undefined {
  const start = list.findIndex(scene => scene.loopSize);
  if (start >= 0) return { start, end: Math.min(list.length - 1, start + list[start].loopSize! - 1) };
}

export function withSceneRange(list: Scene[], range?: SceneRange): Scene[] {
  return list.map(({ loopSize, ...scene }, index) => index === range?.start
    ? { ...scene, loopSize: range.end - index + 1 } : scene);
}

export function nextScene(list: Scene[], index: number, range = sceneRange(list)) {
  if (!list[index]) return;
  if (range && index >= range.start && index <= range.end) {
    if (range.start === range.end) return;
    return { index: index === range.end ? range.start : index + 1, bars: list[index].bars ?? 1 };
  }
  const bars = list[index].bars;
  if (bars && list[index + 1]) return { index: index + 1, bars };
}

// Scenes reference existing cards. Audio, routing and knob values stay live.
export function readScenes(value: unknown, cards: readonly { id: string }[]): Scene[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set(cards.map(card => card.id));
  return value.flatMap(scene => {
    if (!scene || typeof scene.name !== "string" || !scene.name.trim() || !Array.isArray(scene.cards)) return [];
    const members = [...new Set<string>(scene.cards.filter((id: unknown) => typeof id === "string" && ids.has(id)))];
    return members.length ? [{ name: scene.name.trim().slice(0, 40), cards: members,
      ...(Number.isSafeInteger(scene.loopSize) && scene.loopSize > 0 && { loopSize: Math.min(value.length, scene.loopSize) }),
      ...(Number.isInteger(scene.bars) && scene.bars > 0 && scene.bars <= 64 && { bars: scene.bars }),
      ...(isCardColor(scene.color) && { color: scene.color }),
      ...((scene.quantize === "beat" || scene.quantize === "now") && { quantize: scene.quantize }),
      ...(scene.trigger && isLoopMidiBindings({ playStop: scene.trigger }, ["playStop"]) && { trigger: scene.trigger }),
    }] : [];
  });
}

/** Map a playing loop's beat position into a variation loop. Unequal
 * lengths wrap by beats, so a 6-beat variation entered at beat 7 starts
 * at its beat 1, keeping the musical position instead of restarting. */
export function variationOffset(beats: number, bpm: number, start: number, end: number) {
  const length = Math.max(0.001, end - start);
  const cycleBeats = length * bpm / 60;
  const wrapped = ((beats % cycleBeats) + cycleBeats) % cycleBeats;
  return start + wrapped * 60 / bpm;
}
