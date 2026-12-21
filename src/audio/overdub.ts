import { historyLimit } from "../editHistory";
import { encodeWave, isAudioRegion, maxParts, type AudioRegion } from "./sampleEditing";

/**
 * One recorded layer pass. `sourceId`/`parts` are the card state before
 * the pass (undo restores them); `layerSourceId` is the raw layer audio
 * alone, kept so the layer can be extracted as its own card exactly.
 * Older projects have no layerSourceId — extraction falls back to
 * current-minus-previous.
 */
export type OverdubVersion = { sourceId: string; parts?: AudioRegion[]; layerSourceId?: string; layerMode?: OverdubMode; regionStart?: number; regionEnd?: number; loopEnd?: number };
export type OverdubSource = "otherCards" | "mic" | `card:${string}`;
/**
 * How the next pass combines with the loop:
 * - add: layer stacks on top (classic overdub)
 * - multiply: loop doubles — first copy as-is, second copy with the layer
 * - replace: the pass replaces the loop audio in the region
 * - punch: the pass replaces only where the input is present (envelope gate)
 * - feedback: old loop decays to 70% each pass under the new layer
 */
export const overdubModes = ["add", "multiply", "replace", "punch", "feedback"] as const;
export type OverdubMode = typeof overdubModes[number];
export const overdubModeLabels: Record<OverdubMode, string> = {
  add: "Add", multiply: "Multiply ×2", replace: "Replace", punch: "Punch", feedback: "Feedback decay",
};
export const feedbackDecay = 0.7;
export const maxOverdubs = historyLimit;

export function isOverdubSource(value: unknown): value is OverdubSource {
  return value === "otherCards" || value === "mic"
    || (typeof value === "string" && value.startsWith("card:") && value.length > 5);
}

export function isOverdubMode(value: unknown): value is OverdubMode {
  return typeof value === "string" && (overdubModes as readonly string[]).includes(value);
}

export function isOverdubVersion(value: unknown): value is OverdubVersion {
  if (!value || typeof value !== "object") return false;
  const { sourceId, parts, layerSourceId, layerMode, regionStart, regionEnd, loopEnd } = value as Partial<OverdubVersion>;
  return typeof sourceId === "string" && sourceId.length > 0
    && (layerSourceId === undefined || (typeof layerSourceId === "string" && layerSourceId.length > 0))
    && (layerMode === undefined || isOverdubMode(layerMode))
    && [regionStart, regionEnd, loopEnd].every((n) => n === undefined || (typeof n === "number" && Number.isFinite(n) && n >= 0))
    && (parts === undefined || (Array.isArray(parts) && parts.length <= maxParts && parts.every(isAudioRegion)));
}

export type OverdubRender = {
  /** New card audio. */
  mix: Blob;
  /** The recorded layer alone, region length. */
  layer: Blob;
  /** Multiply only: seconds the region end (and duration) grows by. */
  grownSeconds: number;
};

