import { describe, expect, it } from "vitest";
import { largeBatchBytes, largeFileBytes, largeImportWarning } from "../../src/storage/importWarning";

describe("largeImportWarning", () => {
  it("stays quiet for ordinary imports", () => {
    expect(largeImportWarning([{ name: "loop.wav", size: largeFileBytes - 1 }])).toBeUndefined();
    expect(largeImportWarning([
      { name: "a.wav", size: largeBatchBytes / 3 - 1 },
      { name: "b.wav", size: largeBatchBytes / 3 - 1 },
      { name: "c.wav", size: largeBatchBytes / 3 - 1 },
    ])).toBeUndefined();
  });

  it("warns on a single large file and still continues", () => {
    const warning = largeImportWarning([{ name: "huge.wav", size: largeFileBytes }]);
    expect(warning).toContain("huge.wav is 50 MB");
    expect(warning).toContain("Continuing");
  });

  it("warns on a large batch by total size", () => {
    const warning = largeImportWarning([
      { name: "a.wav", size: 40 * 1024 * 1024 },
      { name: "b.wav", size: 40 * 1024 * 1024 },
      { name: "c.wav", size: 40 * 1024 * 1024 },
      { name: "d.wav", size: 40 * 1024 * 1024 },
    ]);
    expect(warning).toContain("4 files, 160 MB total");
    expect(warning).toContain("largest a.wav, 40 MB");
  });
});
