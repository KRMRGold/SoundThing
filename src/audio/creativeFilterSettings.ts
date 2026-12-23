export type CombSettings = { frequency: number; feedback: number; damping: number; polarity: 1 | -1; mode: "feedback" | "feedforward"; mix: number };
export type FormantSettings = { vowel: number; shift: number; focus: number; mix: number };
export const defaultComb: CombSettings = { frequency: 220, feedback: 85, damping: 20, polarity: 1, mode: "feedback", mix: 70 };
export const defaultFormant: FormantSettings = { vowel: 0, shift: 0, focus: 8, mix: 100 };
export const maxCombFeedback = 96;
const range = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
export function validComb(value: unknown): value is CombSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<CombSettings>;
  return range(s.frequency, 20, 4000) && range(s.feedback, 0, maxCombFeedback) && range(s.damping, 0, 100)
    && (s.polarity === 1 || s.polarity === -1) && (s.mode === "feedback" || s.mode === "feedforward") && range(s.mix, 0, 100);
}
export function validFormant(value: unknown): value is FormantSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<FormantSettings>;
  return range(s.vowel, 0, 4) && range(s.shift, -12, 12) && range(s.focus, 2, 20) && range(s.mix, 0, 100);
}
// Approximate vowel resonances, not a calibrated voice model. Interpolate in
// log-frequency space to keep intermediate vowels musically spaced.
export const vowelNames = ["A", "E", "I", "O", "U"] as const;
const vowels = [[800,1150,2900],[400,1600,2700],[350,2000,2800],[450,800,2830],[325,700,2530]];
export const formantWeights = [0.50, 0.32, 0.18] as const;
export function formantFrequencies(s: FormantSettings) {
  const lo = Math.floor(s.vowel), hi = Math.min(4, lo + 1), t = s.vowel - lo;
  return vowels[lo].map((freq, i) => freq * (vowels[hi][i] / freq) ** t * 2 ** (s.shift / 12));
}
export function combDampingPole(damping: number) { return 0.95 * damping / 100; }

/** Freeform draw filter: two drawn response curves (dB per band,
 * log-spaced 40 Hz-16 kHz) and a Morph between them. */
export const drawBandCount = 12;
export const drawBandFrequencies = Array.from({ length: drawBandCount },
  (_, i) => Math.round(40 * (16000 / 40) ** (i / (drawBandCount - 1))));
export type DrawSettings = { a: number[]; b: number[]; morph: number; mix: number; edit?: "a" | "b" };
const flatCurve = () => Array.from({ length: drawBandCount }, () => 0);
export const defaultDraw: DrawSettings = {
  a: [6, 4, 2, 0, -2, -4, -6, -8, -10, -12, -14, -16],
  b: [-16, -14, -12, -10, -8, -6, -4, -2, 0, 2, 4, 6],
  morph: 0, mix: 100,
};
export function validDraw(value: unknown): value is DrawSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<DrawSettings>;
  const curve = (v: unknown) => Array.isArray(v) && v.length === drawBandCount
    && v.every((n) => typeof n === "number" && Number.isFinite(n) && n >= -24 && n <= 18);
  return curve(s.a) && curve(s.b) && range(s.morph, 0, 100) && range(s.mix, 0, 100)
    && (s.edit === undefined || s.edit === "a" || s.edit === "b");
}
export function normalizeDraw(value: Partial<DrawSettings> | undefined): DrawSettings {
  const clampCurve = (v: number[] | undefined, fallback: number[]) =>
    Array.from({ length: drawBandCount }, (_, i) => {
      const n = v?.[i];
      return typeof n === "number" && Number.isFinite(n)
        ? Math.min(18, Math.max(-24, Math.round(n * 2) / 2)) : fallback[i];
    });
  return { a: clampCurve(value?.a, defaultDraw.a), b: clampCurve(value?.b, defaultDraw.b),
    morph: Math.min(100, Math.max(0, value?.morph ?? 0)),
    mix: Math.min(100, Math.max(0, value?.mix ?? 100)),
    ...(value?.edit === "b" && { edit: "b" as const }) };
}
/** Interpolated band gains (dB) at a morph position 0-100. */
export function drawBandGains(s: DrawSettings, morph = s.morph): number[] {
  const t = Math.min(100, Math.max(0, morph)) / 100;
  return s.a.map((gain, i) => gain + ((s.b[i] ?? 0) - gain) * t);
}
export { flatCurve as flatDrawCurve };
