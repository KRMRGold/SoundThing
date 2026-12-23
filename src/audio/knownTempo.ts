// Known BPM from a file itself: embedded tempo metadata (WAV ACID,
// ID3 TBPM, FLAC/Ogg Vorbis BPM=, MP4 tmpo) or an explicit BPM in the
// filename ("174BPM_loop.wav", "loop 120 BPM.wav"). Exact, so it wins
// over audio detection, which can half/double-time. Pure byte parsing,
// no decode needed — duplicate imports keep their tempo too.
import { isBpm } from "./tempo";

export type KnownTempo = { bpm: number; source: "filename" | "metadata" };

function valid(bpm: number): number | undefined {
  return isBpm(bpm) ? Math.round(bpm * 10) / 10 : undefined;
}

/** Explicit BPM token in a filename, either side: "174bpm", "120 BPM",
 * "bpm=97", "BPM_140". A bare number is not a tempo. */
export function filenameBpm(name: string): number | undefined {
  const base = name.replace(/\.[a-z0-9]+$/i, "");
  const after = base.match(/(?:^|[^0-9.])(\d{2,3}(?:\.\d+)?)\s*[-_ ]?bpm(?![a-z0-9])/i);
  if (after) return valid(Number(after[1]));
  const before = base.match(/(?:^|[^a-z0-9])bpm\s*[:=_-]?\s*(\d{2,3}(?:\.\d+)?)(?![0-9])/i);
  return before ? valid(Number(before[1])) : undefined;
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}
function u32le(bytes: Uint8Array, at: number): number {
  return (bytes[at] | bytes[at + 1] << 8 | bytes[at + 2] << 16 | bytes[at + 3] << 24) >>> 0;
}
function u32be(bytes: Uint8Array, at: number): number {
  return (bytes[at] << 24 | bytes[at + 1] << 16 | bytes[at + 2] << 8 | bytes[at + 3]) >>> 0;
}

/** WAV ACID chunk (Acidized loops): fTempo float32 at chunk offset 20. */
function wavAcidBpm(bytes: Uint8Array): number | undefined {
  if (bytes.length < 44 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WAVE") return undefined;
  let at = 12;
  while (at + 8 <= bytes.length) {
    const id = ascii(bytes, at, 4);
    const size = u32le(bytes, at + 4);
    if (id === "acid" && size >= 24 && at + 8 + 24 <= bytes.length) {
      const view = new DataView(bytes.buffer, bytes.byteOffset + at + 8 + 20, 4);
      return valid(view.getFloat32(0, true));
    }
    if (id === "data") break; // tempo chunks precede audio
    at += 8 + size + (size % 2);
  }
  return undefined;
}

/** ID3v2 TBPM frame (MP3/WAV/AIFF tagging): text, integer BPM. */
function id3Bpm(bytes: Uint8Array): number | undefined {
  if (bytes.length < 10 || ascii(bytes, 0, 3) !== "ID3") return undefined;
  const major = bytes[3];
  const tagSize = (bytes[6] & 0x7f) << 21 | (bytes[7] & 0x7f) << 14 | (bytes[8] & 0x7f) << 7 | (bytes[9] & 0x7f);
  const end = Math.min(bytes.length, 10 + tagSize);
  let at = 10;
  while (at + 10 <= end) {
    const id = ascii(bytes, at, 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const size = major >= 4
      ? (bytes[at + 4] & 0x7f) << 21 | (bytes[at + 5] & 0x7f) << 14 | (bytes[at + 6] & 0x7f) << 7 | (bytes[at + 7] & 0x7f)
      : u32be(bytes, at + 4);
    if (id === "TBPM" && size > 1 && at + 10 + size <= bytes.length) {
      const text = ascii(bytes, at + 11, size - 1).replace(/\0/g, "").trim();
      return valid(Number(text));
    }
    at += 10 + size;
  }
  return undefined;
}

/** Vorbis comment entries ("BPM=174", "TEMPO=120") in FLAC metadata
 * blocks, or the Ogg/Opus comment header near the start of the file. */
function vorbisBpm(bytes: Uint8Array): number | undefined {
  const scan = (start: number, length: number): number | undefined => {
    const text = new TextDecoder("utf-8", { fatal: false })
      .decode(bytes.subarray(start, Math.min(bytes.length, start + length)));
    const match = text.match(/(?:^|[\0\n])(?:BPM|TEMPO)=(\d{2,3}(?:\.\d+)?)/i);
    return match ? valid(Number(match[1])) : undefined;
  };
  if (ascii(bytes, 0, 4) === "fLaC") {
    let at = 4;
    while (at + 4 <= bytes.length) {
      const last = bytes[at] & 0x80;
      const type = bytes[at] & 0x7f;
      const size = bytes[at + 1] << 16 | bytes[at + 2] << 8 | bytes[at + 3];
      if (type === 4) return scan(at + 4, size);
      at += 4 + size;
      if (last) break;
    }
    return undefined;
  }
  if (ascii(bytes, 0, 4) === "OggS") return scan(0, 128 * 1024);
  return undefined;
}

/** MP4/M4A iTunes tempo atom: 'tmpo' box holding a 'data' box whose
 * payload ends in a uint16 BPM. */
function mp4Bpm(bytes: Uint8Array): number | undefined {
  const limit = Math.min(bytes.length, 1024 * 1024);
  for (let at = 4; at + 8 <= limit; at++) {
    if (ascii(bytes, at, 4) !== "tmpo") continue;
    const boxSize = u32be(bytes, at - 4);
    if (boxSize < 24 || at - 4 + boxSize > bytes.length) continue;
    // data box: size, 'data', type flags (4), locale (4), uint16 value.
    if (ascii(bytes, at + 8, 4) !== "data") continue;
    return valid(bytes[at + 20] << 8 | bytes[at + 21]);
  }
  return undefined;
}

export function metadataBpm(bytes: ArrayBuffer | Uint8Array): number | undefined {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return wavAcidBpm(view) ?? id3Bpm(view) ?? vorbisBpm(view) ?? mp4Bpm(view);
}

/** Metadata beats filename: it is the file's own statement of tempo. */
export function knownTempo(name: string, bytes: ArrayBuffer | Uint8Array): KnownTempo | undefined {
  const meta = metadataBpm(bytes);
  if (meta) return { bpm: meta, source: "metadata" };
  const named = filenameBpm(name);
  return named ? { bpm: named, source: "filename" } : undefined;
}
