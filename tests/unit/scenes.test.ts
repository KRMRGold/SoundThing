import { expect, test } from "vitest";
import { readScenes } from "../../src/audio/scenes";

test("scene references survive partial deletion without duplicates or missing targets", () => {
  const scenes = [{ name: " Verse ", cards: ["a", "gone", "a"] }, { name: "Break", cards: ["gone"] }];
  expect(readScenes(scenes, [{ id: "a" }])).toEqual([{ name: "Verse", cards: ["a"] }]);
  expect(scenes[0].cards).toHaveLength(3);
});

test("old workspaces and malformed scene entries cannot create launch targets", () => {
  expect(readScenes(undefined, [])).toEqual([]);
  expect(readScenes([null, { name: 1 }, { name: "Empty", cards: [1, null] }], [{ id: "1" }])).toEqual([]);
});
