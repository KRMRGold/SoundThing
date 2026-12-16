type ToneSegment = { freq: number; seconds: number };

// Match the standard Chromium CI audio context rate for exact frame/region assertions.
// Resampling behavior should be tested separately, not introduced by every fixture.
export const fixtureSampleRate = 44_100;

function makeWav(samples: Int16Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(44 + samples.byteLength);
  const view = new DataView(bytes.buffer);
  const encoder = new TextEncoder();
  bytes.set(encoder.encode("RIFF"), 0);
  view.setUint32(4, bytes.length - 8, true);
  bytes.set(encoder.encode("WAVEfmt "), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  bytes.set(encoder.encode("data"), 36);
  view.setUint32(40, samples.byteLength, true);
  samples.forEach((sample, index) => view.setInt16(44 + index * 2, sample, true));
  return bytes;
}

export function makeToneWav({ segments, sampleRate = fixtureSampleRate }: { segments: ToneSegment[]; sampleRate?: number }) {
  const lengths = segments.map(({ seconds }) => Math.round(seconds * sampleRate));
  const samples = new Int16Array(lengths.reduce((total, length) => total + length, 0));
  let offset = 0;
  segments.forEach(({ freq }, index) => {
    const length = lengths[index];
    for (let i = 0; i < length; i += 1) {
      samples[offset + i] = Math.round(8192 * Math.sin((2 * Math.PI * freq * i) / sampleRate));
    }
    offset += length;
  });
  return makeWav(samples, sampleRate);
}

export function makeClickWav({ clicksAtSeconds, seconds, sampleRate = fixtureSampleRate }: {
  clicksAtSeconds: number[];
  seconds: number;
  sampleRate?: number;
}) {
  const samples = new Int16Array(Math.round(seconds * sampleRate));
  for (const time of clicksAtSeconds) {
    const index = Math.round(time * sampleRate);
    if (index < 0 || index >= samples.length) throw new RangeError("Click is outside the fixture.");
    samples[index] = 8192;
  }
  return makeWav(samples, sampleRate);
}
