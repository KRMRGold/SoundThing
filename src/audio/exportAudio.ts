import { encodeWave } from "./sampleEditing";

export type ExportFormat = "wav" | "mp3" | "flac";
export const exportFormats: { value: ExportFormat; label: string; extension: string }[] = [
  { value: "wav", label: "WAV", extension: "wav" },
  { value: "mp3", label: "MP3 320k", extension: "mp3" },
  { value: "flac", label: "FLAC", extension: "flac" },
];

const toInt16 = (channels: readonly Float32Array[]) => channels.map((channel) => {
  const out = new Int16Array(channel.length);
  for (let i = 0; i < channel.length; i++) {
    out[i] = Math.round(Math.max(-1, Math.min(1, channel[i])) * 32767);
  }
  return out;
});

/** Encode captured stereo channels for download. WAV is 16-bit PCM,
 * FLAC is lossless 16-bit (verbatim frames), MP3 is 320 kbps via
 * lamejs (lazy-loaded so it stays out of the main bundle). */
export async function encodeExport(channels: readonly Float32Array[], sampleRate: number,
  format: ExportFormat): Promise<Blob> {
  const stereo = channels.length >= 2 ? [channels[0], channels[1]] : [channels[0], channels[0]];
  if (format === "wav") return encodeWave(stereo, sampleRate);
  if (format === "flac") return encodeFlac(stereo, sampleRate);
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const encoder = new Mp3Encoder(2, sampleRate, 320);
  const [left, right] = toInt16(stereo);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < left.length; i += 1152) {
    const chunk = encoder.encodeBuffer(left.subarray(i, i + 1152), right.subarray(i, i + 1152));
    if (chunk.length) parts.push(new Uint8Array(chunk));
  }
  const end = encoder.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts as BlobPart[], { type: "audio/mpeg" });
}

// --- FLAC (verbatim subframes: valid lossless FLAC, no compression
// search — files are ~WAV size but decode everywhere FLAC does) ---

class BitWriter {
  private bytes: number[] = [];
  private current = 0;
  private bits = 0;
  write(value: number, count: number) {
    for (let i = count - 1; i >= 0; i--) {
      this.current = (this.current << 1) | ((value >> i) & 1);
      if (++this.bits === 8) { this.bytes.push(this.current); this.current = 0; this.bits = 0; }
    }
  }
  writeSigned(value: number, count: number) {
    this.write(value < 0 ? value + (1 << count) : value, count);
  }
  align() {
    if (this.bits) { this.bytes.push(this.current << (8 - this.bits)); this.current = 0; this.bits = 0; }
  }
  finish() { this.align(); return new Uint8Array(this.bytes); }
}

function crc8(bytes: Uint8Array) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
  }
  return crc;
}
function crc16(bytes: Uint8Array) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x8005) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function encodeFlac(channels: readonly Float32Array[], sampleRate: number): Blob {
  const channelCount = Math.min(2, channels.length);
  const frames = channels[0].length;
  const blockSize = 4096;
  const int16 = toInt16(channels.slice(0, channelCount));
  const out: Uint8Array[] = [new TextEncoder().encode("fLaC")];

  // STREAMINFO metadata block (last block, type 0, 34 bytes).
  const info = new BitWriter();
  info.write(1, 1); info.write(0, 7); info.write(34, 24);
  info.write(Math.min(blockSize, Math.max(16, frames)), 16); // min blocksize
  info.write(blockSize, 16); // max blocksize
  info.write(0, 24); info.write(0, 24); // min/max framesize unknown
  info.write(sampleRate, 20);
  info.write(channelCount - 1, 3);
  info.write(15, 5); // 16 bps - 1
  info.write(Math.floor(frames / 2 ** 32), 4); info.write(frames >>> 0, 32);
  for (let i = 0; i < 16; i++) info.write(0, 8); // MD5 unknown
  out.push(info.finish());

  let frameNumber = 0;
  for (let start = 0; start < frames; start += blockSize, frameNumber++) {
    const count = Math.min(blockSize, frames - start);
    const header = new BitWriter();
    header.write(0x3ffe, 14); // sync
    header.write(0, 1); // reserved
    header.write(0, 1); // blocking strategy: fixed
    header.write(0b0111, 4); // blocksize: 16-bit (count - 1) follows
    header.write(0, 4); // sample rate from STREAMINFO
    header.write(channelCount - 1, 4);
    header.write(0b100, 3); // 16 bps
    header.write(0, 1); // reserved
    // UTF-8 coded frame number (single byte below 128, then 2-byte form).
    if (frameNumber < 0x80) header.write(frameNumber, 8);
    else if (frameNumber < 0x800) { header.write(0xc0 | (frameNumber >> 6), 8); header.write(0x80 | (frameNumber & 0x3f), 8); }
    else { header.write(0xe0 | (frameNumber >> 12), 8); header.write(0x80 | ((frameNumber >> 6) & 0x3f), 8); header.write(0x80 | (frameNumber & 0x3f), 8); }
    header.write(count - 1, 16);
    const headerBytes = header.finish();
    const frame = new BitWriter();
    for (const byte of headerBytes) frame.write(byte, 8);
    frame.write(crc8(headerBytes), 8);
    for (let channel = 0; channel < channelCount; channel++) {
      frame.write(0, 1); // padding
      frame.write(0b000001, 6); // verbatim subframe
      frame.write(0, 1); // no wasted bits
      for (let i = 0; i < count; i++) frame.writeSigned(int16[channel][start + i], 16);
    }
    frame.align();
    const frameBytes = frame.finish();
    const crc = crc16(frameBytes);
    out.push(frameBytes, new Uint8Array([crc >> 8, crc & 0xff]));
  }
  return new Blob(out as BlobPart[], { type: "audio/flac" });
}

export function exportFileName(base: string, format: ExportFormat, date = new Date()) {
  const stamp = date.toISOString().slice(0, 10);
  const clean = base.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "soundthing";
  return `${clean}-${stamp}.${format}`;
}
