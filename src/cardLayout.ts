import { defaultAppearance } from "./appearanceDefaults";

type Point = { x: number; y: number };
type Card = { id: string; position: Point; measured?: { width?: number; height?: number } };
type Bounds = { left: number; top: number; right: number; bottom: number };

// Gap kept between cards by placement/separation. Must clear the
// ~22px port handles on card edges: at the old 12px, side-by-side
// cards' facing ports overlapped and the neighbor's port took the
// pointer, so sync/note wires could not be dragged between them.
export const cardGap = 40;
// Canvas background pitch; card top-left corners snap to these intersections
// (like Go pieces) when the background shows grid lines or dots. 120px is
// rack-module scale against ~530px cards (VCV Rack / Reason feel): spaced
// enough to read as connected rack rows/columns, fine enough to place cards
// deliberately. Visual pitch and snap pitch are this one constant.
export const canvasGridPitch = defaultAppearance.gridPitch;
export const canvasDotSize = 5;
// React Flow's dot pattern centers each dot half a tile from the tile origin,
// so without this offset dots sit between intersections instead of on them.
// Shifting by -(pitch - dotSize) / 2 puts dot centers exactly on the snap
// intersections (multiples of canvasGridPitch). Grid lines need no offset:
// their pattern already crosses at the tile origin.
export const canvasDotOffset = -(canvasGridPitch - canvasDotSize) / 2;
export function snapToGrid(position: Point, pitch = canvasGridPitch): Point {
  return { x: Math.round(position.x / pitch) * pitch, y: Math.round(position.y / pitch) * pitch };
}
// Poles background: thick round horizontal poles every 4 grid pitches.
// Cards sit ON a pole: their bottom edge snaps to a pole top (multiples of
// canvasPolePitch), while x still snaps to the 120px grid.
export const canvasPolePitch = canvasGridPitch * 4;
export const canvasPoleThickness = 34;
export function snapToPoles(position: Point, height = defaultCardHeight): Point {
  return {
    x: Math.round(position.x / canvasGridPitch) * canvasGridPitch,
    y: Math.round((position.y + height) / canvasPolePitch) * canvasPolePitch - height,
  };
}
export function snapCardsToPoles<T extends Card>(cards: T[], moving: Set<string>): T[] {
  const anchor = cards.find((card) => moving.has(card.id));
  if (!anchor) return cards;
  const snapped = snapToPoles(anchor.position, anchor.measured?.height ?? defaultCardHeight);
  const shift = { x: snapped.x - anchor.position.x, y: snapped.y - anchor.position.y };
  if (!shift.x && !shift.y) return cards;
  return cards.map((card) => moving.has(card.id)
    ? { ...card, position: { x: card.position.x + shift.x, y: card.position.y + shift.y } }
    : card);
}
export function snapCardsToGrid<T extends Card>(cards: T[], moving: Set<string>, pitch = canvasGridPitch): T[] {
  // One shared shift from the first moving card, so group drags keep their
  // relative offsets instead of each card rounding independently.
  const anchor = cards.find((card) => moving.has(card.id));
  if (!anchor) return cards;
  const snapped = snapToGrid(anchor.position, pitch);
  const shift = { x: snapped.x - anchor.position.x, y: snapped.y - anchor.position.y };
  if (!shift.x && !shift.y) return cards;
  return cards.map((card) => moving.has(card.id)
    ? { ...card, position: { x: card.position.x + shift.x, y: card.position.y + shift.y } }
    : card);
}
export const defaultCardWidth = defaultAppearance.width;
// Sample cards render 2.25 grid pitches wider than the base width
// (0.296 roll/keys alignment; unless narrowLayout keeps a tightly
// spaced project at base width). Placement math must match the CSS
// formula exactly: a stale factor parked neighbours inside a
// wide card, so the 40px gap shrank to 10px and facing ports
// overlapped — sync/event wire drags and port clicks hit the
// neighbour instead (CI #532-#534, 6 tests).
export const wideCardWidth = defaultCardWidth + canvasGridPitch * 2.25;
// Chain cards render 1.75 grid pitches wider than the base width so
// lanes/step editor have room (Alex, 0.309.0); placement math and
// the CSS formula must agree or neighbours park inside the card.
export const chainCardWidth = defaultCardWidth + canvasGridPitch * 1.75;
// Matches the drum-rack CSS width formula at the design defaults
// (pad width / card padding deltas from their 86px / 9px references).
export const rackCardWidth = defaultCardWidth + 270
  + 4 * (defaultAppearance.padWidth - 86) + 3 * defaultAppearance.padGap
  + 2 * (defaultAppearance.padding - 9);
