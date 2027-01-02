import { describe, expect, it } from "vitest";
import { canvasDotOffset, canvasDotSize, canvasGridPitch, canvasPolePitch, snapCardsToGrid, snapCardsToPoles, resolveArrangeOverlaps, snapToGrid, snapToPoles } from "../../src/cardLayout";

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

describe("arrange overlap resolution", () => {
  const overlaps = (items: { position: { x: number; y: number }; width: number; height: number }[], gap = 40) =>
    items.some((a, i) => items.slice(i + 1).some((b) =>
      a.position.x < b.position.x + b.width + gap && a.position.x + a.width + gap > b.position.x
      && a.position.y < b.position.y + b.height + gap && a.position.y + a.height + gap > b.position.y));
  it("separates cards that grid snapping rounded into each other", () => {
    // Wide sample (840) + gap, Chain (780) beside it, row below:
    // snapped positions as Arrange produces them.
    const items = [
      { id: "a", position: snapToGrid({ x: 0, y: 0 }), width: 840, height: 807 },
      { id: "b", position: snapToGrid({ x: 896, y: 0 }), width: 780, height: 512 },
      { id: "c", position: snapToGrid({ x: 0, y: 863 }), width: 840, height: 807 },
      { id: "d", position: snapToGrid({ x: 896, y: 568 }), width: 570, height: 430 },
    ];
    const resolved = resolveArrangeOverlaps(items);
    const placed = items.map((item) => ({ ...item, position: resolved.get(item.id)! }));
    expect(overlaps(placed)).toBe(false);
    // Columns preserved: resolution only moves cards down.
    expect(placed.map((item) => item.position.x)).toEqual(items.map((item) => item.position.x));
  });
  it("is collision-free for random projects, grid and poles", () => {
    // Deterministic pseudo-random projects at Arrange-like grid spots
    // with real card sizes (wide sample/Chain/rack/effect mixes).
    let seed = 42;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const widths = [840, 780, 840, 570, 570, 684];
    for (const poles of [false, true]) {
      for (let trial = 0; trial < 25; trial++) {
        const items = Array.from({ length: 30 }, (_, i) => {
          const width = widths[Math.floor(rand() * widths.length)];
          const height = 240 + Math.floor(rand() * 700);
          const raw = { x: Math.floor(rand() * 4) * 900, y: Math.floor(rand() * 5) * 700 };
          return { id: `c${i}`, width, height,
            position: poles ? snapToPoles(raw, height) : snapToGrid(raw) };
        });
        const resolved = resolveArrangeOverlaps(items, 40, poles);
        const placed = items.map((item) => ({ ...item, position: resolved.get(item.id)! }));
        expect(overlaps(placed)).toBe(false);
        if (poles) for (const item of placed)
          expect((item.position.y + item.height) % canvasPolePitch).toBe(0);
        else for (const item of placed) {
          expect(item.position.x % canvasGridPitch).toBe(0);
          expect(item.position.y % canvasGridPitch).toBe(0);
        }
      }
    }
  });
});
