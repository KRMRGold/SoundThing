import { describe, expect, it } from "vitest";
import { audioInputConstraints } from "../../src/audio/audioInput";
import { defaultBlankLoop, isBlankLoopSettings } from "../../src/audio/loopRecordingSettings";

describe("blank-card record input choice", () => {
  it("accepts browser tab and a chosen channel, rejects junk", () => {
    expect(isBlankLoopSettings(defaultBlankLoop)).toBe(true);
    expect(isBlankLoopSettings({ source: "tab", bars: 2 })).toBe(true);
    expect(isBlankLoopSettings({ source: "mic", bars: 0, channel: "input3" })).toBe(true);
    expect(isBlankLoopSettings({ source: "mic", bars: 0, channel: "pair78" })).toBe(true);
    expect(isBlankLoopSettings({ source: "mic", bars: 0, channel: "input9" })).toBe(false);
    expect(isBlankLoopSettings({ source: "kazoo", bars: 0 })).toBe(false);
  });

  it("raw device capture asks for up to 8 channels so Channel can pick", () => {
    const constraints = audioInputConstraints("device-1", true);
    expect(constraints.audio).toMatchObject({
      deviceId: { exact: "device-1" },
      channelCount: { ideal: 8 },
      echoCancellation: false,
    });
  });
});
