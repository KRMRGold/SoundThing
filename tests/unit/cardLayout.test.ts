import { describe, expect, it } from "vitest";
import { canvasGridPitch, snapCardsToGrid, snapToGrid } from "../../src/cardLayout";

describe("grid snapping", () => {
  it("snaps positions to the nearest intersection", () => {
    expect(snapToGrid({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(snapToGrid({ x: 13, y: 15 })).toEqual({ x: 0, y: canvasGridPitch });
    expect(snapToGrid({ x: 100, y: -40 })).toEqual({ x: 112, y: -28 });
  });
  it("only moves the cards being dragged", () => {
    const cards = [{ id: "a", position: { x: 10, y: 10 } }, { id: "b", position: { x: 10, y: 10 } }];
    const snapped = snapCardsToGrid(cards, new Set(["a"]));
    expect(snapped[0].position).toEqual({ x: 0, y: 0 });
    expect(snapped[1]).toBe(cards[1]);
  });
});
