import { isBpm } from "./tempo";
import { isAmpEnvelope, maxTransposeSemitones, normalizeGateLength, normalizeTuning, validGateLength, type AmpEnvelope } from "./instrumentSettings";
import { maxPlaybackRate, minPlaybackRate, normalizeSampleFades, validSampleFades, type SampleFades } from "./playback";
import { validBookmarks } from "./cardPresentation";
import { normalizeRackSequence, shiftRackSequencePads, swapRackSequencePads, type RackSequence } from "./sequencer";

export const firstPadNote = 36;
// Index = pad within its 16-pad bank. W/A/S/D are reserved for canvas
// panning, so pads 5/6/7/10 have no computer key; other pads keep theirs.
export const padKeys: readonly (string | undefined)[] =
  ["Z", "X", "C", "V", undefined, undefined, undefined, "F", "Q", undefined, "E", "R", "1", "2", "3", "4"];
export const padsPerPage = padKeys.length;
/** Pads shown at once in the rack grid: two 16-pad banks stacked (4×8). */
export const visibleDrumPads = padsPerPage * 2;
export const legacyMaxDrumPads = 128 - firstPadNote;
export const maxDrumBanks = Math.ceil(legacyMaxDrumPads / padsPerPage);
export const maxDrumPads = maxDrumBanks * padsPerPage;
const extraPadNote = 128 - maxDrumPads;
export const minimumSlice = 0.008;

export type SliceMode = "transient" | "beat" | "region" | "manual";
export type PadTriggerMode = "trigger" | "gate" | "loop";
// Existing archives use true for Gate, false for Trigger and omission for the rack default.
const padBookmarkKeys = ["level", "pitch", "fadeIn", "fadeOut", "gate", "start", "end"] as const;
export type PadBookmarks = Partial<Record<typeof padBookmarkKeys[number], number[]>>;
export type PadVoiceSettings = SampleFades & { envelope?: AmpEnvelope; gate?: boolean | "loop"; gateLength?: number; tune?: number; bookmarks?: PadBookmarks; muted?: boolean; solo?: boolean };
export type DrumPad = PadVoiceSettings & { start: number; volumeDb: number; choke: number };
export type DrumSlice = DrumPad & { end: number };
export type PadSample = DrumSlice & { sourceId: string; name: string };
export type DrumRackSettings = {
  mode: SliceMode;
  sensitivity: number;
  bpm: number;
  beatDivision: number;
  regions: number;
  pads: DrumPad[];
  slices?: Record<number, DrumSlice>;
  padCount?: number;
  triggerMode?: PadTriggerMode;
  /** Overall rack playback BPM: every pad plays at playbackBpm / bpm
   * (bpm is the source loop's actual BPM). Omitted = plays at bpm. */
  playbackBpm?: number;
  /** Keep pad pitch while the overall BPM changes (Stretch). */
  stretch?: boolean;
  samples?: Record<number, PadSample>;
  /** Rack-owned step groove (format 51): steps trigger pads, pads stay live. */
  sequence?: RackSequence;
};

/** Overall pad tempo: one BPM for the whole rack. */
export function rackPlaybackBpm(rack: DrumRackSettings) {
  return isBpm(rack.playbackBpm) ? rack.playbackBpm : rack.bpm;
}
export function rackTempoRate(rack: DrumRackSettings) {
  return Math.max(minPlaybackRate, Math.min(maxPlaybackRate, rackPlaybackBpm(rack) / rack.bpm));
}

export function rackPadCount(rack: DrumRackSettings) {
  return fullBankCount(rack.padCount ?? padsPerPage);
}

function fullBankCount(padCount: number) {
  // Racks always show at least 32 pads; larger racks grow a full visible
  // page (32) at a time so the grid never shows a partial page.
  return Math.min(maxDrumPads, Math.max(visibleDrumPads, Math.ceil(padCount / visibleDrumPads) * visibleDrumPads));
}

export function midiNoteForPad(index: number) {
  return index < legacyMaxDrumPads ? firstPadNote + index : extraPadNote + index - legacyMaxDrumPads;
}

