import { beforeEach, describe, expect, it } from "vitest";
import { clearPerformanceEvents, deletePerformanceEvent, performanceEvents,
  performanceWindow, recordPerformanceEvent, shiftPerformanceEvent } from "../../src/audio/performanceCapture";

describe("performance capture", () => {
  beforeEach(clearPerformanceEvents);

  it("records notes, knobs, mutes and scenes; knob drags coalesce", () => {
    recordPerformanceEvent({ kind: "note", cardId: "a", beat: 8, note: 60, label: "a · C4" });
    recordPerformanceEvent({ kind: "knob", cardId: "a", beat: 8.1, parameter: "level", position: 40, label: "a · Level 40%" });
    recordPerformanceEvent({ kind: "knob", cardId: "a", beat: 8.2, parameter: "level", position: 55, label: "a · Level 55%" });
    recordPerformanceEvent({ kind: "mute", cardId: "a", beat: 9, muted: true, label: "a · Mute" });
    recordPerformanceEvent({ kind: "scene", beat: 10, sceneName: "Groove", label: "Scene · Groove" });
    const all = performanceEvents();
    expect(all.map((event) => event.kind)).toEqual(["note", "knob", "mute", "scene"]);
    expect(all[1].position).toBe(55);
  });

  it("window makes beats relative; events shift and delete", () => {
    recordPerformanceEvent({ kind: "note", cardId: "a", beat: 9, note: 60, label: "a · C4" });
    recordPerformanceEvent({ kind: "note", cardId: "a", beat: 1, note: 62, label: "old" });
    const [event] = performanceWindow(performanceEvents(), 11, 2);
    expect(event.beat).toBe(5); // window 4..12
    shiftPerformanceEvent(event.id, 2);
    expect(performanceWindow(performanceEvents(), 11, 2)[0].beat).toBe(5.5);
    deletePerformanceEvent(event.id);
    expect(performanceWindow(performanceEvents(), 11, 2)).toHaveLength(0);
  });
});
