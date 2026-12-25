import { describe, expect, it } from "vitest";
import {
  appendTake, compPromote, compUseWhole, compWholeTake, normalizeTakes,
  removeTake, renderComp, type TakeLane, type TakesState,
} from "../../src/audio/takes";

const lane = (id: string, duration = 2): TakeLane => ({
  id, name: `Take ${id}`, sourceId: `src-${id}`, duration, waveform: [0.5, 0.8],
});
const state = (): TakesState => appendTake(
  appendTake(undefined, lane("1")), lane("2"));

describe("takes and comp", () => {
  it("newest take becomes the comp", () => {
    expect(state().comp).toEqual([{ takeId: "2", start: 0, end: 1 }]);
    expect(compWholeTake(state())?.id).toBe("2");
  });

  it("dragging a span promotes only that span", () => {
    const next = compPromote(state(), "1", 0.25, 0.5);
    expect(next.comp).toEqual([
      { takeId: "2", start: 0, end: 0.25 },
      { takeId: "1", start: 0.25, end: 0.5 },
      { takeId: "2", start: 0.5, end: 1 },
    ]);
    // Reversed drag and tiny drags behave.
    expect(compPromote(state(), "1", 0.5, 0.25).comp).toEqual(next.comp);
    const before = state();
    expect(compPromote(before, "1", 0.5, 0.501)).toBe(before);
  });

  it("promoting over a join merges neighbours", () => {
    const split = compPromote(state(), "1", 0, 0.5);
    const whole = compPromote(split, "1", 0.4, 1);
    expect(whole.comp).toEqual([{ takeId: "1", start: 0, end: 1 }]);
    expect(compUseWhole(state(), "1").comp).toEqual([{ takeId: "1", start: 0, end: 1 }]);
  });

  it("deleting a lane falls its spans to a remaining take", () => {
    const split = compPromote(state(), "1", 0, 0.5);
    const next = removeTake(split, "1")!;
    expect(next.lanes.map((entry) => entry.id)).toEqual(["2"]);
    expect(next.comp).toEqual([{ takeId: "2", start: 0, end: 1 }]);
    expect(removeTake(next, "2")).toBeUndefined();
  });

  it("normalize accepts its own shape and rejects broken comps", () => {
    const good = compPromote(state(), "1", 0.25, 0.75);
    expect(normalizeTakes(JSON.parse(JSON.stringify(good)))).toEqual(good);
    expect(normalizeTakes({ lanes: [lane("1")], comp: [{ takeId: "nope", start: 0, end: 1 }] }))
      .toBeUndefined();
    expect(normalizeTakes({ lanes: [lane("1")], comp: [{ takeId: "1", start: 0, end: 0.5 }] }))
      .toBeUndefined();
    expect(normalizeTakes({ lanes: [], comp: [] })).toBeUndefined();
    expect(normalizeTakes(undefined)).toBeUndefined();
  });

  it("renderComp splices takes at the comp joins", async () => {
    const fakeBuffer = (value: number) => ({
      sampleRate: 1000, length: 2000, duration: 2, numberOfChannels: 1,
      getChannelData: () => new Float32Array(2000).fill(value),
    }) as unknown as AudioBuffer;
    const split = compPromote(state(), "1", 0.5, 1);
    const blob = renderComp(split, new Map([["1", fakeBuffer(0.25)], ["2", fakeBuffer(-0.25)]]));
    expect(blob).not.toBeNull();
    const bytes = new DataView(await blob!.arrayBuffer());
    // Float WAV: header 44 bytes, first half negative, second positive.
    const sample = (frame: number) => bytes.getFloat32(44 + frame * 4, true);
    expect(sample(100)).toBeLessThan(-0.2);
    expect(sample(1900)).toBeGreaterThan(0.2);
    expect(renderComp(split, new Map())).toBeNull();
  });
});
