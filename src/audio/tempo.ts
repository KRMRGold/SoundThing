export const defaultBpm = 120;
export const minBpm = 20;
export const maxBpm = 400;
export const maxBeatOffset = 0.5;
const beatsPerBar = 4;

export type Quantize = "none" | "beat" | "bar";
/** DJ sync (D4): presence = SYNC on; launch quantized to beat/bar on the master clock. */
export type DjSync = { quantize: "beat" | "bar" };
export const defaultDjSync: DjSync = { quantize: "bar" };
export function normalizeDjSync(value: unknown): DjSync | undefined {
  if (!value || typeof value !== "object") return undefined;
  const q = (value as { quantize?: unknown }).quantize;
  return q === "beat" || q === "bar" ? { quantize: q } : undefined;
}
export function isDjSync(value: unknown): value is DjSync {
  return normalizeDjSync(value) !== undefined
    && Object.keys(value as object).length === 1;
}
export type LoopLengthUnit = "beats" | "bars";
/** Rational timing-link ratios: follower BPM = reference BPM × ratio. */
export const linkRatios = [
  { value: 2 / 3, label: "2/3" }, { value: 3 / 4, label: "3/4" }, { value: 1, label: "1" },
  { value: 4 / 3, label: "4/3" }, { value: 3 / 2, label: "3/2" }, { value: 2, label: "2×" },
] as const;
export function isLinkRatio(value: unknown): value is number {
  return typeof value === "number" && linkRatios.some(({ value: ratio }) => Math.abs(ratio - value) < 1e-9);
}
export type SampleTempo = { originalBpm: number; sync: "off" | "repitch"; quantize: Quantize; phaseBeat?: number; offsetBeats?: number;
  linkReferenceId?: string; linkRatio?: number; beatOrigin?: number };

export function isBpm(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= minBpm && value <= maxBpm;
}

export function bpmFromLoopLength(seconds: number, count: number, unit: LoopLengthUnit): number | undefined {
  if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isSafeInteger(count) || count < 1) return;
  const beats = unit === "bars" ? count * beatsPerBar : count;
  const bpm = Number((beats * 60 / seconds).toPrecision(12));
  return isBpm(bpm) ? bpm : undefined;
}

/** Derive a loop's original BPM from its selection length: assume the
 * selection is a whole number of beats (musical counts preferred) and
 * pick the count whose BPM lands closest to the master tempo, so a
 * dropped-in 97 BPM loop syncs as 97 instead of seeding original =
 * master (rate 1x, SYNC audibly doing nothing). */
export const loopBeatCounts = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64] as const;
export function deriveLoopTempo(seconds: number, masterBpm: number): { beats: number; originalBpm: number } | undefined {
  if (!Number.isFinite(seconds) || seconds <= 0 || !isBpm(masterBpm)) return;
  let best: { beats: number; originalBpm: number } | undefined;
  for (const beats of loopBeatCounts) {
    const originalBpm = bpmFromLoopLength(seconds, beats, "beats");
    if (!originalBpm) continue;
    // Prefer whole bars: a 4-beat 97 BPM loop beats a 6-beat 145 BPM
    // reading of the same audio unless the latter is much closer.
    const score = (bpm: number, count: number) =>
      Math.abs(Math.log(bpm / masterBpm)) + (count % 4 === 0 ? 0 : 0.08);
    if (!best || score(originalBpm, beats) < score(best.originalBpm, best.beats)) {
      best = { beats, originalBpm };
    }
  }
  return best;
}
/** Whole beats a selection spans at a known original BPM (for the
 * beats stepper readout). */
export function loopBeatsFor(seconds: number, originalBpm: number) {
  return Math.max(1, Math.round(seconds * originalBpm / 60));
}

export function isBeatOffset(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= maxBeatOffset;
}

export function isBeatOrigin(value: unknown, duration = Infinity): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value < duration;
}

export function resolveBeatOrigin(tempo: Pick<SampleTempo, "beatOrigin"> | undefined, region: { sampleStart: number; sampleEnd: number }) {
  const origin = tempo?.beatOrigin;
  return isBeatOrigin(origin, region.sampleEnd) && origin >= region.sampleStart ? origin : region.sampleStart;
}

