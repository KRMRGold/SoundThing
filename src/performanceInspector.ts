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
  reverb: 0.9, resonator: 0.8, tape: 0.7, recorder: 0.7, synth: 0.6, shuffler: 0.7, granulator: 0.8, multitap: 0.45, bitcrush: 0.35, noisify: 0.3, noteEcho: 0.1,
  delay: 0.35, eq: 0.3, limiter: 0.3, compressor: 0.25, distortion: 0.2,
  ducker: 0.2, filter: 0.15, rack: 0.4, chain: 0.2, sequencer: 0.2,
  modulator: 0.1, sound: 0.25,
};
export function estimateCardCost(card: CardCostInput): CardCost {
  const processor = card.bypassed ? 0.02 : (processorWeight[card.kind] ?? 0.2) * (card.playing || card.kind !== "sound" ? 1 : 0.3);
  const render = card.domNodes / 900 + card.canvases * 0.06;
  const visualSavingMs = card.visual ? 0.12 + card.canvases * 0.06 : 0;
  return { ...card, estimateMs: processor + render, visualSavingMs };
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
