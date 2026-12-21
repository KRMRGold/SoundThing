import { expect, test } from "vitest";
import { nextScene, sceneRange, withSceneRange, readScenes } from "../../src/audio/scenes";

test("scene references survive partial deletion without duplicates or missing targets", () => {
  const scenes = [{ name: " Verse ", cards: ["a", "gone", "a"] }, { name: "Break", cards: ["gone"] }];
  expect(readScenes(scenes, [{ id: "a" }])).toEqual([{ name: "Verse", cards: ["a"] }]);
  expect(scenes[0].cards).toHaveLength(3);
});

test("scene loops wrap, hold and restore manual transitions", () => {
  const list = ["A", "B", "C"].map(name => ({ name, cards: ["a"] }));
  const all = withSceneRange(list, { start: 0, end: 2 });
  expect(nextScene(all, 2)).toEqual({ index: 0, bars: 1 });
  const tail = readScenes(withSceneRange(all, { start: 1, end: 2 }), [{ id: "a" }]);
  expect(sceneRange(tail)).toEqual({ start: 1, end: 2 });
  expect(nextScene(tail, 2)).toEqual({ index: 1, bars: 1 });
  expect(nextScene(tail, 0)).toBeUndefined();
  expect(nextScene(withSceneRange(tail, { start: 1, end: 1 }), 1)).toBeUndefined();
  expect(withSceneRange(tail)).toEqual(list);
});

test("old workspaces and malformed scene entries cannot create launch targets", () => {
  expect(readScenes(undefined, [])).toEqual([]);
  expect(readScenes([null, { name: 1 }, { name: "Empty", cards: [1, null] }], [{ id: "1" }])).toEqual([]);
});

test("variation offset wraps beat position into unequal loop lengths", async () => {
  const { variationOffset } = await import("../../src/audio/scenes");
  // 120 BPM: 1 beat = 0.5s. Beat 7 into a 6-beat (3s) loop = beat 1.
  expect(variationOffset(7, 120, 0, 3)).toBeCloseTo(0.5);
  expect(variationOffset(2, 120, 1, 3)).toBeCloseTo(2);
  expect(variationOffset(-1, 120, 0, 2)).toBeCloseTo(1.5);
});
