import { describe, expect, it } from "vitest";
import { mergeRecentProjects } from "../../src/storage/recentProjects";

describe("mergeRecentProjects", () => {
  it("puts the newest first, dedupes by name, and caps the list", () => {
    const current = [
      { name: "alpha.soundthing", at: 3 },
      { name: "beta.soundthing", at: 2 },
      { name: "gamma.soundthing", at: 1 },
    ];
    expect(mergeRecentProjects(current, { name: "BETA.soundthing", at: 4 }).map((e) => e.name))
      .toEqual(["BETA.soundthing", "alpha.soundthing", "gamma.soundthing"]);
    expect(mergeRecentProjects(current, { name: "delta.soundthing", at: 4 }, 2).map((e) => e.name))
      .toEqual(["delta.soundthing", "alpha.soundthing"]);
    expect(mergeRecentProjects(current, { name: "  ", at: 4 })).toEqual(current);
  });
});
