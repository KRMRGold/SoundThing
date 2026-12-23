// Per-card cost estimate for the performance inspector. Browsers do not
// expose per-node audio CPU, so this combines measured DOM/render size
// (descendants + canvases in the card element) with known processor
// weights. It ranks cards; it is not a profiler-grade measurement.
export type CardCostInput = {
  id: string; name: string; kind: string;
  playing: boolean; bypassed: boolean; visual: boolean;
  domNodes: number; canvases: number;
};
export type CardCost = CardCostInput & { estimateMs: number; visualSavingMs: number };

const processorWeight: Record<string, number> = {
  reverb: 0.9, resonator: 0.8, tape: 0.7, synth: 0.6, shuffler: 0.7, granulator: 0.8, multitap: 0.45, bitcrush: 0.35, noisify: 0.3, noteEcho: 0.1, noteFx: 0.1, vocoder: 0.9, spectral: 0.8, wavefolder: 0.3, repeater: 0.5, freqShift: 0.5, granularDelay: 0.8, crossSynth: 0.9, physical: 0.6, bus: 0.15, liveInput: 0.2, utilityFx: 0.45,
  delay: 0.35, eq: 0.3, limiter: 0.3, compressor: 0.25, distortion: 0.2,
  ducker: 0.2, filter: 0.15, rack: 0.4, chain: 0.2, sequencer: 0.2,
  modulator: 0.1, sound: 0.25, morph: 0.15, macroXy: 0.1, crossfader: 0.05,
};
// Filter cards carry their filter type as kind (lowpass/comb/…).
const filterKinds = new Set(["lowpass", "highpass", "bandpass", "notch", "allpass", "lowshelf", "highshelf", "peaking", "comb", "formant"]);
// Only these kinds have a visualizer Pause visualizers actually throttles
// (waveform playhead, modulation cursor, EQ spectrum, limiter visual).
const visualKinds = new Set(["sound", "modulator", "eq", "limiter"]);
export function estimateCardCost(card: CardCostInput): CardCost {
  const kind = filterKinds.has(card.kind) ? "filter" : card.kind;
  const processor = card.bypassed ? 0.02 : (processorWeight[kind] ?? 0.2) * (card.playing || kind !== "sound" ? 1 : 0.3);
  const render = card.domNodes / 900 + card.canvases * 0.06;
  const visual = card.visual && visualKinds.has(kind);
  const visualSavingMs = visual ? 0.12 + card.canvases * 0.06 : 0;
  return { ...card, kind, visual, estimateMs: processor + render, visualSavingMs };
}
export function rankCards(cards: CardCostInput[]): CardCost[] {
  return cards.map(estimateCardCost).sort((a, b) => b.estimateMs - a.estimateMs);
}
export function frameSummary(deltas: number[]) {
  if (!deltas.length) return { fps: 0, averageMs: 0, p95Ms: 0, worstMs: 0 };
  const sorted = [...deltas].sort((a, b) => a - b);
  const averageMs = deltas.reduce((a, b) => a + b, 0) / deltas.length;
  return {
    fps: averageMs > 0 ? 1000 / averageMs : 0,
    averageMs,
    p95Ms: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))],
    worstMs: sorted[sorted.length - 1],
  };
}
