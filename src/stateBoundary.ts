import type { SoundThingData, SoundThingNode } from "./cardTypes";

// Musical vs canvas state boundary (light 2+3): a card's musical
// state is its data (sound, routing, sequence, mix); its canvas state
// is where/how it is drawn (position, selection, measured size).
// Audio and sequencing code should only ever need the musical half,
// so card types can move around the canvas — or be rearranged in the
// UI — without touching playback. This module names that split and
// gives the one comparison the app needs: did only the canvas change?
export type MusicalCard = { id: string; data: SoundThingData };
export type CanvasCardState = Pick<SoundThingNode,
  "position" | "selected" | "measured" | "width" | "height" | "dragging" | "zIndex">;

export const musicalCards = (nodes: readonly SoundThingNode[]): MusicalCard[] =>
  nodes.map(({ id, data }) => ({ id, data }));

export const canvasCardState = (node: SoundThingNode): CanvasCardState => ({
  position: node.position, selected: node.selected, measured: node.measured,
  width: node.width, height: node.height, dragging: node.dragging, zIndex: node.zIndex,
});

/** True when next differs from previous only in canvas state: same
 *  cards, same musical data (by reference, as edits always replace
 *  data objects), possibly moved/selected/resized. */
export function isCanvasOnlyChange(
  previous: readonly SoundThingNode[], next: readonly SoundThingNode[],
) {
  if (previous === next) return true;
  if (previous.length !== next.length) return false;
  const before = new Map(previous.map((node) => [node.id, node.data]));
  return next.every((node) => before.get(node.id) === node.data);
}
