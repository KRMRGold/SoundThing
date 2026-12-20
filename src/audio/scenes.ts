export type Scene = { name: string; cards: string[] };

// Scenes reference existing cards. Audio, routing and knob values stay live.
export function readScenes(value: unknown, cards: readonly { id: string }[]): Scene[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set(cards.map(card => card.id));
  return value.flatMap(scene => {
    if (!scene || typeof scene.name !== "string" || !scene.name.trim() || !Array.isArray(scene.cards)) return [];
    const members = [...new Set<string>(scene.cards.filter((id: unknown) => typeof id === "string" && ids.has(id)))];
    return members.length ? [{ name: scene.name.trim().slice(0, 40), cards: members }] : [];
  });
}
