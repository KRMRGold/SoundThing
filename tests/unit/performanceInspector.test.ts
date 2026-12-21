import { describe, expect, it } from "vitest";
import { frameSummary, rankCards } from "../../src/performanceInspector";
describe("performance inspector", () => {
  it("ranks expensive processors and big DOM first, bypass cheap", () => {
    const ranked = rankCards([
      { id: "a", name: "tone", kind: "sound", playing: true, bypassed: false, visual: true, domNodes: 200, canvases: 1 },
      { id: "b", name: "verb", kind: "reverb", playing: false, bypassed: false, visual: false, domNodes: 80, canvases: 0 },
      { id: "c", name: "eq", kind: "eq", playing: false, bypassed: true, visual: true, domNodes: 80, canvases: 1 },
    ]);
    expect(ranked[0].name).toBe("verb");
    expect(ranked[2].name).toBe("eq");
    expect(ranked[2].visualSavingMs).toBeGreaterThan(0);
  });
  it("normalizes filter kinds and only credits throttled visualizers", () => {
    const ranked = rankCards([
      { id: "f", name: "Filter 1", kind: "lowpass", playing: false, bypassed: false, visual: false, domNodes: 97, canvases: 0 },
      { id: "r", name: "rack", kind: "rack", playing: true, bypassed: false, visual: true, domNodes: 575, canvases: 1 },
      { id: "s", name: "sound", kind: "sound", playing: true, bypassed: false, visual: true, domNodes: 575, canvases: 1 },
    ]);
    expect(ranked.find(c => c.id === "f")?.kind).toBe("filter");
    expect(ranked.find(c => c.id === "r")?.visualSavingMs).toBe(0);
    expect(ranked.find(c => c.id === "s")?.visualSavingMs).toBeGreaterThan(0);
  });
  it("summarizes frames", () => {
    const s = frameSummary([16, 16, 32]);
    expect(s.fps).toBeCloseTo(46.9, 0); expect(s.worstMs).toBe(32);
  });
});
