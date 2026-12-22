import { expect, test } from "vitest";
import { deriveLoopTempo, loopBeatsFor } from "../../src/audio/tempo";
import { encodeExport, exportFileName } from "../../src/audio/exportAudio";

test("derive loop tempo from selection length instead of seeding master", () => {
  // 4 beats at 97 BPM = 2.474s; master 120 must not seed 120.
  const derived = deriveLoopTempo(4 * 60 / 97, 120);
  expect(derived?.beats).toBe(4);
  expect(derived?.originalBpm).toBeCloseTo(97, 6);
  expect(deriveLoopTempo(2, 120)).toEqual({ beats: 4, originalBpm: 120 });
  expect(deriveLoopTempo(7.2, 100)).toEqual({ beats: 12, originalBpm: 100 });
  expect(deriveLoopTempo(0, 120)).toBeUndefined();
  expect(loopBeatsFor(2.474, 97)).toBe(4);
});

const tone = (seconds: number, rate: number, freq = 440) => {
  const left = new Float32Array(seconds * rate);
  const right = new Float32Array(seconds * rate);
  for (let i = 0; i < left.length; i++) {
    left[i] = Math.sin(2 * Math.PI * freq * i / rate) * 0.5;
    right[i] = left[i];
  }
  return [left, right];
};

test("export encoders produce WAV, FLAC and MP3 with correct magic", async () => {
  const channels = tone(1, 44100);
  const wav = new Uint8Array(await (await encodeExport(channels, 44100, "wav")).arrayBuffer());
  expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
  const flac = new Uint8Array(await (await encodeExport(channels, 44100, "flac")).arrayBuffer());
  expect(String.fromCharCode(...flac.slice(0, 4))).toBe("fLaC");
  // Verbatim FLAC is roughly WAV-sized, never tiny/empty.
  expect(flac.length).toBeGreaterThan(44100 * 2);
  const mp3 = new Uint8Array(await (await encodeExport(channels, 44100, "mp3")).arrayBuffer());
  expect(mp3.length).toBeGreaterThan(1000);
  expect(mp3[0]).toBe(0xff);
  expect(mp3[1] & 0xe0).toBe(0xe0); // frame sync
  expect(exportFileName("My Mix!", "mp3", new Date("2026-12-22T00:00:00Z"))).toBe("my-mix-2026-12-22.mp3");
});
