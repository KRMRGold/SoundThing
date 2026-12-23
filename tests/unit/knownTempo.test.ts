import { describe, expect, it } from "vitest";
import { filenameBpm, knownTempo, metadataBpm } from "../../src/audio/knownTempo";

function wavWithAcid(bpm: number): Uint8Array {
  const bytes = new Uint8Array(12 + 8 + 24 + 8);
  const view = new DataView(bytes.buffer);
  bytes.set([... "RIFF"].map((c) => c.charCodeAt(0)), 0);
  bytes.set([... "WAVE"].map((c) => c.charCodeAt(0)), 8);
  bytes.set([... "acid"].map((c) => c.charCodeAt(0)), 12);
  view.setUint32(16, 24, true);
  view.setFloat32(20 + 20, bpm, true); // chunk data at 20, fTempo at +20
  bytes.set([... "data"].map((c) => c.charCodeAt(0)), 44);
  return bytes;
}

function mp3WithTbpm(bpm: string): Uint8Array {
  const frame = [0, ...[...bpm].map((c) => c.charCodeAt(0))];
  const bytes = new Uint8Array(10 + 10 + frame.length);
  bytes.set([... "ID3"].map((c) => c.charCodeAt(0)), 0);
  bytes[3] = 3;
  bytes[9] = 10 + frame.length; // syncsafe tag size
  bytes.set([... "TBPM"].map((c) => c.charCodeAt(0)), 10);
  bytes[17] = frame.length;
  bytes.set(frame, 20);
  return bytes;
}

function flacWithComment(entry: string): Uint8Array {
  const vendor = new Uint8Array(4);
  const comment = [...entry].map((c) => c.charCodeAt(0));
  const body = new Uint8Array(4 + vendor.length + 4 + 4 + comment.length);
  const view = new DataView(body.buffer);
  view.setUint32(4 + vendor.length, 1, true);
  view.setUint32(8 + vendor.length, comment.length, true);
  body.set(comment, 12 + vendor.length);
  const bytes = new Uint8Array(4 + 4 + body.length);
  bytes.set([... "fLaC"].map((c) => c.charCodeAt(0)), 0);
  bytes[4] = 0x84; // last block, type 4 (Vorbis comment)
  bytes[7] = body.length;
  bytes.set(body, 8);
  return bytes;
}

describe("filenameBpm", () => {
  it("reads explicit BPM tokens either side", () => {
    expect(filenameBpm("174BPM_loop.wav")).toBe(174);
    expect(filenameBpm("drum loop 120 BPM.wav")).toBe(120);
    expect(filenameBpm("bpm=97.5_groove.mp3")).toBe(97.5);
    expect(filenameBpm("BPM_140_break.flac")).toBe(140);
    expect(filenameBpm("loop-128-bpm.wav")).toBe(128);
  });
  it("ignores bare numbers and implausible tempos", () => {
    expect(filenameBpm("loop120.wav")).toBeUndefined();
    expect(filenameBpm("take 174.wav")).toBeUndefined();
    expect(filenameBpm("999bpm.wav")).toBeUndefined();
    expect(filenameBpm("bpm.wav")).toBeUndefined();
  });
});

describe("metadataBpm", () => {
  it("reads WAV ACID tempo", () => {
    expect(metadataBpm(wavWithAcid(174))).toBe(174);
  });
  it("reads ID3 TBPM", () => {
    expect(metadataBpm(mp3WithTbpm("128"))).toBe(128);
  });
  it("reads FLAC Vorbis BPM comment", () => {
    expect(metadataBpm(flacWithComment("BPM=97"))).toBe(97);
  });
  it("returns nothing for plain audio bytes", () => {
    expect(metadataBpm(new Uint8Array(64))).toBeUndefined();
  });
});

describe("knownTempo", () => {
  it("metadata wins over filename", () => {
    expect(knownTempo("120BPM_loop.wav", wavWithAcid(174)))
      .toEqual({ bpm: 174, source: "metadata" });
  });
  it("falls back to filename", () => {
    expect(knownTempo("174BPM_loop.wav", new Uint8Array(64)))
      .toEqual({ bpm: 174, source: "filename" });
  });
});
