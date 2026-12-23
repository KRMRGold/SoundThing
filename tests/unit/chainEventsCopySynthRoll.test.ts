import { describe, expect, it } from "vitest";
import {
  expandPatternColumn, insertPatternCells, isPatternSettings, normalizePatternSettings,
  pastePatternColumn, patternEverySounds, updatePatternCellControl,
  updatePatternColumnControl, type PatternSettings,
} from "../../src/audio/patternCard";
import { eventTriggerLabel, normalizeEventLink, validateRouting } from "../../src/audio/routing";
import { planOfflineEvents } from "../../src/audio/offlineEvents";
import type { SoundThingNode } from "../../src/cardTypes";

const base: PatternSettings = { columns: [
  { cells: [{ cardId: "a", beats: 1 }, { cardId: "b", beats: 2 }], lengthBeats: 3 },
  { cells: [{ cardId: "c", beats: 1 }], lengthBeats: 1 },
] };

describe("Chain missing 3 model", () => {
  it("Every offset shifts phase", () => {
    expect([1, 2, 3, 4].map((cycle) => patternEverySounds(2, 1, cycle)))
      .toEqual([false, true, false, true]);
    expect(patternEverySounds(undefined, 3, 1)).toBe(true);
  });

  it("normalizes/validates lane controls and note/pad/velocity steps", () => {
    const settings = normalizePatternSettings({ columns: [{
      cells: [{ cardId: "a", beats: 1, every: 2, everyOffset: 1, note: 64, velocity: 50 },
        { cardId: "r", beats: 1, pad: 2 }],
      lengthBeats: 2, divider: 2, chance: 50, gate: 75, reverse: true,
    }] });
    expect(isPatternSettings(settings)).toBe(true);
    expect(settings.columns[0]).toMatchObject({ divider: 2, chance: 50, gate: 75, reverse: true });
    expect(settings.columns[0].cells[0]).toMatchObject(
      { every: 2, everyOffset: 1, note: 64, velocity: 50 });
    const segments = expandPatternColumn(settings.columns[0], false, true);
    expect(segments[0]).toMatchObject({ cardId: "r", pad: 2 });
    expect(segments[1]).toMatchObject({ cardId: "a", note: 64, velocity: 50, everyOffset: 1 });
  });

  it("copy/paste insert steps and lanes as independent copies", () => {
    const inserted = insertPatternCells(base, 0, 1, [{ cardId: "x", beats: 1, note: 60 }]);
    expect(inserted.columns[0].cells.map((cell) => cell.cardId)).toEqual(["a", "x", "b"]);
    expect(inserted.columns[0].lengthBeats).toBe(4);
    const pasted = pastePatternColumn(base, base.columns[0], 0);
    expect(pasted.columns).toHaveLength(3);
    pasted.columns[1].cells[0].beats = 9;
    expect(base.columns[0].cells[0].beats).toBe(1);
  });

  it("lane/step controls clear back to defaults", () => {
    let settings = updatePatternColumnControl(base, 0, "divider", 4);
    expect(settings.columns[0].divider).toBe(4);
    settings = updatePatternColumnControl(settings, 0, "divider", 1);
    expect(settings.columns[0].divider).toBeUndefined();
    settings = updatePatternCellControl(settings, 0, 0, "note", 72);
    settings = updatePatternCellControl(settings, 0, 0, "pad", 3);
    expect(settings.columns[0].cells[0]).toMatchObject({ pad: 3 });
    expect(settings.columns[0].cells[0].note).toBeUndefined();
  });
});

describe("Chain event links", () => {
  it("normalize/label lane triggers and per-lane advance", () => {
    const link = normalizeEventLink({ sourceId: "chain", targetId: "other",
      trigger: "chainWrap", sourceLane: 1, action: "advance", targetLane: 0, every: 2 });
    expect(link).toMatchObject({ sourceLane: 1, targetLane: 0, every: 2 });
    expect(eventTriggerLabel(link)).toBe("Chain wrap lane 2, every 2 wraps");
    expect(normalizeEventLink({ sourceId: "s", targetId: "t", trigger: "loop",
      action: "toggle", sourceLane: 1 }).sourceLane).toBeUndefined();
  });

  it("routing validation accepts a Chain event source", () => {
    const graph = validateRouting({ filters: [], routes: [], eventLinks: [
      { sourceId: "chain", targetId: "sound", trigger: "finished", action: "play" },
      { sourceId: "sound", targetId: "chain", trigger: "loop", action: "advance", targetLane: 1 },
    ] }, new Set(["sound"]), new Set(["sound", "chain"]), new Set(["sound"]),
    new Map([["chain", "chain" as const]]));
    expect(graph.eventLinks).toHaveLength(2);
  });
});

describe("offline Chain lane/step controls", () => {
  it("divider stretches, Every offset phases, note/velocity render", () => {
    const buffer = { duration: 4 } as AudioBuffer;
    const sound = { id: "a", data: { sourceId: "src", sourceName: "a.wav", duration: 4,
      sampleStart: 0, sampleEnd: 4, volumeDb: 0, playbackRate: 1, instrument: { rootNote: 60 } } } as unknown as SoundThingNode;
    const chain = { id: "chain", data: { sourceName: "Chain", playing: true, pattern: {
      columns: [{ cells: [{ cardId: "a", beats: 1, every: 2, everyOffset: 1, note: 72, velocity: 50 }],
        lengthBeats: 1, divider: 2 }],
    } } } as unknown as SoundThingNode;
    const plan = planOfflineEvents([sound, chain], 4, 120, () => buffer, true);
    // 120 BPM, divider 2: lane cycle = 1 beat * 2 * 0.5s = 1s.
    // Every 2 offset 1 sounds on cycles 2 and 4 -> t=1s and t=3s.
    expect(plan.events.map((event) => event.time)).toEqual([1, 3]);
    expect(plan.events[0].rate).toBeCloseTo(2);
    expect(plan.events[0].levelDb).toBeCloseTo(-6.02, 1);
    expect(plan.blockers).toEqual([]);
  });
});
