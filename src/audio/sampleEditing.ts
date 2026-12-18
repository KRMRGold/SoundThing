import type { FadeCurve } from "./playback";
export const waveShapes = ["Sine", "Triangle", "Square", "Sawtooth", "White noise", "Pink noise", "Brown noise", "Draw"] as const;
export type WaveShape = typeof waveShapes[number];
export type AudioRegion = {
  sourceId: string;
  name: string;
  start: number;
  end: number;
  fadeIn?: boolean;
  fadeOut?: boolean;
};
export const maxParts = 64;
export const maxSilenceMs = 10_000;
export type SilenceInsertion = { lengthMs: number; smoothEdges: boolean } & ({ at: number } | { afterRegion: number });
export type SilenceEdit = SilenceInsertion | { silenceSelection: true; smoothEdges: boolean };
export type DrawPoint = { time: number; value: number };
export type DrawEdit = { drawPoints: DrawPoint[] };
export type AudioEdit = SilenceEdit | DrawEdit | "keep-selection" | "reverse" | "normalize" | "trim-silence";
const renderRate = 48_000;

// Preserve the selected material, including a gap inserted at either selection edge.
export function rangeAfterGap(start: number, end: number, at: number, length: number, sampleRate: number) {
  const epsilon = 0.5 / sampleRate;
  if (at < start - epsilon) return { start: start + length, end: end + length };
  if (at <= end + epsilon) return { start, end: end + length };
  return { start, end };
}

export function createSilence(lengthMs: number, sampleRate = renderRate) {
  if (!Number.isInteger(lengthMs) || lengthMs < 1 || lengthMs > maxSilenceMs) {
    throw new Error(`Choose a silence length from 1 to ${maxSilenceMs} ms.`);
  }
  return new AudioBuffer({ numberOfChannels: 1, length: Math.max(1, Math.round(lengthMs * sampleRate / 1000)), sampleRate });
}

export function splitForSilence(region: AudioRegion, at: number) {
  if (!Number.isFinite(at) || at - region.start < 1 / renderRate || region.end - at < 1 / renderRate) {
    throw new Error("Choose a point inside the audio to insert silence.");
  }
  return [
    { ...region, end: at, fadeOut: undefined },
    { ...region, start: at, fadeIn: undefined },
  ];
}

export function splitSequenceForSilence(parts: AudioRegion[], at: number) {
  if (!Number.isFinite(at) || at < 0) throw new Error("Choose a gap position within the audio.");
  if (at < 1 / renderRate) return { parts, after: -1 };
  let elapsed = 0;
  for (const [index, part] of parts.entries()) {
    const end = elapsed + part.end - part.start;
    if (Math.abs(at - end) < 1 / renderRate) return { parts, after: index };
    if (at < end) {
      const split = splitForSilence(part, part.start + at - elapsed);
      return { parts: [...parts.slice(0, index), ...split, ...parts.slice(index + 1)], after: index };
    }
    elapsed = end;
  }
  throw new Error("Choose a gap position within the audio.");
}

export function joinWithSilence(parts: AudioRegion[], after: number, gap: AudioRegion, smoothEdges: boolean) {
  if (!Number.isInteger(after) || after < -1 || after >= parts.length) {
    throw new Error("Choose the regions around the silence.");
  }
  if (parts.length >= maxParts) throw new Error(`A card can hold up to ${maxParts} regions.`);
  const next = parts.slice();
  if (smoothEdges && next[after]) next[after] = { ...next[after], fadeOut: true };
  if (smoothEdges && next[after + 1]) next[after + 1] = { ...next[after + 1], fadeIn: true };
  next.splice(after + 1, 0, gap);
  return next;
}

export function isAudioRegion(value: unknown): value is AudioRegion {
  if (!value || typeof value !== "object") return false;
  const { sourceId, name, start, end, fadeIn, fadeOut } = value as Partial<AudioRegion>;
  return typeof sourceId === "string" && sourceId.length > 0 && typeof name === "string"
    && typeof start === "number" && Number.isFinite(start) && start >= 0
    && typeof end === "number" && Number.isFinite(end) && end > start
    && (fadeIn === undefined || typeof fadeIn === "boolean")
    && (fadeOut === undefined || typeof fadeOut === "boolean");
}

