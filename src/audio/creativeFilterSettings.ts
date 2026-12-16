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