export function padForMidiNote(note: number) {
  if (note >= firstPadNote) return note - firstPadNote;
  return note >= extraPadNote ? legacyMaxDrumPads + note - extraPadNote : -1;
}

export function padTriggerMode(rack: DrumRackSettings, pad: PadVoiceSettings | undefined): PadTriggerMode {
  if (pad?.gate === undefined) return rack.triggerMode ?? "trigger";
  if (pad.gate === "loop") return "loop";
  return pad.gate ? "gate" : "trigger";
}

export function padUsesGate(rack: DrumRackSettings, pad: PadVoiceSettings | undefined) {
  return padTriggerMode(rack, pad) !== "trigger";
}

/** How a sequencer step treats a pad, following its trigger mode:
 * Trigger fires on every on-step and rings through; Gate / Loop fire
 * on the first of a run of on-steps, hold across the rest (the slice
 * sustains / keeps looping), and release on the first off-step. */
export function padStepAction(mode: PadTriggerMode, held: boolean, on: boolean):
  "fire" | "hold" | "release" | "none" {
  if (mode === "trigger") return on ? "fire" : "none";
  if (on) return held ? "hold" : "fire";
  return held ? "release" : "none";
}

export function makePad(start: number): DrumPad {
  return { start, volumeDb: 0, choke: 0 };
}

export function rackSlice(rack: DrumRackSettings, index: number, end: number): DrumSlice | undefined {
  if (rack.slices) return rack.slices[index];
  const pad = rack.pads[index];
  return pad && { ...pad, end: rack.pads[index + 1]?.start ?? end };
}

export function rackSlices(rack: DrumRackSettings, end: number): Record<number, DrumSlice> {
  return rack.slices ?? Object.fromEntries(rack.pads.map((pad, index) => [index, { ...pad, end: rack.pads[index + 1]?.start ?? end }]));
}

// Samples override their underlying slices. Solo is scoped to the entire rack.
export function padAudible(rack: DrumRackSettings, index: number, end: number) {
  const pad = rack.samples?.[index] ?? rackSlice(rack, index, end);
  if (!pad || pad.muted) return false;
  if (pad.solo) return true;
  for (let slot = 0; slot < rackPadCount(rack); slot++) {
    if ((rack.samples?.[slot] ?? rackSlice(rack, slot, end))?.solo) return false;
  }
  return true;
}

// Mix-only edits should not destroy a held or playing pad voice.
export function sameRackVoiceSettings(a: DrumRackSettings, b: DrumRackSettings) {
  // Sequence edits are performance edits: they must not choke voices.
  const omitMix = (key: string, value: unknown) => key === "muted" || key === "solo" || key === "sequence"
    || key === "playbackBpm" || key === "stretch" ? undefined : value;
  return a === b || JSON.stringify(a, omitMix) === JSON.stringify(b, omitMix);
}

export function withRackSlices(rack: DrumRackSettings, slices: Record<number, DrumSlice>): DrumRackSettings {
  return { ...rack, pads: [], slices };
}

export function moveRackPad(rack: DrumRackSettings, from: number, to: number, end: number): DrumRackSettings {
  if (from === to || from < 0 || to < 0 || from >= rackPadCount(rack) || to >= rackPadCount(rack)
    || (!rack.samples?.[from] && !rackSlice(rack, from, end))) return rack;
  function swapSlots<T>(current: Record<number, T> | undefined) {
    const slots = { ...current };
    const source = slots[from];
    const destination = slots[to];
    delete slots[from];
    delete slots[to];
    if (destination) slots[from] = destination;
    if (source) slots[to] = source;
    return slots;
  }
  const slices = swapSlots(rackSlices(rack, end));
  const samples = swapSlots(rack.samples);
  return { ...withRackSlices(rack, slices), samples: Object.keys(samples).length ? samples : undefined,
    sequence: swapRackSequencePads(rack.sequence, from, to) };
}

/**
 * Insert a slice at a pad slot, moving every pad at/after it one slot up
 * (loaded samples, underlying slices, groove steps and Euclidean settings
 * all follow their sounds). Returns the rack unchanged if the shift would
 * run past the last pad slot.
 */
