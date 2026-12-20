import { describe, expect, it } from "vitest";
import { canvasDotOffset, canvasDotSize, canvasGridPitch, canvasPolePitch, snapCardsToGrid, snapCardsToPoles, snapToGrid, snapToPoles } from "../../src/cardLayout";

describe("grid snapping", () => {
  it("snaps positions to the nearest intersection", () => {
    expect(snapToGrid({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(snapToGrid({ x: 59, y: 61 })).toEqual({ x: 0, y: canvasGridPitch });
    expect(snapToGrid({ x: 190, y: -70 })).toEqual({ x: 240, y: -120 });
  });
  it("offsets dots so their centers land on snap intersections", () => {
    // Dot center in flow coordinates: tile origin shifted by the pattern
    // offset plus half the dot; must be a multiple of the pitch.
    expect(-(canvasDotOffset + canvasGridPitch / 2) + canvasDotSize / 2).toBe(0);
    expect(canvasGridPitch).toBe(120);
  });
  it("only moves the cards being dragged", () => {
    const cards = [{ id: "a", position: { x: 10, y: 10 } }, { id: "b", position: { x: 10, y: 10 } }];
    const snapped = snapCardsToGrid(cards, new Set(["a"]));
    expect(snapped[0].position).toEqual({ x: 0, y: 0 });
    expect(snapped[1]).toBe(cards[1]);
  });
});

describe("pole snapping", () => {
  it("sits card bottoms on pole tops, x on the 120px grid", () => {
    expect(canvasPolePitch).toBe(480);
    // height 400: bottom 500 -> pole 480, top 80; x 100 -> 120
    expect(snapToPoles({ x: 100, y: 100 }, 400)).toEqual({ x: 120, y: 80 });
    expect(snapToPoles({ x: -70, y: -500 }, 400)).toEqual({ x: -120, y: -400 });
  });
  it("only moves dragged cards, keeping group offsets", () => {
    const cards = [
      { id: "a", position: { x: 10, y: 10 }, measured: { width: 500, height: 400 } },
      { id: "b", position: { x: 600, y: 30 }, measured: { width: 500, height: 300 } },
    ];
    const snapped = snapCardsToPoles(cards, new Set(["a", "b"]));
    expect((snapped[0].position.y + 400) % canvasPolePitch).toBe(0);
    expect(snapped[1].position.x - snapped[0].position.x).toBe(590);
    expect(snapped[1].position.y - snapped[0].position.y).toBe(20);
  });
});
