import { useContext, useRef, useState, type PointerEvent } from "react";
import { waveShapes, type WaveShape } from "../audio/sampleEditing";

import LoopCaptureControl, { type LoopCaptureControlProps } from "./LoopCaptureControl";
import { loopCaptureContext } from "./loopCaptureContext";

const points = 512;

export default function EmptySound({ onFile, onGenerate, previewOnly = false, ...recording }: LoopCaptureControlProps & {
  previewOnly?: boolean;
  onFile: (file: File) => void;
  onGenerate: (shape: WaveShape, drawing: Float32Array, seconds: number, frequency: number) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const { status } = useContext(loopCaptureContext);
  const [shape, setShape] = useState<WaveShape>("Sine");
  const [seconds, setSeconds] = useState("1");
  const [frequency, setFrequency] = useState("261.63");
  const [drawing, setDrawing] = useState(() => new Float32Array(points));
  const stroke = useRef<{ pointer: number; index: number; value: number } | null>(null);
  const tonal = shape === "Sine" || shape === "Triangle" || shape === "Square" || shape === "Sawtooth";
  const length = Number(seconds);
  const pitch = Number(frequency);
  const valid = length >= 0.02 && length <= 30 && (!tonal || (pitch >= 20 && pitch <= 12_000));

  function draw(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.round(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * (points - 1));
    const value = Math.max(-1, Math.min(1, 1 - 2 * (event.clientY - box.top) / box.height));
    const previous = stroke.current;
    stroke.current = { pointer: event.pointerId, index, value };
    setDrawing((before) => {
      const next = before.slice();
      if (previous && previous.index !== index) {
        const span = index - previous.index;
        for (let i = Math.min(previous.index, index); i <= Math.max(previous.index, index); i += 1) {
          next[i] = previous.value + (value - previous.value) * (i - previous.index) / span;
        }
      } else next[index] = value;
      return next;
    });
  }

  return <div className="empty-sound nodrag nopan nowheel">
    {status?.cardId === recording.id ? <LoopCaptureControl {...recording} /> : <>
    <input type="file" hidden ref={picker} accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aiff" onChange={(event) => {
      const file = event.target.files?.[0];
      if (file) onFile(file);
      event.target.value = "";
    }} />
    <button type="button" className="card-action load-sound" onClick={() => { if (!previewOnly) picker.current?.click(); }}>Drop audio or browse</button>
    <LoopCaptureControl {...recording} />
    <details>
      <summary>Generate sound</summary>
      <div className="source-options">
        <label>Shape <select value={shape} onChange={(event) => setShape(event.target.value as WaveShape)}>
          {waveShapes.map((value) => <option key={value}>{value}</option>)}
        </select></label>
        <label>Seconds <input type="number" min={0.02} max={30} step={0.01} value={seconds} onChange={(event) => setSeconds(event.target.value)} /></label>
        {tonal && <label>Hz <input type="number" min={20} max={12000} step={0.01} value={frequency} onChange={(event) => setFrequency(event.target.value)} /></label>}
      </div>
      {shape === "Draw" && <svg role="img" aria-label="Draw waveform" className="wave-drawing" viewBox="0 0 511 100" preserveAspectRatio="none"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          draw(event);
        }} onPointerMove={(event) => { if (stroke.current?.pointer === event.pointerId) draw(event); }}
        onPointerUp={() => { stroke.current = null; }} onPointerCancel={() => { stroke.current = null; }} onLostPointerCapture={() => { stroke.current = null; }}>
        <path className="drawing-center" d="M0 50H511" />
        <polyline points={Array.from(drawing, (value, index) => `${index},${50 - value * 47}`).join(" ")} />
      </svg>}
      <div className="source-options">
        <button type="button" className="card-action" disabled={!valid || (shape === "Draw" && !drawing.some((point) => point !== 0))}
          onClick={() => onGenerate(shape, drawing, length, pitch)}>Create sample</button>
        {shape === "Draw" && <button type="button" className="card-action" onClick={() => setDrawing(new Float32Array(points))}>Clear drawing</button>}
      </div>
    </details>
    </>}
  </div>;
}
