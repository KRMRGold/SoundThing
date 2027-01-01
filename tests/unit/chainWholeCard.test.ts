import { describe, expect, it } from "vitest";
import {
  chainStepBeats, chainStepPassBeats, expandPatternColumn, isPatternSettings,
  normalizePatternSettings, updatePatternCellControl, updatePatternCellPlayMode,
  updatePatternMode,
} from "../../src/audio/patternCard";

const cycle = (id: string) => (id === "seq" ? 8 : undefined);

describe("Chain whole-card steps", () => {
  it("Sequence runs the card's full length, Sample/Gate use step beats", () => {
    expect(chainStepPassBeats({ cardId: "seq", beats: 1, playMode: "sequence" }, cycle)).toBe(8);
    expect(chainStepPassBeats({ cardId: "seq", beats: 2, playMode: "gate" }, cycle)).toBe(2);
    expect(chainStepPassBeats({ cardId: "seq", beats: 2, playMode: "sample" }, cycle)).toBe(2);
    // No known sequence: Sequence falls back to the step's beats.
    expect(chainStepPassBeats({ cardId: "x", beats: 3, playMode: "sequence" }, cycle)).toBe(3);
  });

  it("annotations are numbers: offset, start bar, length %, repeat", () => {
    const cell = { cardId: "seq", beats: 1, playMode: "sequence" as const,
      offsetBeats: 2, startBar: 2, lengthPct: 75, repeats: 2 };
    // Window bar 2..75% of 8 beats = 6-4 = 2 beats a pass, twice, +2 offset.
    expect(chainStepPassBeats(cell, cycle)).toBe(2);
    expect(chainStepBeats(cell, cycle)).toBe(6);
    const segments = expandPatternColumn(
      { lengthBeats: 1, cells: [cell] }, false, false, undefined, { cycleBeats: cycle });
    expect(segments.map((s) => [s.startBeats, s.beats, s.offsetBeats ?? 0]))
      .toEqual([[0, 4, 2], [4, 2, 0]]);
    expect(segments.every((s) => s.retrigger && s.playMode === "sequence")).toBe(true);
  });

  it("lane timing follows whole-card lengths in Steps mode", () => {
    const column = { lengthBeats: 2, cells: [
      { cardId: "seq", beats: 1, playMode: "sequence" as const },
      { cardId: "x", beats: 1 },
    ] };
    const segments = expandPatternColumn(column, false, false, undefined, { cycleBeats: cycle });
    expect(segments.map((s) => [s.cardId, s.startBeats, s.beats]))
      .toEqual([["seq", 0, 8], ["x", 8, 1]]);
  });

  it("Launch mode loops only the launched row, own length", () => {
    const column = { lengthBeats: 2, cells: [
      { cardId: "x", beats: 1 },
      { cardId: "seq", beats: 1, playMode: "sequence" as const },
    ] };
    expect(expandPatternColumn(column, false, false, undefined,
      { cycleBeats: cycle, launchRow: 1 }))
      .toEqual([{ cellIndex: 1, cardId: "seq", beats: 8, startBeats: 0, playMode: "sequence" }]);
    // A lane with no step on the launched row is silent, not stuck.
    expect(expandPatternColumn({ lengthBeats: 1, cells: [{ cardId: "x", beats: 1 }] },
      false, false, undefined, { launchRow: 3 }))
      .toEqual([{ cellIndex: -1, cardId: null, beats: 4, startBeats: 0 }]);
  });

  it("normalizes, validates and edits the new fields", () => {
    const settings = normalizePatternSettings({ mode: "launch", launchRow: 1, columns: [
      { lengthBeats: 4, cells: [
        { cardId: "a", beats: 4, playMode: "gate", offsetBeats: 1.1, startBar: 2, lengthPct: 52 },
        { cardId: "b", beats: 4, playMode: "bogus", offsetBeats: 99, startBar: 0, lengthPct: 100 },
      ] },
    ] });
    expect(settings.mode).toBe("launch");
    expect(settings.launchRow).toBe(1);
    expect(settings.columns[0].cells[0]).toMatchObject(
      { playMode: "gate", offsetBeats: 1, startBar: 2, lengthPct: 50 });
    expect(settings.columns[0].cells[1].playMode).toBeUndefined();
    expect(isPatternSettings(settings)).toBe(true);
    expect(isPatternSettings({ ...settings, mode: "steps" })).toBe(false);

    let next = updatePatternCellPlayMode(settings, 0, 1, "sequence");
    next = updatePatternCellControl(next, 0, 1, "offsetBeats", 2);
    next = updatePatternCellControl(next, 0, 1, "startBar", 3);
    next = updatePatternCellControl(next, 0, 1, "lengthPct", 25);
    expect(next.columns[0].cells[1]).toMatchObject(
      { playMode: "sequence", offsetBeats: 2, startBar: 3, lengthPct: 25 });
    expect(isPatternSettings(next)).toBe(true);
    const steps = updatePatternMode(next, "steps");
    expect(steps.mode).toBeUndefined();
    expect(steps.launchRow).toBeUndefined();
  });
});
