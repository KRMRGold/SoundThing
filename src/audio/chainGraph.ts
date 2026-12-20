import type { PatternSettings } from "./patternCard";

export type ChainNode = { id: string; pattern?: PatternSettings; sequencer?: { rows: { cardId: string }[] } };

export function chainEdges(cards: readonly ChainNode[]) {
  return new Map(cards.map(card => [card.id, card.pattern
    ? card.pattern.columns.flatMap(column => column.cells.flatMap(cell => cell.cardId ? [cell.cardId] : []))
    : card.sequencer?.rows.map(row => row.cardId) ?? []]));
}

// Iterative traversal also handles stale or cyclic data from local recovery.
export function reachable(edges: ReadonlyMap<string, readonly string[]>, roots: readonly string[]) {
  const found = new Set(roots);
  for (const id of found) for (const child of edges.get(id) ?? []) found.add(child);
  return found;
}

export function blockedChildren(cards: readonly ChainNode[], id: string) {
  const parents = new Map<string, string[]>();
  for (const [parent, children] of chainEdges(cards)) {
    for (const child of children) {
      if (!parents.has(child)) parents.set(child, []);
      parents.get(child)!.push(parent);
    }
  }
  return reachable(parents, [id]);
}

export function hasNestedChain(cards: readonly ChainNode[]) {
  const controls = new Set(cards.filter(c => c.pattern || c.sequencer).map(c => c.id));
  const edges = chainEdges(cards);
  return cards.some(c => c.pattern && edges.get(c.id)?.some(id => controls.has(id)));
}

export function validateChainGraph(cards: readonly ChainNode[]) {
  const edges = chainEdges(cards);
  const parents = new Map<string, number>(cards.map(c => [c.id, 0]));
  for (const children of edges.values()) for (const child of children) {
    if (parents.has(child)) parents.set(child, parents.get(child)! + 1);
  }
  const roots = [...parents].filter(([, count]) => count === 0).map(([id]) => id);
  for (const id of roots) for (const child of edges.get(id) ?? []) {
    const count = parents.get(child);
    if (count === undefined) continue;
    parents.set(child, count - 1);
    if (count === 1) roots.push(child);
  }
  if (roots.length !== parents.size) throw new Error("A Chain cannot reference itself, directly or through other cards.");
}
