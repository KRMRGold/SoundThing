import { describe, expect, it } from "vitest";
import { defaultLiveInput, isLiveInputSettings, liveGateOpen, liveInputChannelRoute } from "../../src/audio/liveInput";
import { validateRouting } from "../../src/audio/routing";

describe("live input settings", () => {
  it("validates shape and bounds", () => {
    expect(isLiveInputSettings(defaultLiveInput)).toBe(true);
    expect(isLiveInputSettings({ ...defaultLiveInput, source: "kazoo" })).toBe(false);
    expect(isLiveInputSettings({ ...defaultLiveInput, gainDb: 99 })).toBe(false);
    expect(isLiveInputSettings({ ...defaultLiveInput, monitor: "yes" })).toBe(false);
  });

  it("gate opens above threshold with hysteresis, -60 is off", () => {
    expect(liveGateOpen(0, -60, false)).toBe(true);
    expect(liveGateOpen(0.01, -20, false)).toBe(false); // -40 dB peak
    expect(liveGateOpen(0.2, -20, false)).toBe(true);
    expect(liveGateOpen(0.08, -20, true)).toBe(true); // hysteresis holds
    expect(liveGateOpen(0.05, -20, true)).toBe(false);
  });

  it("routing round-trips, monitor never survives a load, nothing wires in", () => {
    const routing = validateRouting({
      filters: [],
      liveInputs: [{ id: "live1", name: "Live Input 1", position: { x: 0, y: 0 },
        settings: { ...defaultLiveInput, monitor: true, source: "guitar" } }],
      routes: [],
    }, new Set());
    expect(routing.liveInputs?.[0].settings.monitor).toBe(false);
    expect(routing.liveInputs?.[0].settings.source).toBe("mic"); // legacy Guitar source folds into Mic / Line
    expect(() => validateRouting({
      filters: [],
      liveInputs: [{ id: "live1", name: "Live Input 1", position: { x: 0, y: 0 },
        settings: defaultLiveInput }],
      routes: [{ soundId: "live1", filterId: "live1" }],
    }, new Set())).toThrow();
  });
});

describe("separate multi-input channels", () => {
  it("routes mono inputs and stereo pairs from one interface", () => {
    expect(liveInputChannelRoute("left")).toEqual([0, 0]);
    expect(liveInputChannelRoute("input3")).toEqual([2, 2]);
    expect(liveInputChannelRoute("input8")).toEqual([7, 7]);
    expect(liveInputChannelRoute("pair56")).toEqual([4, 5]);
    expect(isLiveInputSettings({ ...defaultLiveInput, channel: "pair78" })).toBe(true);
  });
});
