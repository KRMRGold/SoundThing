import { expect, test } from "vitest";
import { parseMidiNote } from "../../src/audio/midiMessages";

test("parses note-on velocity and MIDI channels 1 through 16", () => {
  for (let channel = 1; channel <= 16; channel += 1) {
    const message = Uint8Array.of(0x90 | (channel - 1), 60, 96);
    expect(parseMidiNote(message)).toEqual({ channel, note: 60, type: "on", velocity: 96 / 127 });
  }
});

test("recognizes explicit note-off and velocity-zero note-on", () => {
  expect(parseMidiNote(Uint8Array.of(0x8f, 127, 41))).toMatchObject({ channel: 16, note: 127, type: "off" });
  expect(parseMidiNote(Uint8Array.of(0x90, 0, 0))).toMatchObject({ channel: 1, note: 0, type: "off" });
});

test("ignores other message types, running status and malformed data", () => {
  for (const bytes of [[0xb0, 120, 0], [0xf0, 0, 0xf7], [0xf8], [60, 100], [0x90, 60], [0x90, 160, 100], [0x90, 60, 200], [0x90, 60, 90, 100]]) {
    expect(parseMidiNote(Uint8Array.from(bytes))).toBeNull();
  }
});
