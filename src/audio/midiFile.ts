// Standard MIDI File import/export + external-output note shaping.
// Pure byte math, no DOM/Web MIDI here: App owns devices and cards.
//
// Import: format 0/1, PPQ division (SMPTE rejected with a clear
// message), running status, tempo + time-signature meta, track names.
// Notes come back in beats so the caller can quantize to 16th steps.
// Export: format 1, one track per pattern row, conductor track with
// tempo/meter, 480 PPQ (a 16th = 120 ticks, exact).

export type MidiFileNote = {
  /** Start in quarter-note beats from the file start. */
  beat: number;
  /** Held length in beats (at least a 64th). */
  lengthBeats: number;
  midi: number;
  /** 0..1 */
  velocity: number;
  channel: number;
};

export type MidiFileTrack = { name: string; channel: number; notes: MidiFileNote[] };

export type MidiFile = {
  bpm?: number;
  meter?: { numerator: number; denominator: number };
  tracks: MidiFileTrack[];
  /** Total length in beats (last note end). */
  beats: number;
};

export const isMidiFileName = (name: string): boolean => /\.midi?$/i.test(name);

const text = (bytes: Uint8Array, start: number, length: number): string =>
  new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(start, start + length));

export function parseMidiFile(bytes: Uint8Array): MidiFile {
  if (bytes.length < 14 || text(bytes, 0, 4) !== "MThd") {
    throw new Error("That is not a MIDI file (no MThd header).");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLength = view.getUint32(4);
  const format = view.getUint16(8);
  const trackCount = view.getUint16(10);
  const division = view.getUint16(12);
  if (format > 1) throw new Error(`MIDI format ${format} is not supported — export as format 0 or 1.`);
  if (division & 0x8000) throw new Error("SMPTE-timed MIDI files are not supported — export with PPQ timing.");
  if (!division) throw new Error("That MIDI file has no timing division.");
  let offset = 8 + headerLength;
  let bpm: number | undefined;
  let meter: MidiFile["meter"];
  const tracks: MidiFileTrack[] = [];
  let beats = 0;
  for (let trackIndex = 0; trackIndex < trackCount && offset + 8 <= bytes.length; trackIndex += 1) {
    const kind = text(bytes, offset, 4);
    const length = view.getUint32(offset + 4);
    offset += 8;
    const end = Math.min(bytes.length, offset + length);
    if (kind !== "MTrk") { offset = end; continue; }
    let tick = 0;
    let running = 0;
    let name = "";
    const open = new Map<string, { tick: number; velocity: number }[]>();
    const notes: MidiFileNote[] = [];
    const readVarlen = (): number => {
      let value = 0;
      for (let i = 0; i < 5 && offset < end; i += 1) {
        const byte = bytes[offset++];
        value = (value << 7) | (byte & 0x7f);
        if (!(byte & 0x80)) break;
      }
      return value;
    };
    const closeNote = (channel: number, midi: number, atTick: number) => {
      const queue = open.get(`${channel}:${midi}`);
      const started = queue?.shift();
      if (!started) return;
      const beat = started.tick / division;
      const lengthBeats = Math.max(1 / 16, (atTick - started.tick) / division);
      notes.push({ beat, lengthBeats, midi, velocity: started.velocity / 127, channel });
      beats = Math.max(beats, beat + lengthBeats);
    };
    while (offset < end) {
      tick += readVarlen();
      if (offset >= end) break;
      let status = bytes[offset];
      if (status & 0x80) { offset += 1; if (status < 0xf0) running = status; }
      else status = running;
      if (status === 0xff) {
        const type = bytes[offset++];
        const size = readVarlen();
        const dataStart = offset;
        offset += size;
        if (type === 0x51 && size === 3 && bpm === undefined) {
          const micros = (bytes[dataStart] << 16) | (bytes[dataStart + 1] << 8) | bytes[dataStart + 2];
          if (micros > 0) bpm = Math.round((60_000_000 / micros) * 10) / 10;
        } else if (type === 0x58 && size >= 2 && !meter) {
          meter = { numerator: bytes[dataStart], denominator: 2 ** bytes[dataStart + 1] };
        } else if ((type === 0x03 || type === 0x04) && !name) {
          name = text(bytes, dataStart, size).trim();
        }
        if (type === 0x2f) break;
        continue;
      }
      if (status === 0xf0 || status === 0xf7) { offset += readVarlen(); continue; }
      const command = status & 0xf0;
      const channel = status & 0x0f;
      const dataBytes = command === 0xc0 || command === 0xd0 ? 1 : 2;
      const first = bytes[offset] ?? 0;
      const second = dataBytes > 1 ? bytes[offset + 1] ?? 0 : 0;
      offset += dataBytes;
      if (command === 0x90 && second > 0) {
        const key = `${channel}:${first}`;
        open.set(key, [...(open.get(key) ?? []), { tick, velocity: second }]);
      } else if (command === 0x80 || (command === 0x90 && second === 0)) {
        closeNote(channel, first, tick);
      }
    }
    for (const [key, queue] of open) {
      const [channel, midi] = key.split(":").map(Number);
      while (queue.length) closeNote(channel, midi, tick);
    }
    offset = end;
    if (notes.length) {
      notes.sort((a, b) => a.beat - b.beat || a.midi - b.midi);
      tracks.push({ name: name || `Track ${tracks.length + 1}`,
        channel: notes[0].channel, notes });
    }
  }
  if (!tracks.length) throw new Error("That MIDI file has no notes in it.");
  return { bpm, meter, tracks, beats };
}

/** Quantize imported notes to 16th steps for a piano roll, capped at
 * the Sequencer's 256-step row length. Returns roll notes + row length
 * (whole bars of 16 steps covering the notes, 16 minimum). */
export function midiNotesToRoll(notes: readonly MidiFileNote[]):
  { roll: { step: number; midi: number; length: number; velocity: number }[]; length: number; truncated: boolean } {
  const seen = new Set<string>();
  const roll: { step: number; midi: number; length: number; velocity: number }[] = [];
  let truncated = false;
  for (const note of notes) {
    const step = Math.round(note.beat * 4);
    if (step >= 256) { truncated = true; continue; }
    const length = Math.max(1, Math.min(256 - step, Math.round(note.lengthBeats * 4)));
    const key = `${step}:${note.midi}`;
    if (seen.has(key)) continue;
    seen.add(key);
    roll.push({ step, midi: note.midi, length,
      velocity: Math.max(0.05, Math.min(1, Math.round(note.velocity * 100) / 100)) });
  }
  roll.sort((a, b) => a.step - b.step || a.midi - b.midi);
  const last = roll.reduce((max, note) => Math.max(max, note.step + note.length), 0);
  const length = Math.max(16, Math.min(256, Math.ceil(last / 16) * 16 || 16));
  return { roll, length, truncated };
}

export type MidiExportTrack = { name: string; channel?: number; notes: MidiFileNote[] };

const varlen = (value: number): number[] => {
  const bytes = [value & 0x7f];
  let rest = value >> 7;
  while (rest > 0) { bytes.unshift((rest & 0x7f) | 0x80); rest >>= 7; }
  return bytes;
};
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] =>
  [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (value: string): number[] => [...new TextEncoder().encode(value)];

export const midiExportPpq = 480;

/** Write a format-1 SMF: conductor track (name/tempo/meter) plus one
 * track per pattern. Notes are in beats; channels default by track
 * order, skipping the drum channel 10 unless a track asks for it. */
export function writeMidiFile(tracks: readonly MidiExportTrack[],
  options: { bpm: number; meter?: { numerator: number; denominator: number }; name?: string }): Uint8Array {
  const ppq = midiExportPpq;
  const chunks: number[][] = [];
  const conductor: number[] = [];
  const meta = (type: number, data: number[]) => [0, 0xff, type, ...varlen(data.length), ...data];
  if (options.name) conductor.push(...meta(0x03, ascii(options.name.slice(0, 64))));
  const micros = Math.round(60_000_000 / Math.max(20, Math.min(400, options.bpm)));
  conductor.push(...meta(0x51, [(micros >> 16) & 0xff, (micros >> 8) & 0xff, micros & 0xff]));
  if (options.meter) {
    conductor.push(...meta(0x58, [options.meter.numerator,
      Math.round(Math.log2(options.meter.denominator)), 24, 8]));
  }
  conductor.push(0, 0xff, 0x2f, 0);
  chunks.push(conductor);
  let autoChannel = 0;
  for (const track of tracks) {
    let channel = track.channel;
    if (channel === undefined) {
      channel = autoChannel;
      autoChannel += 1;
      if (autoChannel === 9) autoChannel = 10; // keep 10 for drums
      if (autoChannel > 15) autoChannel = 0;
    }
    type Event = { tick: number; order: number; bytes: number[] };
    const events: Event[] = [];
    for (const note of track.notes) {
      const start = Math.max(0, Math.round(note.beat * ppq));
      const end = Math.max(start + ppq / 16, Math.round((note.beat + note.lengthBeats) * ppq));
      const velocity = Math.max(1, Math.min(127, Math.round(note.velocity * 127)));
      const midi = Math.max(0, Math.min(127, Math.round(note.midi)));
      events.push({ tick: start, order: 1, bytes: [0x90 | channel, midi, velocity] });
      events.push({ tick: end, order: 0, bytes: [0x80 | channel, midi, 0] });
    }
    events.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const body: number[] = [...meta(0x03, ascii(track.name.slice(0, 64) || "Track"))];
    let last = 0;
    for (const event of events) {
      body.push(...varlen(event.tick - last), ...event.bytes);
      last = event.tick;
    }
    body.push(0, 0xff, 0x2f, 0);
    chunks.push(body);
  }
  const out: number[] = [
    ...ascii("MThd"), ...u32(6), ...u16(1), ...u16(chunks.length), ...u16(ppq),
  ];
  for (const chunk of chunks) out.push(...ascii("MTrk"), ...u32(chunk.length), ...chunk);
  return new Uint8Array(out);
}
