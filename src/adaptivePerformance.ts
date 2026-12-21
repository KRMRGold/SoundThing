import { useSyncExternalStore } from "react";
import { frameSummary } from "./performanceInspector";

// Adaptive performance mode: watch frame time, and under sustained heavy
// load step visual refresh down (meters, playheads, spectrum, scope,
// modulation cursors) so audio and input stay smooth. Audio is never
// touched. Card shadows are only dropped at the last tier. When load
// drops the tier steps back up on its own.

export type PerformanceTier = 0 | 1 | 2 | 3;
export type AdaptiveMode = "auto" | "off";

export const tierLabels = ["Full", "Reduced", "Low", "Minimal"] as const;
// Minimum ms between visual paints per tier (tier 0 = caller's own rate).
const tierFloorMs = [0, 50, 100, 200] as const;

const modeKey = "soundthing-adaptive-performance";

let mode: AdaptiveMode = "auto";
try {
  if (localStorage.getItem(modeKey) === "off") mode = "off";
} catch { /* private mode */ }

let tier: PerformanceTier = 0;
const listeners = new Set<() => void>();

function publish() {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.perfTier = String(tier);
  }
  for (const listener of listeners) listener();
}

export function performanceTier(): PerformanceTier {
  return tier;
}

export function adaptiveMode(): AdaptiveMode {
  return mode;
}

export function setAdaptiveMode(next: AdaptiveMode) {
  mode = next;
  try { localStorage.setItem(modeKey, next); } catch { /* private mode */ }
  if (next === "off" && tier !== 0) tier = 0;
  publish();
}

/** Paint interval for a visual loop whose full-rate interval is baseMs. */
let pausedVisualizers = false;
export function visualizersPaused() { return pausedVisualizers; }
export function setVisualizersPaused(next: boolean) { pausedVisualizers = next; publish(); }

export function visualRefreshInterval(baseMs: number): number {
  if (pausedVisualizers) return 1000;
  return Math.max(baseMs, tierFloorMs[tier]);
}

// Recent frame deltas for the performance inspector (measured live,
// production included; ~5s at 60fps).
const recentDeltas: number[] = [];
export function frameStats() { return frameSummary(recentDeltas); }

/**
 * One step of tier adjustment from a window's average frame time.
 * Slow windows step down, fast windows step back up; the dead band
 * between thresholds keeps the tier from flapping.
 */
export function nextTier(current: PerformanceTier, averageFrameMs: number): PerformanceTier {
  if (averageFrameMs > 26 && current < 3) return (current + 1) as PerformanceTier;
  if (averageFrameMs < 18 && current > 0) return (current - 1) as PerformanceTier;
  return current;
}

let monitoring = false;

/** Start the frame-time monitor (idempotent; runs for the app's life). */
export function startAdaptivePerformance() {
  if (monitoring || typeof requestAnimationFrame === "undefined") return;
  monitoring = true;
  publish();
  let last = performance.now();
  let windowStart = last;
  let frames = 0;
  let totalMs = 0;
  const tick = (now: number) => {
    requestAnimationFrame(tick);
    const delta = now - last;
    last = now;
    // Hidden tab: rAF was paused, not load. A long visible stall IS load
    // (or a dialog) — record it capped so the inspector's FPS stays honest
    // under severe jank instead of dropping the slowest frames, but reset
    // the tier window so one stall doesn't step the tier down.
    if (document.hidden) {
      windowStart = now;
      frames = 0;
      totalMs = 0;
      return;
    }
    recentDeltas.push(Math.min(delta, 1000));
    if (recentDeltas.length > 300) recentDeltas.shift();
    if (delta > 250) {
      windowStart = now;
      frames = 0;
      totalMs = 0;
      return;
    }
    frames += 1;
    totalMs += delta;
    if (now - windowStart < 1000 || frames < 10) return;
    const average = totalMs / frames;
    windowStart = now;
    frames = 0;
    totalMs = 0;
    if (mode === "off") return;
    const next = nextTier(tier, average);
    if (next !== tier) {
      tier = next;
      publish();
    }
  };
  requestAnimationFrame(tick);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function usePerformanceTier(): PerformanceTier {
  return useSyncExternalStore(subscribe, performanceTier, performanceTier);
}

export function useAdaptiveMode(): AdaptiveMode {
  return useSyncExternalStore(subscribe, adaptiveMode, adaptiveMode);
}