export function encodeWave(channels: readonly Float32Array[], sampleRate: number, preserveFloat = false): Blob {
  const bytesPerSample = preserveFloat ? 4 : 2;
  const block = channels.length * bytesPerSample;
  const frames = channels[0].length;
  const data = new ArrayBuffer(44 + frames * block);
  const header = new DataView(data);
  const ascii = (offset: number, text: string) => new Uint8Array(data, offset, text.length).set(new TextEncoder().encode(text));
  ascii(0, "RIFF"); header.setUint32(4, data.byteLength - 8, true);
  ascii(8, "WAVEfmt "); header.setUint32(16, 16, true);
  header.setUint16(20, preserveFloat ? 3 : 1, true); header.setUint16(22, channels.length, true);
  header.setUint32(24, sampleRate, true); header.setUint32(28, sampleRate * block, true);
  header.setUint16(32, block, true); header.setUint16(34, bytesPerSample * 8, true);
  ascii(36, "data"); header.setUint32(40, data.byteLength - 44, true);
  for (let frame = 0; frame < frames; frame += 1) {
    for (let ch = 0; ch < channels.length; ch += 1) {
      const offset = 44 + frame * block + ch * bytesPerSample;
      const sample = channels[ch][frame];
      if (preserveFloat) header.setFloat32(offset, sample, true);
      else header.setInt16(offset, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true);
    }
  }
  return new Blob([data], { type: "audio/wav" });
}

export function renderSilencedAudio(audio: AudioBuffer, start: number, end: number, smoothEdges: boolean,
  clipStart = 0, clipEnd = audio.duration) {
  const rate = audio.sampleRate;
  const from = Math.round(clipStart * rate);
  const to = Math.min(audio.length, Math.round(clipEnd * rate));
  if (from >= to) throw new Error("The selected audio is too short to silence.");
  const first = Math.max(0, Math.min(to - from, Math.round(start * rate) - from));
  const last = Math.max(first, Math.min(to - from, Math.round(end * rate) - from));
  const fade = smoothEdges ? Math.round(rate * 0.003) : 0;
  const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => {
    const samples = audio.getChannelData(index).slice(from, to);
    samples.fill(0, first, last);
    for (let offset = 0; offset < fade; offset++) {
      if (first - 1 - offset >= 0) samples[first - 1 - offset] *= offset / fade;
      if (last + offset < samples.length) samples[last + offset] *= offset / fade;
    }
    return samples;
  });
  return encodeWave(channels, rate, true);
}

// Alt-drag drawing on a waveform: the stroke replaces the samples between
// its first and last point (linear interpolation, same value every channel);
// audio outside the stroke and outside the clip range is untouched.
export function renderDrawnAudio(audio: AudioBuffer, points: DrawPoint[], clipStart = 0, clipEnd = audio.duration) {
  const rate = audio.sampleRate;
  const from = Math.max(0, Math.round(clipStart * rate));
  const to = Math.min(audio.length, Math.round(clipEnd * rate));
  if (from >= to) throw new Error("The selected audio is too short to draw on.");
  const stroke = points
    .filter((point) => Number.isFinite(point.time) && Number.isFinite(point.value))
    .map((point) => ({ frame: Math.round(point.time * rate), value: Math.max(-1, Math.min(1, point.value)) }))
    .sort((a, b) => a.frame - b.frame);
  if (!stroke.length) throw new Error("Draw across the waveform to edit it.");
  const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index).slice(from, to));
  let segment = 0;
  for (let frame = Math.max(from, stroke[0].frame); frame <= Math.min(to - 1, stroke[stroke.length - 1].frame); frame++) {
    while (segment < stroke.length - 2 && stroke[segment + 1].frame < frame) segment++;
    const a = stroke[segment];
    const b = stroke[Math.min(segment + 1, stroke.length - 1)];
    const value = b.frame > a.frame ? a.value + (b.value - a.value) * (frame - a.frame) / (b.frame - a.frame) : b.value;
    for (const samples of channels) samples[frame - from] = value;
  }
  return encodeWave(channels, rate, true);
}

export function renderAudioRange(audio: AudioBuffer, start: number, end: number, reverse = false) {
  const from = Math.max(0, Math.round(start * audio.sampleRate));
  const to = Math.min(audio.length, Math.round(end * audio.sampleRate));
  if (to <= from) throw new Error("The selected audio is too short to edit.");
  const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => {
    const samples = audio.getChannelData(index).subarray(from, to);
    return reverse ? samples.slice().reverse() : samples;
  });
  return encodeWave(channels, audio.sampleRate, true);
}

