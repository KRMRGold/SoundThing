export type SectionAutomationPoint = { x: number; value: number };

export type SectionAutomation = {
  start: number;
  end: number;
  /** Level envelope in dB, x is 0..1 across the section. */
  level: SectionAutomationPoint[];
  /** Pitch envelope in semitones, x is 0..1 across the section. */
  pitch: SectionAutomationPoint[];
};

export const sectionLevelRange = { min: -36, max: 12 } as const;
export const sectionPitchRange = { min: -24, max: 24 } as const;
export const maxSectionAutomationPoints = 32;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function normalizePoints(value: unknown, range: { min: number; max: number }): SectionAutomationPoint[] | undefined {
  if (!Array.isArray(value) || value.length < 2 || value.length > maxSectionAutomationPoints) return undefined;
  const points: SectionAutomationPoint[] = [];
  for (const point of value) {
    if (!point || typeof point !== "object") return undefined;
    const { x, value: pointValue } = point as Partial<SectionAutomationPoint>;
    if (typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1
      || typeof pointValue !== "number" || !Number.isFinite(pointValue)
      || pointValue < range.min || pointValue > range.max) return undefined;
    points.push({ x, value: pointValue });
  }
  points.sort((a, b) => a.x - b.x);
  if (points[0].x !== 0 || points[points.length - 1].x !== 1) return undefined;
  if (points.some((point, index) => index > 0 && point.x <= points[index - 1].x)) return undefined;
  return points;
}

export function validSectionAutomation(value: unknown): value is SectionAutomation {
  return normalizeSectionAutomation(value as SectionAutomation | undefined) !== undefined;
}

export function normalizeSectionAutomation(value: SectionAutomation | undefined, duration?: number): SectionAutomation | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { start, end } = value;
  if (typeof start !== "number" || !Number.isFinite(start) || start < 0
    || typeof end !== "number" || !Number.isFinite(end) || end <= start) return undefined;
  if (duration !== undefined && (!Number.isFinite(duration) || duration <= 0 || start >= duration)) return undefined;
  const level = normalizePoints(value.level, sectionLevelRange);
  const pitch = normalizePoints(value.pitch, sectionPitchRange);
  if (!level || !pitch) return undefined;
  const clampedEnd = duration === undefined ? end : Math.min(end, duration);
  if (clampedEnd <= start) return undefined;
  // A flat 0 dB / 0 st section is no automation at all; storing it would
  // bump project formats and re-render buffers for nothing.
  if (level.every((point) => point.value === 0) && pitch.every((point) => point.value === 0)) return undefined;
  return { start, end: clampedEnd, level, pitch };
}

export function defaultSectionAutomation(regionStart: number, regionEnd: number, duration: number): SectionAutomation {
  const length = Math.max(0.01, regionEnd - regionStart);
  const start = clamp(regionStart + length * 0.25, 0, Math.max(0, duration - 0.01));
  const end = clamp(regionStart + length * 0.75, start + Math.min(0.01, duration), duration);
  return {
    start,
    end,
    level: [{ x: 0, value: 0 }, { x: 1, value: 0 }],
    pitch: [{ x: 0, value: 0 }, { x: 1, value: 0 }],
  };
}

/** Envelope value at a source time; 0 outside the section. */
export function sectionAutomationValue(points: readonly SectionAutomationPoint[], automation: SectionAutomation, time: number): number {
  if (time < automation.start || time > automation.end) return 0;
  const x = (time - automation.start) / (automation.end - automation.start);
  for (let index = 1; index < points.length; index++) {
    if (x <= points[index].x) {
      const previous = points[index - 1];
      const span = points[index].x - previous.x;
      return span > 0 ? previous.value + (points[index].value - previous.value) * (x - previous.x) / span : points[index].value;
    }
  }
  return points[points.length - 1]?.value ?? 0;
}

export function moveSectionAutomation(automation: SectionAutomation, start: number, duration: number): SectionAutomation {
  const length = automation.end - automation.start;
  const nextStart = clamp(start, 0, Math.max(0, duration - length));
  return { ...automation, start: nextStart, end: nextStart + length };
}

export function resizeSectionAutomation(
  automation: SectionAutomation,
  edge: "start" | "end",
  time: number,
  duration: number,
): SectionAutomation {
  const minimum = Math.min(0.01, duration);
  if (edge === "start") {
    return { ...automation, start: clamp(time, 0, automation.end - minimum) };
  }
  return { ...automation, end: clamp(time, automation.start + minimum, duration) };
}

/** Set (or insert) a point; endpoints stay pinned to x 0 and 1. */
export function setSectionAutomationPoint(
  points: readonly SectionAutomationPoint[],
  x: number,
  value: number,
  range: { min: number; max: number },
): SectionAutomationPoint[] {
  const clampedX = clamp(x, 0, 1);
  const clampedValue = clamp(value, range.min, range.max);
  const next = points.map((point) => ({ ...point }));
  const nearest = next.reduce((best, point, index) =>
    Math.abs(point.x - clampedX) < Math.abs(next[best].x - clampedX) ? index : best, 0);
  if (Math.abs(next[nearest].x - clampedX) < 0.03 || next.length >= maxSectionAutomationPoints) {
    next[nearest] = { x: next[nearest].x, value: clampedValue };
    return next;
  }
  next.push({ x: clampedX, value: clampedValue });
  return next.sort((a, b) => a.x - b.x);
}

export function sameSectionAutomation(a: SectionAutomation | undefined, b: SectionAutomation | undefined) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Shift a section with its audio after a trim/keep edit; drops it if
 * the section fell outside the kept audio. */
export function shiftSectionAutomation(
  automation: SectionAutomation | undefined,
  offset: number,
  duration: number,
): SectionAutomation | undefined {
  if (!automation) return undefined;
  const start = automation.start + offset;
  const end = automation.end + offset;
  if (end <= 0 || start >= duration) return undefined;
  return normalizeSectionAutomation({
    ...automation,
    start: Math.max(0, start),
    end: Math.min(duration, end),
  }, duration);
}

/** Mirror a section (and its envelope points) for Reverse. */
export function reverseSectionAutomation(
  automation: SectionAutomation | undefined,
  duration: number,
): SectionAutomation | undefined {
  if (!automation) return undefined;
  const mirror = (points: SectionAutomationPoint[]) =>
    points.map((point) => ({ x: 1 - point.x, value: point.value })).sort((a, b) => a.x - b.x);
  return normalizeSectionAutomation({
    start: duration - automation.end,
    end: duration - automation.start,
    level: mirror(automation.level),
    pitch: mirror(automation.pitch),
  }, duration);
}