export function insertRackSlice(rack: DrumRackSettings, at: number, slice: DrumSlice, end: number): DrumRackSettings {
  if (!Number.isInteger(at) || at < 0 || at >= maxDrumPads) return rack;
  const occupied = [...Object.keys(rackSlices(rack, end)), ...Object.keys(rack.samples ?? {})].map(Number);
  if (occupied.some((slot) => slot >= at && slot >= maxDrumPads - 1)) return rack;
  if (rack.sequence?.steps.some((pads) => pads.some((pad) => pad >= at && pad >= maxDrumPads - 1))) return rack;
  function shiftSlots<T>(current: Record<number, T> | undefined) {
    return Object.fromEntries(Object.entries(current ?? {}).map(([slot, value]) =>
      [Number(slot) >= at ? Number(slot) + 1 : Number(slot), value]));
  }
  const slices = { ...shiftSlots(rackSlices(rack, end)), [at]: slice };
  const samples = shiftSlots(rack.samples);
  const highest = Math.max(at, ...occupied.map((slot) => slot >= at ? slot + 1 : slot));
  const padCount = fullBankCount(Math.max(rackPadCount(rack), highest + 1));
  const { padCount: _oldPadCount, ...rest } = withRackSlices(rack, slices);
  return { ...rest,
    samples: Object.keys(samples).length ? samples : undefined,
    sequence: shiftRackSequencePads(rack.sequence, at),
    ...(padCount !== visibleDrumPads && { padCount }) };
}

export function padVoiceSettings(pad: PadVoiceSettings | undefined): PadVoiceSettings {
  return {
    ...normalizeSampleFades(pad ?? {}),
    ...(isAmpEnvelope(pad?.envelope) && { envelope: pad.envelope }),
    ...((typeof pad?.gate === "boolean" || pad?.gate === "loop") && { gate: pad.gate }),
    ...normalizeTuning(pad?.tune),
    ...normalizeGateLength(pad?.gateLength),
    ...(pad?.muted === true && { muted: true }),
    ...(pad?.solo === true && { solo: true }),
    ...(validPadBookmarks(pad?.bookmarks) && Object.keys(pad.bookmarks).length > 0 && { bookmarks: pad.bookmarks }),
  };
}

function validPadBookmarks(value: unknown): value is PadBookmarks {
  return validBookmarks(value) && Object.keys(value).every(key => padBookmarkKeys.some(allowed => key === allowed));
}

export function validPadVoiceSettings(pad: Record<string, unknown>) {
  const { fadeIn, fadeOut, fadeInCurve, fadeOutCurve, envelope, gate, gateLength, tune, bookmarks, muted, solo } = pad;
  if (gateLength !== undefined && !validGateLength(gateLength)) return false;
  if ([muted, solo].some(value => value !== undefined && typeof value !== "boolean")) return false;
  if (bookmarks !== undefined && !validPadBookmarks(bookmarks)) return false;
  return validSampleFades({ fadeIn, fadeOut, fadeInCurve, fadeOutCurve }) && (envelope === undefined || isAmpEnvelope(envelope))
    && (gate === undefined || typeof gate === "boolean" || gate === "loop")
    && (tune === undefined || (typeof tune === "number" && Number.isFinite(tune) && Math.abs(tune) <= maxTransposeSemitones));
}