// Apply one gain across all channels, while keeping the source frames outside the edit intact.
export function renderNormalizedAudio(audio: AudioBuffer, start: number, end: number, clipStart = 0, clipEnd = audio.duration) {
  const rate = audio.sampleRate;
  const from = Math.max(0, Math.round(clipStart * rate));
  const to = Math.min(audio.length, Math.round(clipEnd * rate));
  const first = Math.max(from, Math.round(start * rate));
  const last = Math.min(to, Math.round(end * rate));
  if (last <= first) throw new Error("The selected audio is too short to normalize.");
  const sources = Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index));
  let peak = 0;
  for (const samples of sources) {
    for (let frame = first; frame < last; frame++) peak = Math.max(peak, Math.abs(samples[frame]));
  }
  if (!Number.isFinite(peak)) throw new Error("The selection contains invalid audio samples.");
  if (peak === 0) return null;

  const gain = 10 ** (-1 / 20) / peak;
  const channels = sources.map((source) => {
    const samples = source.slice(from, to);
    for (let frame = first - from; frame < last - from; frame++) samples[frame] *= gain;
    return samples;
  });
  return encodeWave(channels, rate, true);
}

export function rebaseAudioParts(parts: AudioRegion[], sourceId: string, start: number, duration: number, reverse: boolean, sampleRate = renderRate) {
  let elapsed = 0;
  const rebased: AudioRegion[] = [];
  for (const [index, part] of parts.entries()) {
    const from = Math.max(0, elapsed - start);
    elapsed += Math.max(1, Math.round((part.end - part.start) * sampleRate)) / sampleRate;
    const to = index === parts.length - 1 ? duration : Math.min(duration, elapsed - start);
    if (to <= from) continue;
    rebased.push({ sourceId, name: part.name, start: reverse ? duration - to : from, end: reverse ? duration - from : to });
  }
  return reverse ? rebased.reverse() : rebased;
}

export async function generateWave(shape: WaveShape, drawing: Float32Array, seconds: number, frequency: number) {
  const rate = 48_000;
  const samples = new Float32Array(Math.round(seconds * rate));
  if (shape === "Sine" || shape === "Triangle" || shape === "Square" || shape === "Sawtooth") {
    const context = new OfflineAudioContext(1, samples.length, rate);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = shape.toLowerCase() as OscillatorType;
    oscillator.frequency.value = frequency;
    gain.gain.value = 0.7;
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    samples.set((await context.startRendering()).getChannelData(0));
  } else if (shape === "Draw") {
    for (let i = 0; i < samples.length; i += 1) {
      const x = i * (drawing.length - 1) / (samples.length - 1);
      const left = Math.floor(x);
      samples[i] = drawing[left] + ((drawing[left + 1] ?? drawing[left]) - drawing[left]) * (x - left);
    }
  } else {
    let brown = 0;
    const pink = new Float32Array(7);
    const poles = [0.99886, 0.99332, 0.969, 0.8665, 0.55, -0.7616];
    const weights = [0.0555179, 0.0750759, 0.153852, 0.3104856, 0.5329522, -0.016898];
    for (let i = 0; i < samples.length; i += 1) {
      const white = Math.random() * 2 - 1;
      if (shape === "White noise") samples[i] = white * 0.55;
      else if (shape === "Brown noise") {
        brown = (brown + 0.02 * white) / 1.02;
        samples[i] = brown * 3.5;
      } else {
        for (let band = 0; band < poles.length; band += 1) pink[band] = poles[band] * pink[band] + white * weights[band];
        samples[i] = (pink.reduce((sum, value) => sum + value, 0) + white * 0.5362) * 0.16;
        pink[6] = white * 0.115926;
      }
    }
  }
  const fade = Math.min(96, Math.floor(samples.length / 2));
  for (let i = 0; i < fade; i += 1) {
    samples[i] *= i / fade;
    samples[samples.length - 1 - i] *= i / fade;
  }
  return encodeWave([samples], rate);
}

export async function renderParts(parts: AudioRegion[], lookup: (id: string) => AudioBuffer | undefined, sampleRate?: number) {
  // Match decoded audio to avoid resampling edited silence and shifting region boundaries.
  const rate = sampleRate ?? (parts.length ? lookup(parts[0].sourceId)?.sampleRate : undefined) ?? renderRate;
  const sources = parts.map((part) => {
    const audio = lookup(part.sourceId);
    if (!audio || part.start >= audio.duration) throw new Error("A region's source audio could not be loaded.");
    const frames = Math.max(1, Math.round((Math.min(audio.duration, part.end) - part.start) * rate));
    return { part, audio, frames };
  });
  const frames = sources.reduce((total, entry) => total + entry.frames, 0);
  if (frames > 600 * rate) throw new Error("The edited sample can hold up to ten minutes of audio.");
  const channels = sources.some(({ audio }) => audio.numberOfChannels > 1) ? 2 : 1;
  const context = new OfflineAudioContext(channels, frames, rate);
  let cursor = 0;
  for (const { part, audio, frames } of sources) {
    const source = context.createBufferSource();
    source.buffer = audio;
    const start = cursor / rate;
    const duration = frames / rate;
    const fade = Math.min(0.003, Math.floor(frames / 2) / rate);
    if ((part.fadeIn || part.fadeOut) && fade > 0) {
      const gain = context.createGain();
      gain.gain.setValueAtTime(part.fadeIn ? 0 : 1, start);
      if (part.fadeIn) gain.gain.linearRampToValueAtTime(1, start + fade);
      if (part.fadeOut) {
        gain.gain.setValueAtTime(1, start + duration - fade);
        gain.gain.linearRampToValueAtTime(0, start + duration);
      }
      source.connect(gain).connect(context.destination);
    } else {
      source.connect(context.destination);
    }
    const offset = Math.round(part.start * audio.sampleRate) / audio.sampleRate;
    source.start(start, offset, duration);
    cursor += frames;
  }
  const audio = await context.startRendering();
  return encodeWave(Array.from({ length: channels }, (_, ch) => audio.getChannelData(ch)), rate);
}

