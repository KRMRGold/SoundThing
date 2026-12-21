import { useEffect, useState } from "react";
import { frameStats, setVisualizersPaused, tierLabels, usePerformanceTier, visualizersPaused } from "../adaptivePerformance";
import { rankCards, type CardCostInput } from "../performanceInspector";

export type InspectorCard = Omit<CardCostInput, "domNodes" | "canvases">;

export function PerformanceInspector({ cards, onClose }: { cards: InspectorCard[]; onClose: () => void }) {
  const tier = usePerformanceTier();
  const [, setTick] = useState(0);
  const [paused, setPaused] = useState(visualizersPaused());
  useEffect(() => {
    const timer = window.setInterval(() => setTick(t => t + 1), 500);
    return () => window.clearInterval(timer);
  }, []);
  const stats = frameStats();
  const measured = cards.map(card => {
    const element = document.querySelector(`.react-flow__node[data-id="${CSS.escape(card.id)}"]`);
    return { ...card, domNodes: element?.querySelectorAll("*").length ?? 0, canvases: element?.querySelectorAll("canvas").length ?? 0 };
  });
  const ranked = rankCards(measured);
  const totalDom = document.querySelectorAll("*").length;
  const saving = ranked.reduce((sum, c) => sum + (c.bypassed || paused ? c.visualSavingMs : 0), 0);
  return <section className="perf-inspector" aria-label="Performance inspector">
    <header><h2>Performance inspector</h2>
      <button type="button" className="toolbar-button" aria-label="Close performance inspector" onClick={onClose}>×</button></header>
    <p role="status" data-perf-fps>{stats.fps.toFixed(0)} FPS · frame {stats.averageMs.toFixed(1)}ms avg · p95 {stats.p95Ms.toFixed(1)}ms · worst {stats.worstMs.toFixed(0)}ms</p>
    <p>{cards.length} cards · {totalDom.toLocaleString()} DOM nodes · visuals {tierLabels[tier]}
      {saving > 0 ? ` · visualizer saving ≈${saving.toFixed(2)}ms/frame` : ""}</p>
    <label><input type="checkbox" aria-label="Pause visualizers" checked={paused}
      onChange={event => { setPaused(event.currentTarget.checked); setVisualizersPaused(event.currentTarget.checked); }} /> Pause visualizers (meters/scope/spectrum)</label>
    <ol className="perf-card-list">
      {ranked.slice(0, 12).map(card => <li key={card.id} data-perf-card={card.name}>
        <span>{card.name}</span><span>{card.kind}{card.bypassed ? " · bypassed" : card.playing ? " · playing" : ""}</span>
        <span>≈{card.estimateMs.toFixed(2)}ms · {card.domNodes ? `${card.domNodes} nodes` : "off-screen"}{card.canvases ? ` · ${card.canvases} canvas` : ""}</span>
      </li>)}
    </ol>
    <p>Per-card ms is an estimate (processor weight + measured DOM/canvas size) for ranking expensive cards — browsers don't expose per-card audio CPU. FPS/frame are measured live, production included.</p>
  </section>;
}