export function normalizeDrumRack(value: DrumRackSettings | undefined, start: number, end: number, duration = end): DrumRackSettings {
  const pads: DrumPad[] = [];
  for (const pad of Array.isArray(value?.pads) ? value.pads : []) {
    if (!pad || !Number.isFinite(pad.start) || pad.start < 0 || pad.start >= end) continue;
    const normalized = {
      start: pad.start,
      volumeDb: Number.isFinite(pad.volumeDb) ? Math.max(-60, Math.min(6, pad.volumeDb)) : 0,
      choke: Number.isInteger(pad.choke) && pad.choke >= 1 && pad.choke <= 4 ? pad.choke : 0,
      ...padVoiceSettings(pad),
    };
    pads.push(normalized);
  }
  const sorted = pads.sort((a, b) => a.start - b.start);
  const sliced = [sorted[0] ?? makePad(start)];
  for (const pad of sorted.slice(1)) {
    if (sliced.length === maxDrumPads || pad.start > end - minimumSlice) break;
    if (pad.start >= sliced[sliced.length - 1].start + minimumSlice) sliced.push(pad);
  }
  const samples: Record<number, PadSample> = {};
  for (const [key, sample] of Object.entries(value?.samples ?? {})) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= maxDrumPads || !isPadSample(sample)) continue;
    const { sourceId, name, start, end, volumeDb, choke } = sample;
    samples[index] = { sourceId, name, start, end, volumeDb, choke, ...padVoiceSettings(sample) };
  }
  const slices: Record<number, DrumSlice> | undefined = value?.slices ? {} : undefined;
  if (slices) {
    for (const [slot, slice] of Object.entries(value?.slices ?? {})) {
      const index = Number(slot);
      if (!Number.isInteger(index) || index < 0 || index >= maxDrumPads || !isDrumSlice(slice, duration)) continue;
      slices[index] = { start: slice.start, end: slice.end, volumeDb: slice.volumeDb, choke: slice.choke, ...padVoiceSettings(slice) };
    }
  }
  const occupied = Math.max(slices ? 0 : sliced.length, ...[...Object.keys(samples), ...Object.keys(slices ?? {})].map((key) => Number(key) + 1));
  const requested = Number.isInteger(value?.padCount) ? Math.min(maxDrumPads, value!.padCount!) : visibleDrumPads;
  const padCount = fullBankCount(Math.max(occupied, requested));
  return {
    mode: value?.mode === "beat" || value?.mode === "region" || value?.mode === "manual" ? value.mode : "transient",
    sensitivity: typeof value?.sensitivity === "number" && Number.isFinite(value.sensitivity) ? Math.max(0, Math.min(100, value.sensitivity)) : 60,
    bpm: isBpm(value?.bpm) ? value.bpm : 120,
    ...(isBpm(value?.playbackBpm) && value.playbackBpm !== value.bpm && { playbackBpm: value.playbackBpm }),
    ...(value?.stretch === true && { stretch: true }),
    beatDivision: [0.25, 0.5, 1, 2, 4].includes(value?.beatDivision ?? 0) ? value!.beatDivision : 1,
    regions: Number.isInteger(value?.regions) ? Math.max(1, Math.min(maxDrumPads, value!.regions)) : 4,
    pads: slices ? [] : sliced,
    ...(slices && { slices }),
    ...(padCount !== visibleDrumPads && { padCount }),
    ...((value?.triggerMode === "gate" || value?.triggerMode === "loop") && { triggerMode: value.triggerMode }),
    ...(Object.keys(samples).length > 0 && { samples }),
    ...(normalizeRackSequence(value?.sequence) && { sequence: normalizeRackSequence(value?.sequence) }),
  };
}

export function isDrumSlice(value: unknown, duration = Infinity): value is DrumSlice {
  if (!value || typeof value !== "object") return false;
  const sample = value as Partial<DrumSlice>;
  return typeof sample.start === "number" && Number.isFinite(sample.start) && sample.start >= 0
    && typeof sample.end === "number" && Number.isFinite(sample.end) && sample.end > sample.start && sample.end <= duration
    && typeof sample.volumeDb === "number" && Number.isFinite(sample.volumeDb) && sample.volumeDb >= -60 && sample.volumeDb <= 6
    && typeof sample.choke === "number" && Number.isInteger(sample.choke) && sample.choke >= 0 && sample.choke <= 4;
}

export function isPadSample(value: unknown): value is PadSample {
  if (!isDrumSlice(value)) return false;
  const { sourceId, name } = value as Partial<PadSample>;
  return typeof sourceId === "string" && sourceId.length > 0 && typeof name === "string";
}