export type SequencePart = AudioRegion & {
  gainDb?: number;
  playbackRate?: number;
  fadeInSeconds?: number;
  fadeOutSeconds?: number;
  fadeInCurve?: FadeCurve;
  fadeOutCurve?: FadeCurve;
};

/** Render parts back-to-back into one waveform, honoring per-part gain, pitch rate and fades. */
export async function renderSequence(parts: SequencePart[], lookup: (id: string) => AudioBuffer | undefined) {
  if (!parts.length) throw new Error("There is nothing to render.");
  const rate = lookup(parts[0].sourceId)?.sampleRate ?? renderRate;
  const sources = parts.map((part) => {
    const audio = lookup(part.sourceId);
    if (!audio || part.start >= audio.duration) throw new Error("A pad's source audio could not be loaded.");
    const seconds = (Math.min(audio.duration, part.end) - part.start) / (part.playbackRate ?? 1);
    return { part, audio, frames: Math.max(1, Math.round(seconds * rate)) };
  });
  const frames = sources.reduce((total, entry) => total + entry.frames, 0);
  if (frames > 600 * rate) throw new Error("The edited sample can hold up to ten minutes of audio.");
  const channels = sources.some(({ audio }) => audio.numberOfChannels > 1) ? 2 : 1;
  const context = new OfflineAudioContext(channels, frames, rate);
  let cursor = 0;
  for (const { part, audio, frames: partFrames } of sources) {
    const source = context.createBufferSource();
    source.buffer = audio;
    source.playbackRate.value = part.playbackRate ?? 1;
    const start = cursor / rate;
    const duration = partFrames / rate;
    const gain = context.createGain();
    const level = 10 ** ((part.gainDb ?? 0) / 20);
    const fadeIn = Math.min(part.fadeInSeconds ?? 0, duration / 2);
    const fadeOut = Math.min(part.fadeOutSeconds ?? 0, duration / 2);
    gain.gain.setValueAtTime(fadeIn > 0 ? 0 : level, start);
    if (fadeIn > 0) gain.gain.linearRampToValueAtTime(level, start + fadeIn);
    if (fadeOut > 0) {
      gain.gain.setValueAtTime(level, start + duration - fadeOut);
      gain.gain.linearRampToValueAtTime(0, start + duration);
    }
    source.connect(gain).connect(context.destination);
    source.start(start, Math.round(part.start * audio.sampleRate) / audio.sampleRate, duration * (part.playbackRate ?? 1));
    cursor += partFrames;
  }
  const audio = await context.startRendering();
  return encodeWave(Array.from({ length: channels }, (_, ch) => audio.getChannelData(ch)), rate);
}

/**
 * First/last audible frame inside [start, end] at a -60 dBFS threshold,
 * returned as seconds with a small guard so attacks are not clipped.
 * Null when the range is silent or already tight.
 */
export function trimSilenceRange(channels: readonly Float32Array[], rate: number, start: number, end: number) {
  const threshold = 10 ** (-60 / 20);
  const from = Math.max(0, Math.round(start * rate));
  const to = Math.min(channels[0]?.length ?? 0, Math.round(end * rate));
  let first = -1;
  let last = -1;
  for (let frame = from; frame < to; frame++) {
    if (channels.some((samples) => Math.abs(samples[frame]) >= threshold)) { first = frame; break; }
  }
  if (first < 0) return null;
  for (let frame = to - 1; frame >= first; frame--) {
    if (channels.some((samples) => Math.abs(samples[frame]) >= threshold)) { last = frame; break; }
  }
  const guard = Math.round(rate * 0.002);
  const trimmedStart = Math.max(from, first - guard) / rate;
  const trimmedEnd = Math.min(to, last + 1 + guard) / rate;
  if (trimmedEnd - trimmedStart >= end - start - 1 / rate) return null;
  return { start: trimmedStart, end: trimmedEnd };
}