// Tap tempo: average the last few tap intervals (ms timestamps).
// A pause longer than this starts a fresh series instead of
// averaging across the gap.
export const tapTempoResetMs = 3000;
export function tapTempoBpm(taps: readonly number[]): number | undefined {
  if (taps.length < 2) return undefined;
  const intervals = taps.slice(-9).slice(1).map((tap, index, recent) =>
    tap - (index === 0 ? taps[taps.length - recent.length - 1] : recent[index - 1]));
  if (intervals.some((interval) => !(interval > 0) || interval > tapTempoResetMs)) return undefined;
  const mean = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
  const bpm = Math.round((60000 / mean) * 10) / 10;
  return Math.max(minBpm, Math.min(maxBpm, bpm));
}

export function playbackBpmsMatch(first: number, second: number) {
  return Math.abs(first - second) < 0.005;
}

export function alignBeatOffset(currentOffset: number, targetBeat: number, referenceBeat: number) {
  const centered = (beat: number) => beat - Math.floor(beat + maxBeatOffset);
  const correction = centered(targetBeat - referenceBeat);
  if (Math.abs(correction) < 0.000001) return currentOffset;
  return Number(centered(currentOffset + correction).toFixed(6));
}

export function normalizeSampleTempo(value: Partial<SampleTempo> | undefined): SampleTempo | undefined {
  if (!value || !isBpm(value.originalBpm)) return undefined;
  return {
    originalBpm: value.originalBpm,
    sync: value.sync === "repitch" ? "repitch" : "off",
    quantize: value.quantize === "beat" || value.quantize === "bar" ? value.quantize : "none",
    ...(typeof value.phaseBeat === "number" && Number.isFinite(value.phaseBeat) && { phaseBeat: value.phaseBeat }),
    ...(isBeatOffset(value.offsetBeats) && value.offsetBeats !== 0 && { offsetBeats: value.offsetBeats }),
    ...(value.sync !== "repitch" && typeof value.linkReferenceId === "string" && value.linkReferenceId && { linkReferenceId: value.linkReferenceId }),
    ...(value.sync !== "repitch" && typeof value.linkReferenceId === "string" && value.linkReferenceId
      && isLinkRatio(value.linkRatio) && value.linkRatio !== 1 && { linkRatio: value.linkRatio }),
    ...(isBeatOrigin(value.beatOrigin) && { beatOrigin: value.beatOrigin }),
  };
}

export function beatOffset(beat: number, originalBpm: number, loopLength: number) {
  const seconds = beat * 60 / originalBpm;
  const offset = ((seconds % loopLength) + loopLength) % loopLength;
  return loopLength - offset < 1e-9 ? 0 : offset;
}

export class TempoClock {
  private time: number | null = null;
  private beat = 0;

  constructor(public bpm = defaultBpm) {}

  anchor(earliest: number) {
    this.time ??= earliest;
    return { time: this.time, beat: this.beat, bpm: this.bpm };
  }

  beatAt(time: number) {
    if (this.time === null) return 0;
    return this.beat + (time - this.time) * this.bpm / 60;
  }

  timeAt(beat: number) {
    return (this.time ?? 0) + (beat - this.beat) * 60 / this.bpm;
  }

  change(bpm: number, time: number) {
    if (this.time !== null && time >= this.time) {
      this.beat = this.beatAt(time);
      this.time = time;
    }
    this.bpm = bpm;
  }

  launch(earliest: number, quantize: Quantize) {
    this.time ??= earliest;
    const time = Math.max(earliest, this.time);
    const beat = this.beatAt(time);
    if (quantize === "none") return { time, beat };
    const division = quantize === "bar" ? beatsPerBar : 1;
    const nextBeat = Math.max(0, Math.ceil((beat - 1e-9) / division) * division);
    return { time: Math.max(time, time + (nextBeat - beat) * 60 / this.bpm), beat: nextBeat };
  }
}


// Count-in bars end at the recording boundary. Boolean true is one bar.
export function planLoopStart(clock: TempoClock, earliest: number, bars: number, countIn: boolean | number) {
  const countInBars = countIn === true ? 1 : countIn === 1 || countIn === 2 || countIn === 4 ? countIn : 0;
  if (!countInBars) {
    const launch = bars ? clock.launch(earliest, "bar") : { time: earliest, beat: clock.beatAt(earliest) };
    return { ...launch, countInTimes: [] as number[] };
  }
  clock.anchor(earliest);
  const beats = countInBars * beatsPerBar;
  const launch = clock.launch(earliest + beats * 60 / clock.bpm, "bar");
  return { ...launch, countInTimes: Array.from({ length: beats }, (_, i) => clock.timeAt(launch.beat - beats + i)) };
}