export function renderOverdub(base: AudioBuffer, take: Float32Array[], start: number, end: number,
  mode: OverdubMode = "add"): OverdubRender | null {
  const first = Math.round(start * base.sampleRate);
  const last = Math.min(base.length, Math.round(end * base.sampleRate));
  const frames = last - first;
  if (frames <= 0 || !take.length || !take[0].length) return null;
  const fade = Math.min(Math.round(base.sampleRate * 0.003), (frames - 1) / 2);
  const stride = take[0].length / frames;
  const channelCount = Math.max(base.numberOfChannels, take.length);
  const baseChannel = (channel: number) =>
    base.getChannelData(Math.min(channel, base.numberOfChannels - 1));

  // Resample the captured cycle onto the region, edge-faded.
  const layer: Float32Array[] = [];
  let layerPeak = 0;
  for (let channel = 0; channel < channelCount; channel += 1) {
    const recorded = take[Math.min(channel, take.length - 1)];
    const out = new Float32Array(frames);
    for (let frame = 0; frame < frames; frame += 1) {
      const position = frame * stride;
      const left = Math.floor(position);
      const right = Math.min(left + 1, recorded.length - 1);
      const blend = position - left;
      const edge = fade > 0 ? Math.min(1, frame / fade, (frames - frame - 1) / fade) : 1;
      out[frame] = (recorded[left] * (1 - blend) + recorded[right] * blend) * edge;
      layerPeak = Math.max(layerPeak, Math.abs(out[frame]));
    }
    layer.push(out);
  }
  if (layerPeak < 1e-6) return null;

  // Punch gate: smoothed input envelope, 0 where the take is quiet.
  let gate: Float32Array | undefined;
  if (mode === "punch") {
    gate = new Float32Array(frames);
    const window = Math.max(1, Math.round(base.sampleRate * 0.005));
    let sum = 0;
    for (let frame = 0; frame < frames; frame += 1) {
      let peak = 0;
      for (const channel of layer) peak = Math.max(peak, Math.abs(channel[frame]));
      sum += (peak - sum) / window;
      gate[frame] = Math.max(0, Math.min(1, (sum - 0.02) / 0.05));
    }
    // Smooth the release so punches don't click shut.
    for (let frame = frames - 2; frame >= 0; frame -= 1) {
      gate[frame] = Math.max(gate[frame], gate[frame + 1] - 1 / window);
    }
  }

  // Read each channel once. Repeated getChannelData calls inside the frame
  // loop are costly and can progressively alter sample values in Brave.
  const sources = Array.from({ length: base.numberOfChannels }, (_, i) => baseChannel(i));
  const combine = (channel: number, frame: number, old: number) => {
    const fresh = layer[channel][frame];
    switch (mode) {
      case "replace": return fresh;
      case "feedback": return old * feedbackDecay + fresh;
      case "punch": return old * (1 - gate![frame]) + fresh * gate![frame];
      default: return old + fresh; // add, multiply second copy
    }
  };

  const grown = mode === "multiply" ? frames : 0;
  const mix: Float32Array[] = [];
  let mixPeak = 1;
  for (let channel = 0; channel < channelCount; channel += 1) {
    const source = sources[Math.min(channel, sources.length - 1)];
    const out = new Float32Array(base.length + grown);
    out.set(source.subarray(0, last), 0);
    for (let frame = 0; frame < frames; frame += 1) {
      out[first + frame] = mode === "multiply" ? source[first + frame] : combine(channel, frame, source[first + frame]);
      if (mode === "multiply") out[last + frame] = combine(channel, frame, source[first + frame]);
    }
    out.set(source.subarray(last), last + grown);
    for (let index = first; index < last + grown; index += 1) {
      mixPeak = Math.max(mixPeak, Math.abs(out[index]));
    }
    mix.push(out);
  }
  if (mixPeak > 1) {
    for (const channel of mix) {
      for (let index = first; index < last + grown; index += 1) channel[index] /= mixPeak;
    }
  }
  return {
    mix: encodeWave(mix, base.sampleRate, true),
    layer: encodeWave(layer, base.sampleRate, true),
    grownSeconds: grown / base.sampleRate,
  };
}

/** Layer audio for old projects: current region minus previous region. */
export function extractLayerDifference(current: AudioBuffer, previous: AudioBuffer, start: number, end: number) {
  const first = Math.round(start * current.sampleRate);
  const frames = Math.max(0, Math.min(current.length, Math.round(end * current.sampleRate)) - first);
  if (!frames) return null;
  const channels = Array.from({ length: current.numberOfChannels }, (_, channel) => {
    const now = current.getChannelData(channel);
    const before = previous.getChannelData(Math.min(channel, previous.numberOfChannels - 1));
    const out = new Float32Array(frames);
    for (let frame = 0; frame < frames; frame += 1) {
      out[frame] = now[first + frame] - (before[first + frame] ?? 0);
    }
    return out;
  });
  return encodeWave(channels, current.sampleRate, true);
}
