export const fadeCurves = ["smooth", "linear", "slow", "fast"] as const;
export type FadeCurve = typeof fadeCurves[number] | number;
export function validCurve(curve: unknown): curve is FadeCurve {
  return typeof curve === "number" ? Number.isFinite(curve) && Math.abs(curve) <= 1
    : fadeCurves.some(value => value === curve);
}
export type SampleFades = { fadeIn?: number; fadeOut?: number; fadeInCurve?: FadeCurve; fadeOutCurve?: FadeCurve };

export function fadeGain(progress: number, curve: FadeCurve = "smooth") {
  const x = Math.max(0, Math.min(1, progress));
  if (typeof curve === "number") {
    // Interpolate from a smooth ramp to a fifth-power bend on either side.
    const smooth = (1 - Math.cos(Math.PI * x)) / 2;
    return smooth + Math.abs(curve) * ((curve > 0 ? 1 - (1 - x) ** 5 : x ** 5) - smooth);
  }
  if (curve === "linear") return x;
  if (curve === "slow") return x * x;
  if (curve === "fast") return 1 - (1 - x) ** 2;
  return (1 - Math.cos(Math.PI * x)) / 2;
}

export function hasFadeCurves(value: { fadeInCurve?: unknown; fadeOutCurve?: unknown }) {
  return value.fadeInCurve !== undefined || value.fadeOutCurve !== undefined;
}

export const minPlaybackRate = 0.05;
export const maxPlaybackRate = 4;
// Speed range of the sample-card BPM knob on cards without loop tempo:
// the half-to-double range the Rate knob it replaced always had. Loop
// cards with tempo (manual or SYNC) keep the wider engine range above,
// as their BPM knob did before it became always visible.
export const minCardRate = 0.5;
export const maxCardRate = 2;
export const maxLoopCrossfadeMs = 250;

export function validLoopCrossfade(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maxLoopCrossfadeMs;
}

import type { ExtraPlayhead } from "./playheads";
export type { ExtraPlayhead } from "./playheads";
import type { SectionAutomation } from "./sectionAutomation";
export type { SectionAutomation } from "./sectionAutomation";
import type { SpectralEdit } from "./spectralEdit";
export type { SpectralEdit } from "./spectralEdit";

export type PlaybackSettings = SampleFades & {
  /** Extra playheads (heads 2-4); head 1 is the region above. */
  playheads?: ExtraPlayhead[];
  playbackRate: number;
  volumeDb: number;
  loop: boolean;
  sampleStart: number;
  sampleEnd: number;
  loopStart: number;
  loopEnd: number;
  loopCrossfadeMs?: number;
  /** Level/pitch automation over one movable section of the source. */
  sectionAutomation?: SectionAutomation;
  /** Where the sample starts, inside the Start..End selection (seconds). */
  playheadStart?: number;
  /** Non-destructive reverse: selection plays End -> Start, source untouched. */
  reversePlayback?: boolean;
  /** Non-destructive spectral edits (erase/draw/freeze/tonal-noisy). */
  spectralEdits?: SpectralEdit[];
};

export function normalizeSampleFades({ fadeIn, fadeOut, fadeInCurve, fadeOutCurve }: SampleFades): SampleFades {
  return {
    ...(typeof fadeIn === "number" && Number.isFinite(fadeIn) && fadeIn > 0 && { fadeIn }),
    ...(typeof fadeOut === "number" && Number.isFinite(fadeOut) && fadeOut > 0 && { fadeOut }),
    ...(fadeInCurve !== "smooth" && validCurve(fadeInCurve) && { fadeInCurve }),
    ...(fadeOutCurve !== "smooth" && validCurve(fadeOutCurve) && { fadeOutCurve }),
  };
}

export function validSampleFades({ fadeIn, fadeOut, fadeInCurve, fadeOutCurve }: { fadeIn?: unknown; fadeOut?: unknown; fadeInCurve?: unknown; fadeOutCurve?: unknown }) {
  return [fadeIn, fadeOut].every((fade) => fade === undefined || (typeof fade === "number" && Number.isFinite(fade) && fade >= 0))
    && [fadeInCurve, fadeOutCurve].every(curve => curve === undefined || validCurve(curve));
}

export function fitSampleFades({ fadeIn = 0, fadeOut = 0 }: SampleFades, length: number) {
  const longest = Math.max(fadeIn, fadeOut);
  if (fadeIn + fadeOut <= length) return { fadeIn, fadeOut };
  const fractionIn = (fadeIn / longest) / (fadeIn / longest + fadeOut / longest);
  return { fadeIn: length * fractionIn, fadeOut: length * (1 - fractionIn) };
}

type SampleRegion = Pick<PlaybackSettings, "loop" | "sampleStart" | "sampleEnd" | "reversePlayback">;

export function planPlayback(region: SampleRegion, requestedOffset?: number) {
  const fallback = region.reversePlayback ? region.sampleEnd : region.sampleStart;
  const offset = requestedOffset !== undefined
    && (region.reversePlayback
      ? requestedOffset > region.sampleStart && requestedOffset <= region.sampleEnd
      : requestedOffset >= region.sampleStart && requestedOffset < region.sampleEnd)
    ? requestedOffset
    : fallback;

  return {
    offset,
    // Tone.Player scales the requested duration by its playback rate.
    // Reversed one-shots run from the offset back to the selection Start.
    sourceDuration: region.loop ? undefined
      : region.reversePlayback ? offset - region.sampleStart : region.sampleEnd - offset,
  };
}

export function playheadAt(
  settings: SampleRegion & Pick<PlaybackSettings, "playbackRate">,
  offset: number,
  elapsedSeconds: number,
) {
  const travelled = Math.max(0, elapsedSeconds * settings.playbackRate);
  if (settings.reversePlayback) {
    const position = offset - travelled;
    if (settings.loop && position < settings.sampleStart) {
      const length = settings.sampleEnd - settings.sampleStart;
      return settings.sampleEnd - ((settings.sampleStart - position) % length);
    }
    return Math.max(position, settings.sampleStart);
  }
  const position = offset + travelled;
  if (settings.loop && position >= settings.sampleEnd) {
    const length = settings.sampleEnd - settings.sampleStart;
    return settings.sampleStart + ((position - settings.sampleEnd) % length);
  }
  return Math.min(position, settings.sampleEnd);
}
