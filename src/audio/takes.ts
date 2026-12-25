import { encodeWave } from "./sampleEditing";

// Takes & comp lanes on the blank sound card (Alex: the testing
// ground — sample cards do not get takes): every Live-tool capture
// from that card lands as a new take lane instead of replacing it. The comp is a
// list of spans (fractions of the comp length) saying which take
// plays where; the card's own sample is the rendered comp, so
// playback, keys, Sequence, wires and export hear the comp with no
// special cases. Dragging across a lane promotes that span of that
// take into the comp (DAW-style comping), with short crossfades at
// the joins so splices do not click.
export type TakeLane = {
  id: string;
  name: string;
  sourceId: string;
  duration: number;
  waveform: number[];
};
/** One comp span: `takeId` plays from `start` to `end` (0..1). */
export type CompSegment = { takeId: string; start: number; end: number };
export type TakesState = { lanes: TakeLane[]; comp: CompSegment[] };

export const maxTakes = 16;
const minSpan = 0.005;

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function normalizeTakes(value: unknown): TakesState | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { lanes, comp } = value as Partial<TakesState>;
  if (!Array.isArray(lanes) || !lanes.length || lanes.length > maxTakes) return undefined;
  const cleanLanes: TakeLane[] = [];
  for (const lane of lanes) {
    if (!lane || typeof lane !== "object") return undefined;
    const { id, name, sourceId, duration, waveform } = lane as Partial<TakeLane>;
    if (typeof id !== "string" || !id || typeof name !== "string" || !name
      || typeof sourceId !== "string" || !sourceId
      || !finite(duration) || duration <= 0 || duration > 3600
      || !Array.isArray(waveform) || waveform.length > 512
      || !waveform.every((peak) => finite(peak) && peak >= 0 && peak <= 4)) return undefined;
    if (cleanLanes.some((entry) => entry.id === id)) return undefined;
    cleanLanes.push({ id, name, sourceId, duration, waveform });
  }
  if (!Array.isArray(comp) || !comp.length || comp.length > 128) return undefined;
  const cleanComp: CompSegment[] = [];
  let cursor = 0;
  for (const segment of comp) {
    if (!segment || typeof segment !== "object") return undefined;
    const { takeId, start, end } = segment as Partial<CompSegment>;
    if (typeof takeId !== "string" || !cleanLanes.some((lane) => lane.id === takeId)
      || !finite(start) || !finite(end)
      || Math.abs(start - cursor) > 0.001 || end <= start || end > 1.001) return undefined;
    cleanComp.push({ takeId, start: cursor, end: Math.min(1, end) });
    cursor = Math.min(1, end);
  }
  if (Math.abs(cursor - 1) > 0.001) return undefined;
  cleanComp[cleanComp.length - 1].end = 1;
  return { lanes: cleanLanes, comp: mergeComp(cleanComp) };
}

/** Join neighbouring spans from the same take. */
export function mergeComp(comp: CompSegment[]): CompSegment[] {
  const merged: CompSegment[] = [];
  for (const segment of comp) {
    const last = merged[merged.length - 1];
    if (last && last.takeId === segment.takeId && Math.abs(last.end - segment.start) < 0.001) {
      last.end = segment.end;
    } else merged.push({ ...segment });
  }
  return merged;
}

/** Comp length: the longest take; shorter takes pad with silence. */
export function compDuration(state: TakesState): number {
  return Math.max(...state.lanes.map((lane) => lane.duration));
}

/** Promote `start..end` (fractions) of one take into the comp. */
export function compPromote(state: TakesState, takeId: string, start: number, end: number): TakesState {
  const from = Math.max(0, Math.min(1, Math.min(start, end)));
  const to = Math.max(0, Math.min(1, Math.max(start, end)));
  if (to - from < minSpan || !state.lanes.some((lane) => lane.id === takeId)) return state;
  const comp: CompSegment[] = [];
  for (const segment of state.comp) {
    if (segment.end <= from || segment.start >= to) { comp.push(segment); continue; }
    if (segment.start < from) comp.push({ ...segment, end: from });
    if (segment.end > to) comp.push({ ...segment, start: to });
  }
  comp.push({ takeId, start: from, end: to });
  comp.sort((a, b) => a.start - b.start);
  return { ...state, comp: mergeComp(comp) };
}

