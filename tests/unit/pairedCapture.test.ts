import { describe, expect, it } from "vitest";
import { pairedAudioSilent, pairedWindow, slicePairedAudio } from "../../src/audio/pairedCapture";
import { actionsToSequencerWindow, type RecentAction } from "../../src/audio/recentActions";

describe("paired audio + MIDI capture", () => {
  it("window is the last bars with the current bar last", () => {
    expect(pairedWindow(10.5, 2)).toEqual({ startBeat: 4, endBeat: 12 });
    expect(pairedWindow(12, 1)).toEqual({ startBeat: 12, endBeat: 16 });
    expect(pairedWindow(0.2, 4)).toEqual({ startBeat: -12, endBeat: 4 });
  });

  it("slices exactly the window, padding silence past the snapshot", () => {
    // Snapshot covers context time 10..12 at 10 Hz; window 9..13.
    const channel = Float32Array.from({ length: 20 }, (_, i) => i + 1);
    const [sliced] = slicePairedAudio([channel], 10, 10, 9, 13);
    expect(sliced.length).toBe(40);
    expect([...sliced.subarray(0, 10)]).toEqual(Array(10).fill(0));
    expect([...sliced.subarray(10, 30)]).toEqual([...channel]);
    expect([...sliced.subarray(30)]).toEqual(Array(10).fill(0));
    expect(pairedAudioSilent([sliced])).toBe(false);
    expect(pairedAudioSilent([new Float32Array(8)])).toBe(true);
  });

  it("pattern covers the same explicit window as the audio", () => {
    const note = (beat: number, midi: number): RecentAction => ({
      id: `a${beat}`, kind: "note", cardId: "keys", label: "keys", beat, at: 0, note: midi, velocity: 0.8,
    });
    const captured = actionsToSequencerWindow([note(3.9, 60), note(4, 60), note(5.5, 64), note(12, 67)], 4, 12);
    expect(captured.eventCount).toBe(2);
    expect(captured.settings.length).toBe(32);
    const rows = captured.settings.rows;
    expect(rows.find((row) => row.note === 60)?.steps[0]).toBe(true);
    expect(rows.find((row) => row.note === 64)?.steps[6]).toBe(true);
  });
});
