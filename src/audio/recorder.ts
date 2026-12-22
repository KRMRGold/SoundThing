import { validEffectGainDb } from "./effectGain";

// Legacy Recorder settings (card retired in 0.232.0). Only the stored
// shape and its validation remain, so old projects/autosaves/snapshots
// parse and migrate: each recorded tape track becomes a sound card
// (see storage/recorderMigration.ts). Nothing creates these anymore.

export const recorderTrackCount = 4;
export const tapeLengthSeconds = 30;

export type RecorderTrack = {
  /** Committed tape audio for this track (full tape length). */
  sourceId?: string;
  /** Waveform peaks 0..1 for the track row, saved with the project. */
  peaks?: number[];
  level: number;
  pan: number;
  muted: boolean;
};

export type RecorderSettings = {
  type: "recorder";
  /** Tape speed percent; negative plays/records in reverse. */
  speed: number;
  /** How much of the old track survives an overdub pass, percent. */
  feedback: number;
  /** Record input level, percent. */
  input: number;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  selected: number;
  monitor: boolean;
  tracks: RecorderTrack[];
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};

const emptyTrack = (): RecorderTrack => ({ level: 100, pan: 0, muted: false });

export const defaultRecorder: RecorderSettings = {
  type: "recorder", speed: 100, feedback: 80, input: 100,
  loop: true, loopStart: 0, loopEnd: 8, selected: 0, monitor: true,
  tracks: Array.from({ length: recorderTrackCount }, emptyTrack),
  mix: 100, bypass: false,
};

const bounded = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

function isRecorderTrack(value: unknown): value is RecorderTrack {
  if (!value || typeof value !== "object") return false;
  const { sourceId, peaks, level, pan, muted } = value as Partial<RecorderTrack>;
  return (sourceId === undefined || (typeof sourceId === "string" && sourceId.length > 0))
    && (peaks === undefined || (Array.isArray(peaks) && peaks.length <= 240
      && peaks.every((peak) => bounded(peak, 0, 1))))
    && bounded(level, 0, 150) && bounded(pan, -100, 100) && typeof muted === "boolean";
}

export function isRecorderSettings(value: unknown): value is RecorderSettings {
  if (!value || typeof value !== "object") return false;
  const { type, speed, feedback, input, loop, loopStart, loopEnd, selected, monitor, tracks, mix, outputGainDb, bypass } =
    value as Partial<RecorderSettings>;
  return type === "recorder" && bounded(speed, -200, 200) && bounded(feedback, 0, 95)
    && bounded(input, 0, 150) && typeof loop === "boolean"
    && bounded(loopStart, 0, tapeLengthSeconds) && bounded(loopEnd, 0, tapeLengthSeconds)
    && loopStart !== undefined && loopEnd !== undefined && loopEnd > loopStart
    && Number.isInteger(selected) && selected !== undefined && selected >= 0 && selected < recorderTrackCount
    && typeof monitor === "boolean"
    && Array.isArray(tracks) && tracks.length === recorderTrackCount && tracks.every(isRecorderTrack)
    && bounded(mix, 0, 100) && validEffectGainDb(outputGainDb) && typeof bypass === "boolean";
}

