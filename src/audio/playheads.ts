// Multi-playhead (idea 10): head 1 is the card's own region/tempo/pan;
// up to three extra heads each loop their own slice of the same audio at
// their own speed, direction and pan. Regions are fractions of the
// source duration so they survive trims and need no duration to store.
export type ExtraPlayhead = {
  /** Region start/end as fractions of the source duration (0..1). */
  start: number;
  end: number;
  /** Speed multiplier on top of the card tempo (0.25..2). */
  speed: number;
  direction: 1 | -1;
  /** Stereo pan -100 (left) .. 100 (right). */
  pan: number;
  /** Playhead position as a fraction of this head's region (0..0.99),
   * set by the Hx playhead knob; omitted = region start. Format 82. */
  phase?: number;
  /** Pitch shift in semitones, independent of speed (format 92). */
  pitch?: number;
  /** Granular hold: freeze a short grain at the phase (format 92). */
  hold?: boolean;
  /** Speed envelope end multiplier; speed ramps to this each cycle. */
  speedEnd?: number;
};

export const maxExtraPlayheads = 3;
export const playheadColors = ["#ff8a5c", "#5cc8ff", "#c792ff"] as const;
const minFraction = 0.01;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 1000) / 1000;

export function normalizePlayhead(value: unknown): ExtraPlayhead | undefined {
  if (!value || typeof value !== "object") return undefined;
  const head = value as Partial<ExtraPlayhead>;
  if (![head.start, head.end, head.speed, head.pan].every(
    (field) => typeof field === "number" && Number.isFinite(field))) return undefined;
  if (head.direction !== 1 && head.direction !== -1) return undefined;
  const start = clamp(head.start!, 0, 1 - minFraction);
  const end = clamp(head.end!, start + minFraction, 1);
  const phase = typeof head.phase === "number" && Number.isFinite(head.phase)
    ? round(clamp(head.phase, 0, 0.99)) : 0;
  const pitch = typeof head.pitch === "number" && Number.isFinite(head.pitch)
    ? Math.round(clamp(head.pitch, -24, 24)) : 0;
  const speedEnd = typeof head.speedEnd === "number" && Number.isFinite(head.speedEnd)
    ? round(clamp(head.speedEnd, 0.25, 2)) : undefined;
  return {
    start: round(start),
    end: round(end),
    speed: round(clamp(head.speed!, 0.25, 2)),
    direction: head.direction,
    pan: Math.round(clamp(head.pan!, -100, 100)),
    ...(phase > 0 && { phase }),
    ...(pitch !== 0 && { pitch }),
    ...(head.hold === true && { hold: true }),
    ...(speedEnd !== undefined && speedEnd !== round(clamp(head.speed!, 0.25, 2)) && { speedEnd }),
  };
}

export function normalizePlayheads(value: unknown): ExtraPlayhead[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const heads = value.slice(0, maxExtraPlayheads)
    .map(normalizePlayhead)
    .filter((head): head is ExtraPlayhead => Boolean(head));
  return heads.length ? heads : undefined;
}

export function validPlayheads(value: unknown): boolean {
  return Array.isArray(value) && value.length >= 1 && value.length <= maxExtraPlayheads
    && value.every((head) => {
      const normalized = normalizePlayhead(head);
      return normalized !== undefined
        && JSON.stringify(normalized) === JSON.stringify(head);
    });
}

/** A sensible new head: the second half, half speed, panned opposite
 * the previous head so adding one is audible immediately. */
export function defaultPlayhead(existing: readonly ExtraPlayhead[] = []): ExtraPlayhead {
  const pans = [70, -70, 0];
  return {
    start: 0.5, end: 1, speed: 0.5, direction: 1,
    pan: pans[Math.min(existing.length, pans.length - 1)],
  };
}

/** Where an extra head sits in the source (seconds) after elapsed time
 * at the card's base rate; heads always loop their own region. */
export function playheadPositionAt(head: ExtraPlayhead, duration: number,
  elapsedSeconds: number, baseRate = 1): number {
  const start = head.start * duration;
  const length = (head.end - head.start) * duration;
  if (!(length > 0)) return start;
  const travelled = Math.max(0, elapsedSeconds) * baseRate * head.speed;
  const offset = (((head.phase ?? 0) * length + travelled) % length + length) % length;
  return head.direction === 1 ? start + offset : start + length - offset;
}

export function samePlayheads(a?: readonly ExtraPlayhead[], b?: readonly ExtraPlayhead[]) {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
}
