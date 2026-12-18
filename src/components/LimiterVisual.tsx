import { useEffect, useRef } from "react";
import { visualRefreshInterval } from "../adaptivePerformance";
import { createLiveScope } from "../audio/liveScope";
import { limiterReduction } from "../audio/cardMixer";
import { observeVisibility } from "./visibility";

const framesToShow = 1024;
const refreshInterval = 1000 / 30;
const maxReductionDb = 24;

/** V3 limiter read: tall live waveform through the limiter, red ceiling
 * lines at the ceiling level, vertical GR meter dropping from the top. */
export default function LimiterVisual({ cardId, ceiling, bypass }: {
  cardId: string;
  ceiling: number;
  bypass: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const grFill = useRef<HTMLDivElement>(null);
  const grText = useRef<HTMLSpanElement>(null);
  const ceilingRef = useRef(ceiling);
  ceilingRef.current = ceiling;
  const bypassRef = useRef(bypass);
  bypassRef.current = bypass;

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    // The analyser tap and paint loop exist only while the card is on
    // screen in a visible tab; off-screen limiters cost nothing.
    let tap: ReturnType<typeof createLiveScope> | undefined;
    let request = 0;
    let lastPaint = -Infinity;
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      if (!tap || now - lastPaint < visualRefreshInterval(refreshInterval) - 1) return;
      lastPaint = now;
      const { width, height } = context.canvas;
      const center = height / 2;
      const [left, right] = tap.read();
      let offset = left.length - framesToShow;
      for (let frame = offset; frame > offset - 256; frame--) {
        if (left[frame - 1] <= 0 && left[frame] > 0.0001) { offset = frame; break; }
      }
      context.clearRect(0, 0, width, height);
      const drawChannel = (channel: Float32Array, color: string) => {
        context.beginPath();
        context.strokeStyle = color;
        context.lineWidth = 2;
        for (let x = 0; x <= width; x++) {
          const sample = channel[offset + Math.round(x * (framesToShow - 1) / width)];
          const y = center - Math.max(-1, Math.min(1, sample)) * (center - 3);
          if (x === 0) context.moveTo(x, y); else context.lineTo(x, y);
        }
        context.stroke();
      };
      drawChannel(right, "#568e84");
      drawChannel(left, "#b0dbc0");
      // Ceiling lines: ceiling dB as linear amplitude from center.
      const level = 10 ** (ceilingRef.current / 20);
      const yTop = center - level * (center - 3);
      context.strokeStyle = bypassRef.current ? "#8a7a68" : "#d96a5b";
      context.lineWidth = 2;
      for (const y of [yTop, height - yTop]) {
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(width, y);
        context.stroke();
      }
      const reduction = bypassRef.current ? 0 : limiterReduction(cardId);
      if (grFill.current) {
        grFill.current.style.height = `${Math.min(100, Math.abs(reduction) / maxReductionDb * 100)}%`;
      }
      if (grText.current) {
        grText.current.textContent = reduction < -0.05 ? `${reduction.toFixed(1)} dB` : "0 dB";
      }
    };
    const stopObserving = observeVisibility(element, (visible) => {
      if (visible && !tap) {
        tap = createLiveScope(cardId);
        lastPaint = -Infinity;
        request = requestAnimationFrame(tick);
      } else if (!visible && tap) {
        cancelAnimationFrame(request);
        tap.dispose();
        tap = undefined;
      }
    });
    return () => { stopObserving(); cancelAnimationFrame(request); tap?.dispose(); };
  }, [cardId]);

  return <div className="limiter-visual nodrag nopan nowheel">
    <div className="limiter-wave">
      <canvas ref={canvas} width={640} height={300} role="img"
        aria-label={`Live waveform through limiter, ceiling ${ceiling} dB`} />
      <span className="limiter-ceiling-label">{ceiling} dB</span>
    </div>
    <div className="limiter-gr" role="meter" aria-label="Limiter gain reduction">
      <div className="limiter-gr-track"><div className="limiter-gr-fill" ref={grFill} /></div>
      <span>GR</span>
      <span ref={grText}>0 dB</span>
    </div>
  </div>;
}
