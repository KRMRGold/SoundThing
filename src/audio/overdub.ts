import { historyLimit } from "../editHistory";
import { encodeWave, isAudioRegion, maxParts, type AudioRegion } from "./sampleEditing";

export type OverdubVersion = { sourceId: string; parts?: AudioRegion[] };
export type OverdubSource = "otherCards" | "mic" | `card:${string}`;
export const maxOverdubs = historyLimit;

export function isOverdubSource(value: unknown): value is OverdubSource {
  return value === "otherCards" || value === "mic"
    || (typeof value === "string" && value.startsWith("card:") && value.length > 5);
}

export function isOverdubVersion(value: unknown): value is OverdubVersion {
  if (!value || typeof value !== "object") return false;
  const { sourceId, parts } = value as Partial<OverdubVersion>;
  return typeof sourceId === "string" && sourceId.length > 0
    && (parts === undefined || (Array.isArray(parts) && parts.length <= maxParts && parts.every(isAudioRegion)));
}

export function renderOverdub(base: AudioBuffer, take: Float32Array[], start: number, end: number) {
  const first = Math.round(start * base.sampleRate);
  const last = Math.min(base.length, Math.round(end * base.sampleRate));
  const frames = last - first;
  const fade = Math.min(Math.round(base.sampleRate * 0.003), (frames - 1) / 2);
  const stride = take[0].length / frames;
  const mix = Array.from({ length: Math.max(base.numberOfChannels, take.length) }, (_, channel) =>
    base.getChannelData(Math.min(channel, base.numberOfChannels - 1)).slice());
  let layerPeak = 0;
  let mixPeak = 1;

  // Map one captured cycle onto the original source region, even when it plays repitched.
  for (const [channel, recorded] of take.entries()) {
    for (let frame = 0; frame < frames; frame += 1) {
      const position = frame * stride;
      const left = Math.floor(position);
      const right = Math.min(left + 1, recorded.length - 1);
      const blend = position - left;
      const edge = fade > 0 ? Math.min(1, frame / fade, (frames - frame - 1) / fade) : 1;
      const sample = (recorded[left] * (1 - blend) + recorded[right] * blend) * edge;
      layerPeak = Math.max(layerPeak, Math.abs(sample));
      const index = first + frame;
      mix[channel][index] += sample;
      mixPeak = Math.max(mixPeak, Math.abs(mix[channel][index]));
    }
  }
  if (layerPeak < 1e-6) return null;
  if (mixPeak > 1) {
    for (const channel of mix) {
      for (let index = first; index < last; index += 1) channel[index] /= mixPeak;
    }
  }
  return encodeWave(mix, base.sampleRate, true);
}
