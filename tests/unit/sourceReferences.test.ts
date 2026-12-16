import { expect, test } from "vitest";
import { unreferencedSourceIds } from "../../src/storage/sourceReferences";

test("all workspaces protect shared audio from collection", () => {
  const live = [{ sourceId: "shared" }, { sourceId: "shared" }];
  const previous = [{ sourceId: "recovery" }];
  const sources = ["shared", "recovery", "unused"];

  live.pop();
  expect(unreferencedSourceIds(sources, [live, previous])).toEqual(["unused"]);
  live.pop();
  expect(unreferencedSourceIds(sources, [live, previous])).toEqual(["shared", "unused"]);
});

test("collection matches reference counts through repeated creates and deletes", () => {
  let seed = 127;
  const random = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % limit;
  };
  const ids = Array.from({ length: 12 }, (_, index) => `source-${index}`);
  const workspaces: { sourceId: string }[][] = [[], [], []];
  const counts = new Map(ids.map((id) => [id, 0]));

  for (let step = 0; step < 400; step += 1) {
    const workspace = workspaces[random(workspaces.length)];
    if (workspace.length && random(3) === 0) {
      const [removed] = workspace.splice(random(workspace.length), 1);
      counts.set(removed.sourceId, counts.get(removed.sourceId)! - 1);
    } else {
      const sourceId = ids[random(ids.length)];
      workspace.push({ sourceId });
      counts.set(sourceId, counts.get(sourceId)! + 1);
    }
    expect(unreferencedSourceIds(ids, workspaces)).toEqual(ids.filter((id) => counts.get(id) === 0));
  }
});
