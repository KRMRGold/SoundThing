import { describe, expect, it } from "vitest";
import { isMidiFileName, midiNotesToRoll, parseMidiFile, writeMidiFile } from "../../src/audio/midiFile";

describe("MIDI file import/export", () => {
  it("round-trips tempo, meter, track names, notes and velocity", () => {
    const bytes = writeMidiFile([
      { name: "Lead", notes: [
        { beat: 0, lengthBeats: 0.5, midi: 60, velocity: 0.8, channel: 0 },
        { beat: 1, lengthBeats: 1, midi: 64, velocity: 0.5, channel: 0 },
        { beat: 1, lengthBeats: 1, midi: 67, velocity: 1, channel: 0 },
      ] },
      { name: "Drums", channel: 9, notes: [
        { beat: 0, lengthBeats: 0.25, midi: 36, velocity: 1, channel: 9 },
        { beat: 0.5, lengthBeats: 0.25, midi: 38, velocity: 0.7, channel: 9 },
      ] },
    ], { bpm: 174, meter: { numerator: 7, denominator: 8 }, name: "SoundThing" });
    const parsed = parseMidiFile(bytes);
    expect(parsed.bpm).toBe(174);
    expect(parsed.meter).toEqual({ numerator: 7, denominator: 8 });
    expect(parsed.tracks.map((track) => track.name)).toEqual(["Lead", "Drums"]);
    expect(parsed.tracks[0].notes).toHaveLength(3);
    expect(parsed.tracks[0].notes[0]).toMatchObject({ beat: 0, midi: 60 });
    expect(parsed.tracks[0].notes[0].lengthBeats).toBeCloseTo(0.5);
    expect(parsed.tracks[0].notes[0].velocity).toBeCloseTo(0.8, 1);
    expect(parsed.tracks[1].channel).toBe(9);
    expect(parsed.beats).toBeCloseTo(2);
  });

  it("parses running status and velocity-0 note-offs from other DAWs", () => {
    // Hand-built format 0, 96 PPQ: C4 on, E4 on (running status),
    // C4 off via velocity 0, E4 off.
    const bytes = new Uint8Array([
      0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96,
      0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 18,
      0, 0x90, 60, 100,
      48, 64, 90,
      48, 60, 0,
      0, 0x80, 64, 0,
      0, 0xff, 0x2f, 0,
    ]);
    const parsed = parseMidiFile(bytes);
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0].notes.map((note) => [note.midi, note.beat]))
      .toEqual([[60, 0], [64, 0.5]]);
    expect(parsed.tracks[0].notes[0].lengthBeats).toBeCloseTo(1);
  });

  it("rejects non-MIDI and note-less files with a clear message", () => {
    expect(() => parseMidiFile(new TextEncoder().encode("not a midi file at all")))
      .toThrow(/not a MIDI file/);
    const empty = writeMidiFile([{ name: "Empty", notes: [] }], { bpm: 120 });
    expect(() => parseMidiFile(empty)).toThrow(/no notes/);
  });

  it("quantizes to 16th roll steps and caps at 256", () => {
    const { roll, length, truncated } = midiNotesToRoll([
      { beat: 0.1, lengthBeats: 0.4, midi: 60, velocity: 0.9, channel: 0 },
      { beat: 4, lengthBeats: 1, midi: 62, velocity: 0.5, channel: 0 },
      { beat: 20, lengthBeats: 1, midi: 64, velocity: 0.5, channel: 0 },
      { beat: 70, lengthBeats: 1, midi: 65, velocity: 0.5, channel: 0 },
    ]);
    expect(roll[0]).toMatchObject({ step: 0, midi: 60, length: 2 });
    expect(roll[1]).toMatchObject({ step: 16, length: 4 });
    expect(roll[2]).toMatchObject({ step: 80, midi: 64 });
    expect(length).toBe(96);
    expect(truncated).toBe(true);
  });

  it("recognizes .mid/.midi names", () => {
    expect(isMidiFileName("loop.mid")).toBe(true);
    expect(isMidiFileName("LOOP.MIDI")).toBe(true);
    expect(isMidiFileName("loop.wav")).toBe(false);
  });
});