// Unmeasured-card height estimate for placement. The merged sound card
// is ~807px tall at the design defaults; the old 400 estimate made multi-drop placement stack
// cards vertically (down-shift looked cheaper than right-shift), so a
// Fit View of three cards landed in overview tiles with controls hidden.
const defaultCardHeight = 810;
const epsilon = 0.001;

function bounds(card: Card, position = card.position): Bounds {
  return {
    left: position.x,
    top: position.y,
    right: position.x + (card.measured?.width ?? wideCardWidth),
    bottom: position.y + (card.measured?.height ?? defaultCardHeight),
  };
}

function spansOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number, gap = 0) {
  return aStart < bEnd + gap - epsilon && aEnd > bStart - gap + epsilon;
}

function intersects(a: Bounds, b: Bounds, gap = 0) {
  return spansOverlap(a.left, a.right, b.left, b.right, gap)
    && spansOverlap(a.top, a.bottom, b.top, b.bottom, gap);
}

function offsetBounds(box: Bounds, { x, y }: Point): Bounds {
  return { left: box.left + x, right: box.right + x, top: box.top + y, bottom: box.bottom + y };
}

function canPlace(box: Bounds, others: Bounds[], shift: Point, gap = 0) {
  const shifted = offsetBounds(box, shift);
  return others.every((other) => !intersects(shifted, other, gap));
}

function nearestOpenPosition(card: Card, others: Bounds[]) {
  const box = bounds(card);
  if (canPlace(box, others, { x: 0, y: 0 })) return card.position;
  const shifts = others.flatMap((other) => [
    { x: other.right + cardGap - box.left, y: 0 },
    { x: other.left - cardGap - box.right, y: 0 },
    { x: 0, y: other.bottom + cardGap - box.top },
    { x: 0, y: other.top - cardGap - box.bottom },
  ]);
  // Prefer side-by-side over stacking below: cards wire and drag
  // horizontally, and a card stacked below a tall sound card makes
  // reveal pan the sound card's heading off-screen (CI #335, where
  // the wider/shorter sound card made the down-shift the cheaper one).
  const cost = (shift: Point) => Math.abs(shift.x) + 2 * Math.abs(shift.y);
  shifts.sort((a, b) => cost(a) - cost(b));
  const shift = shifts.find((candidate) => canPlace(box, others, candidate, cardGap));
  return shift ? { x: card.position.x + shift.x, y: card.position.y + shift.y } : card.position;
}

export function appendCard<T extends Card>(cards: T[], card: T): T[] {
  const position = nearestOpenPosition(card, cards.map((other) => bounds(other)));
  return [...cards, { ...card, position }];
}

export function separateMeasuredCards<T extends Card>(cards: T[], resized: Set<string>): T[] {
  const measured = cards.filter((card) => card.measured?.width && card.measured.height);
  const ordered = [...measured.filter((card) => resized.has(card.id)), ...measured.filter((card) => !resized.has(card.id))];
  const occupied: Bounds[] = [];
  const positions = new Map<string, Point>();
  for (const card of ordered) {
    const position = nearestOpenPosition(card, occupied);
    if (position !== card.position) positions.set(card.id, position);
    occupied.push(bounds(card, position));
  }
  if (!positions.size) return cards;
  return cards.map((card) => {
    const position = positions.get(card.id);
    return position ? { ...card, position } : card;
  });
}

