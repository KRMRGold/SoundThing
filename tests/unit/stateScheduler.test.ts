import { describe, expect, it, vi } from "vitest";
import { tickDelayMs, timerScheduler } from "../../src/audio/scheduler";
import { canvasCardState, isCanvasOnlyChange, musicalCards } from "../../src/stateBoundary";
import type { SoundThingNode } from "../../src/cardTypes";

const node = (id: string, x: number, data = {} as SoundThingNode["data"]): SoundThingNode =>
  ({ id, type: "soundThing", position: { x, y: 0 }, data } as SoundThingNode);

describe("musical scheduler boundary", () => {
  it("tick delay is drift-corrected and never negative", () => {
    expect(tickDelayMs(1000, 25, 900)).toBe(125);
    expect(tickDelayMs(1000, -50, 990)).toBe(0);
  });
  it("scheduleAt/In fire and cancel through one interface", async () => {
    vi.useFakeTimers();
    const fired: string[] = [];
    timerScheduler.scheduleAt(performance.now() + 50, () => fired.push("at"));
    const cancelled = timerScheduler.scheduleIn(50, () => fired.push("never"));
    timerScheduler.cancel(cancelled);
    await vi.advanceTimersByTimeAsync(60);
    expect(fired).toEqual(["at"]);
    vi.useRealTimers();
  });
});

describe("musical vs canvas state boundary", () => {
  it("moving/selecting cards is canvas-only; data edits are musical", () => {
    const data = {} as SoundThingNode["data"];
    const before = [node("a", 0, data)];
    expect(isCanvasOnlyChange(before, [{ ...before[0], position: { x: 9, y: 9 }, selected: true }])).toBe(true);
    expect(isCanvasOnlyChange(before, [node("a", 0, { ...data })])).toBe(false);
    expect(isCanvasOnlyChange(before, [])).toBe(false);
    expect(isCanvasOnlyChange(before, [node("b", 0, data)])).toBe(false);
  });
  it("musicalCards drops canvas state; canvasCardState keeps only drawing state", () => {
    const [card] = musicalCards([node("a", 5)]);
    expect(card).not.toHaveProperty("position");
    expect(canvasCardState(node("a", 5)).position).toEqual({ x: 5, y: 0 });
    expect(canvasCardState(node("a", 5))).not.toHaveProperty("data");
  });
});