/** Whole comp from one take (the lane's Use button). */
export function compUseWhole(state: TakesState, takeId: string): TakesState {
  if (!state.lanes.some((lane) => lane.id === takeId)) return state;
  return { ...state, comp: [{ takeId, start: 0, end: 1 }] };
}

/** Next free "Take N" name (never repeats, even at the lane cap). */
export function nextTakeName(state: TakesState | undefined): string {
  const used = new Set((state?.lanes ?? []).map((lane) => lane.name));
  let n = (state?.lanes ?? []).reduce((max, lane) => {
    const match = /^Take (\d+)$/.exec(lane.name);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0) + 1;
  while (used.has(`Take ${n}`)) n += 1;
  return `Take ${n}`;
}

/** Append a captured take; the newest take becomes the comp. At the
 * 16-lane cap the oldest lane drops (callers warn the user). */
export function appendTake(state: TakesState | undefined, lane: TakeLane): TakesState {
  const lanes = [...(state?.lanes ?? []), lane].slice(-maxTakes);
  return { lanes, comp: [{ takeId: lane.id, start: 0, end: 1 }] };
}

/** Remove a lane; its comp spans fall to the first remaining take. */
export function removeTake(state: TakesState, takeId: string): TakesState | undefined {
  const lanes = state.lanes.filter((lane) => lane.id !== takeId);
  if (!lanes.length) return undefined;
  const fallback = lanes[0].id;
  const comp = mergeComp(state.comp.map((segment) =>
    segment.takeId === takeId ? { ...segment, takeId: fallback } : segment));
  return { lanes, comp };
}

/** The single take the comp is entirely made of, if any. */
export function compWholeTake(state: TakesState): TakeLane | undefined {
  if (state.comp.length !== 1) return undefined;
  return state.lanes.find((lane) => lane.id === state.comp[0].takeId);
}

/**
 * Render the comp to a WAV blob from decoded take buffers, with a
 * 5 ms crossfade at every join. Takes shorter than the comp length
 * contribute silence past their end.
 */
export function renderComp(state: TakesState, buffers: ReadonlyMap<string, AudioBuffer>): Blob | null {
  const duration = compDuration(state);
  const first = buffers.get(state.comp[0].takeId);
  if (!first) return null;
  const rate = first.sampleRate;
  const frames = Math.max(1, Math.round(duration * rate));
  const channels = Math.max(...state.lanes.map((lane) =>
    buffers.get(lane.id)?.numberOfChannels ?? 1));
  const fade = Math.min(Math.round(rate * 0.005), Math.floor(frames / 4));
  const out: Float32Array[] = Array.from({ length: channels }, () => new Float32Array(frames));
  const sampleAt = (buffer: AudioBuffer, channel: number, frame: number) => {
    const source = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1));
    // Absolute time, like DAW lanes: a 1-bar take comped into a
    // 4-bar comp plays at its own speed and pads with silence past
    // its end (never time-stretched to the comp length). Mapping
    // through seconds also handles takes at other sample rates.
    const position = (frame / rate) * buffer.sampleRate;
    if (position >= source.length) return 0;
    const left = Math.min(source.length - 1, Math.floor(position));
    const right = Math.min(source.length - 1, left + 1);
    const blend = position - Math.floor(position);
    return source[left] * (1 - blend) + source[right] * blend;
  };
  state.comp.forEach((segment, index) => {
    const buffer = buffers.get(segment.takeId);
    if (!buffer) return;
    const previous = index > 0 ? buffers.get(state.comp[index - 1].takeId) : undefined;
    const from = Math.round(segment.start * frames);
    const to = Math.min(frames, Math.round(segment.end * frames));
    for (let channel = 0; channel < channels; channel += 1) {
      for (let frame = from; frame < to; frame += 1) {
        let value = sampleAt(buffer, channel, frame);
        // Crossfade from the previous take at joins (not comp edges).
        if (previous && fade > 0 && frame - from < fade) {
          const mix = (frame - from) / fade;
          value = sampleAt(previous, channel, frame) * (1 - mix) + value * mix;
        }
        out[channel][frame] = value;
      }
    }
  });
  if (state.comp.some((segment) => !buffers.get(segment.takeId))) return null;
  return encodeWave(out, rate, true);
}