export function constrainCardMoves<T extends Card>(before: T[], after: T[], moving: Set<string>, distance: number): T[] {
  const originals = new Map(before.map((card) => [card.id, card]));
  const moved = after.filter((card) => moving.has(card.id) && originals.has(card.id));
  const obstacles = after.filter((card) => !moving.has(card.id)).map((card) => bounds(card));
  if (!moved.length || !obstacles.length) return after;

  const proposed = moved.map((card) => bounds(card));
  const fits = (shift: Point) => proposed.every((box) => canPlace(box, obstacles, shift));
  const near = (delta: number) => Math.abs(delta) <= distance;
  const candidates: { shift: Point; edgeDistance: number }[] = [];

  for (const box of proposed) {
    for (const other of obstacles) {
      if (spansOverlap(box.top, box.bottom, other.top, other.bottom)) {
        for (const x of [other.left - cardGap - box.right, other.right + cardGap - box.left]) {
          if (!near(x)) continue;
          const y = other.top - box.top;
          if (near(y)) candidates.push({ shift: { x, y }, edgeDistance: Math.abs(x) });
          candidates.push({ shift: { x, y: 0 }, edgeDistance: Math.abs(x) });
        }
      }
      if (spansOverlap(box.left, box.right, other.left, other.right)) {
        for (const y of [other.top - cardGap - box.bottom, other.bottom + cardGap - box.top]) {
          if (!near(y)) continue;
          const x = other.left - box.left;
          if (near(x)) candidates.push({ shift: { x, y }, edgeDistance: Math.abs(y) });
          candidates.push({ shift: { x: 0, y }, edgeDistance: Math.abs(y) });
        }
      }
    }
  }

  candidates.sort((a, b) => a.edgeDistance - b.edgeDistance);
  let shift = candidates.find((candidate) => fits(candidate.shift))?.shift;
  if (!shift && fits({ x: 0, y: 0 })) return after;
  if (!shift) {
    // Keep the requested movement along a free axis when the other axis hits a card.
    const anchor = moved[0];
    const prior = originals.get(anchor.id)?.position ?? anchor.position;
    const slide = [
      { x: 0, y: prior.y - anchor.position.y },
      { x: prior.x - anchor.position.x, y: 0 },
    ];
    slide.sort((a, b) => Math.abs(a.x) + Math.abs(a.y) - Math.abs(b.x) - Math.abs(b.y));
    shift = slide.find(fits);
  }
  if (shift) {
    const { x, y } = shift;
    return after.map((card) => moving.has(card.id) ? {
      ...card, position: { x: card.position.x + x, y: card.position.y + y },
    } : card);
  }
  return after.map((card) => {
    const original = moving.has(card.id) ? originals.get(card.id) : undefined;
    return original ? { ...card, position: original.position } : card;
  });
}

export type ArrangeItem = { id: string; position: Point; width: number; height: number };

// Arrange positions are computed with a gap, then snapped to the
// 120px grid (or pole bottoms) — snapping rounds each card
// independently, so neighbours can round toward each other and eat
// the whole gap, and any height underestimate overlaps outright
// (Alex: Arrange can overlap cards sometimes). This pass runs after
// snapping with the same actual sizes the layout used: cards keep
// their column/zone x and only ever move down, to the first snapped
// spot below whatever they collided with, until nothing overlaps.
export function resolveArrangeOverlaps(
  items: ArrangeItem[], gap = cardGap, poles = false,
): Map<string, Point> {
  const ordered = [...items].sort((a, b) =>
    a.position.y - b.position.y || a.position.x - b.position.x);
  const placed: Bounds[] = [];
  const result = new Map<string, Point>();
  for (const item of ordered) {
    let { x, y } = item.position;
    for (;;) {
      const box = { left: x, top: y, right: x + item.width, bottom: y + item.height };
      const hit = placed.filter((other) => intersects(box, other, gap));
      if (!hit.length) { placed.push(box); break; }
      const below = Math.max(...hit.map((other) => other.bottom)) + gap;
      // Snap the pushed-down top so the card stays on the grid /
      // its bottom stays on a pole, rounding away from the collision.
      y = poles
        ? Math.ceil((below + item.height) / canvasPolePitch) * canvasPolePitch - item.height
        : Math.ceil(below / canvasGridPitch) * canvasGridPitch;
    }
    result.set(item.id, { x, y });
  }
  return result;
}