export function detectOnsets(channels: Float32Array[], rate: number, start: number, end: number, sensitivity: number, limit = padsPerPage - 1) {
  const first = Math.round(start * rate);
  const last = Math.min(channels[0]?.length ?? 0, Math.round(end * rate));
  const hop = Math.max(1, Math.round(rate * 0.002));
  const candidates: { frame: number; strength: number }[] = [];
  let floor = 0;
  let previous = 0;
  let attack: { frame: number; strength: number } | undefined;
  for (let frame = first; frame < last; frame += hop) {
    let peak = 0;
    const next = Math.min(last, frame + hop);
    for (const channel of channels) {
      for (let i = frame; i < next; i += 1) peak = Math.max(peak, Math.abs(channel[i]));
    }
    const strength = peak - Math.max(previous, floor * 1.5);
    if (strength >= 0.003) {
      if (!attack || frame - attack.frame >= rate * 0.035) {
        attack = { frame, strength };
        candidates.push(attack);
      } else if (frame - attack.frame < rate * 0.012) {
        // Keep the earliest rise as the marker but score the whole leading edge.
        attack.strength = Math.max(attack.strength, strength);
      }
    }
    floor += (peak - floor) * (peak > floor ? 0.13 : 0.055);
    previous = peak;
  }
  const strongest = candidates.reduce((peak, attack) => Math.max(peak, attack.strength), 0);
  const threshold = Math.max(0.003, strongest * (0.65 - 0.60 * sensitivity / 100));
  return candidates.filter(({ frame, strength }) => strength >= threshold && frame >= (start + minimumSlice) * rate && frame <= (end - minimumSlice) * rate)
    .sort((a, b) => b.strength - a.strength).slice(0, limit)
    .map(({ frame }) => frame / rate).sort((a, b) => a - b);
}

export function sliceRack(rack: DrumRackSettings, start: number, end: number, audio?: AudioBuffer) {
  if (rack.mode === "manual") return rack;
  let markers: number[];
  if (rack.mode === "transient") {
    if (!audio) return rack;
    const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index));
    markers = detectOnsets(channels, audio.sampleRate, start, end, rack.sensitivity, maxDrumPads - 1);
  } else {
    const step = rack.mode === "beat" ? 60 / rack.bpm * rack.beatDivision : (end - start) / rack.regions;
    const count = rack.mode === "region" ? rack.regions : maxDrumPads;
    markers = Array.from({ length: count - 1 }, (_, index) => start + step * (index + 1)).filter((time) => time < end);
  }
  const current = Object.values(rackSlices(rack, end));
  const pads = [start, ...markers].map((time) => {
    const pad = current.find((entry) => entry.start === time);
    if (!pad) return makePad(time);
    const { end: _end, ...settings } = pad;
    return settings;
  });
  return normalizeDrumRack({ ...rack, slices: undefined, pads }, start, end);
}

export type RackPadSequenceEntry = {
  index: number;
  sourceId: string;
  name: string;
  start: number;
  end: number;
  volumeDb: number;
  tune: number;
  fadeIn?: number;
  fadeOut?: number;
  fadeInCurve?: DrumSlice["fadeInCurve"];
  fadeOutCurve?: DrumSlice["fadeOutCurve"];
  /** Audible length in seconds after the pad pitch offset. */
  seconds: number;
};

/**
 * Populated, audible pads in slot order — the "one line" a rack plays or
 * renders as a single waveform. Muted pads and pads silenced by another
 * pad's solo are skipped; empty slots are skipped, not padded with silence,
 * so slices cut from a loop play back-to-back and reconstruct the loop.
 */
export function rackPadSequence(rack: DrumRackSettings, sampleEnd: number, sourceId: string): RackPadSequenceEntry[] {
  const entries: RackPadSequenceEntry[] = [];
  for (let index = 0; index < rackPadCount(rack); index++) {
    const sample = rack.samples?.[index];
    const pad = sample ?? rackSlice(rack, index, sampleEnd);
    if (!pad || pad.end <= pad.start || !padAudible(rack, index, sampleEnd)) continue;
    const tune = pad.tune ?? 0;
    entries.push({
      index,
      sourceId: sample?.sourceId ?? sourceId,
      name: sample?.name ?? `Pad ${index + 1}`,
      start: pad.start,
      end: pad.end,
      volumeDb: pad.volumeDb,
      tune,
      ...normalizeSampleFades(pad),
      seconds: (pad.end - pad.start) / (2 ** (tune / 12) * rackTempoRate(rack)),
    });
  }
  return entries;
}
