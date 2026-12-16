import { expect, test } from "vitest";
import { EditHistory, historyLimit } from "../../src/editHistory";

test("undo keeps 200 edits and redo can replay every retained step", () => {
  const history = new EditHistory<number>();
  for (let value = 0; value < historyLimit + 6; value += 1) history.record(value);
  let current = historyLimit + 6;
  for (let count = 0; count < historyLimit; count += 1) {
    const previous = history.step("undo", current);
    expect(previous).toBe(current - 1);
    current = previous!;
  }
  expect(current).toBe(6);
  expect(history.step("undo", current)).toBeUndefined();
  for (let count = 0; count < historyLimit; count += 1) {
    const next = history.step("redo", current);
    expect(next).toBe(current + 1);
    current = next!;
  }
  expect(history.step("redo", current)).toBeUndefined();
});

test("a drag keeps its first snapshot, and a new edit after undo replaces redo", () => {
  const history = new EditHistory<string>();
  const drag = Symbol();
  history.record("before the drag", drag);
  history.record("mid-drag", drag);
  expect(history.step("undo", "after the drag")).toBe("before the drag");
  expect(history.canRedo).toBe(true);
  history.record("before the drag");
  expect(history.canRedo).toBe(false);
  history.clear();
  expect(history.snapshots()).toEqual([]);
});
