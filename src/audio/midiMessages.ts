export type MidiNote = {
  channel: number;
  note: number;
  velocity: number;
  type: "on" | "off";
};

export function parseMidiNote(data: Uint8Array): MidiNote | null {
  if (data.length !== 3) return null;
  const [status, note, velocity] = data;
  const command = status >> 4;
  if ((command !== 8 && command !== 9) || note > 127 || velocity > 127) return null;
  return { channel: (status & 15) + 1, note, velocity: velocity / 127, type: command === 9 && velocity > 0 ? "on" : "off" };
}

export function parseMidiControlChange(data: Uint8Array) {
  if (data.length !== 3) return null;
  const [status, number, value] = data;
  if (status >> 4 !== 0xB || number > 119 || value > 127) return null;
  return { channel: (status & 15) + 1, number, value };
}

export function parseMidiPitchBend(data: Uint8Array) {
  if (data.length !== 3) return null;
  const [status, low, high] = data;
  if (status >> 4 !== 0xE || low > 127 || high > 127) return null;
  const offset = (low | high << 7) - 8192;
  return { channel: (status & 15) + 1, position: offset / (offset < 0 ? 8192 : 8191) };
}
