import { useEffect, useId, useRef, useState } from "react";
import { createLiveScope } from "../audio/liveScope";
import { observeVisibility } from "./visibility";
import { visualRefreshInterval } from "../adaptivePerformance";

export type ScopeCard = { id: string; name: string };

const framesToShow = 1024;
const refreshInterval = 1000 / 30;

function drawScope(context: CanvasRenderingContext2D, samples: Float32Array[]) {
  const { width, height } = context.canvas;
  const center = height / 2;
  const [left, right] = samples;
  let offset = left.length - framesToShow;

  // Align recent frames to a rising zero crossing so pitched signals are easier to read.
  for (let frame = offset; frame > offset - 256; frame--) {
    if (left[frame - 1] <= 0 && left[frame] > 0.0001) {
      offset = frame;
      break;
    }
  }

  context.clearRect(0, 0, width, height);
  context.lineWidth = 2;
  const drawChannel = (channel: Float32Array, color: string) => {
    context.beginPath();
    context.strokeStyle = color;
    for (let x = 0; x <= width; x++) {
      const sample = channel[offset + Math.round(x * (framesToShow - 1) / width)];
      const y = center - Math.max(-1, Math.min(1, sample)) * (center - 3);
      if (x === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
  };
  drawChannel(right, "#568e84");
  drawChannel(left, "#b0dbc0");
}

function ScopeTrace({ cardId }: { cardId: string | null | undefined }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    let tap: ReturnType<typeof createLiveScope> | undefined;
    let request = 0;
    let lastPaint = -Infinity;
    const tick = (now: number) => {
      if (tap && now - lastPaint >= visualRefreshInterval(refreshInterval) - 1) {
        drawScope(context, tap.read());
        lastPaint = now;
      }
      request = requestAnimationFrame(tick);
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
    return () => {
      stopObserving();
      cancelAnimationFrame(request);
      tap?.dispose();
    };
  }, [cardId]);

  return <canvas className="scope-trace" ref={canvas} width={640} height={120} role="img" aria-label="Live waveform" />;
}

export default function LiveScope({ selected }: { selected?: ScopeCard }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"master" | "selected">("master");
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const cardId = mode === "selected" ? selected?.id ?? null : undefined;

  return <>
    <button type="button" className="scope-toggle" ref={toggle} aria-label="Live scope" aria-expanded={open}
      aria-controls={open ? panelId : undefined} title="Live waveform scope" onClick={() => setOpen((visible) => !visible)}>
      Scope
    </button>
    {open && <div className="scope-panel" id={panelId} role="region" aria-label="Live waveform scope" onKeyDown={(event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      toggle.current?.focus();
    }}>
      <div className="scope-controls">
        <select aria-label="Scope source" value={mode} onChange={(event) => setMode(event.currentTarget.value === "selected" ? "selected" : "master")}>
          <option value="master">Master</option>
          <option value="selected">Selected card</option>
        </select>
        {mode === "selected" && <span title={selected?.name}>{selected?.name ?? "Select a sound or effect card"}</span>}
      </div>
      <ScopeTrace cardId={cardId} />
    </div>}
  </>;
}
