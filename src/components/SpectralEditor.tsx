import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  applySpectralEdits, freqToSpectralY, maxSpectralEdits, spectrogramGrid,
  type SpectralEdit, type SpectralPoint,
} from "../audio/spectralEdit";

type Tool = "erase" | "draw" | "freeze";

type SpectralEditorProps = {
  audio: AudioBuffer;
  sampleStart: number;
  sampleEnd: number;
  edits?: SpectralEdit[];
  onChange: (edits: SpectralEdit[] | undefined) => void;
  /** Spawn a playable Synth from this selection (Make synth). */
  onMakeSynth?: () => void;
};

const cols = 240;
const rows = 96;
const freqLabels = [16000, 4000, 1000, 250, 40];

/**
 * Spectral editing view: spectrogram of the Start–End selection.
 * Erase/Draw brush time-frequency cells, Freeze drags a rectangle to
 * hold, Tonal/Noisy apply a harmonic/percussive split to the whole
 * selection. Every action is one non-destructive op on the card.
 */
export default function SpectralEditor({ audio, sampleStart, sampleEnd, edits, onChange, onMakeSynth }: SpectralEditorProps) {
  const [tool, setTool] = useState<Tool>("erase");
  const [brush, setBrush] = useState(40); // 10..100
  const [splitAmount, setSplitAmount] = useState(80);
  const [stretch, setStretch] = useState(12);
  const [draft, setDraft] = useState<SpectralPoint[]>([]);
  const [freezeDraft, setFreezeDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const drag = useRef<{ pointer: number; points: SpectralPoint[]; startX: number; startY: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const length = Math.max(0.01, sampleEnd - sampleStart);
  const editCount = edits?.length ?? 0;

  // Spectrogram of the *edited* selection, so erasing visibly removes
  // energy and drawing visibly adds it.
  const grid = useMemo(() => {
    const rate = audio.sampleRate;
    const from = Math.max(0, Math.floor(sampleStart * rate));
    const to = Math.min(audio.length, Math.ceil(sampleEnd * rate));
    const mono = new Float32Array(Math.max(1, to - from));
    for (let channel = 0; channel < audio.numberOfChannels; channel++) {
      const data = audio.getChannelData(channel);
      for (let i = 0; i < mono.length; i++) mono[i] += (data[from + i] ?? 0) / audio.numberOfChannels;
    }
    const rendered = edits?.length ? applySpectralEdits(mono, rate, sampleStart, edits) : mono;
    return spectrogramGrid(rendered, rate, cols, rows);
  }, [audio, sampleStart, sampleEnd, edits]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const image = context.createImageData(cols, rows);
    for (let col = 0; col < cols; col++) {
      for (let row = 0; row < rows; row++) {
        const value = grid[col * rows + row];
        const index = ((rows - 1 - row) * cols + col) * 4;
        // Warm spectrogram ramp: near-black -> plum -> orange -> pale.
        image.data[index] = Math.round(18 + 237 * value ** 1.6);
        image.data[index + 1] = Math.round(14 + 170 * value ** 2.6);
        image.data[index + 2] = Math.round(26 + 120 * value ** 4 + 60 * (1 - value) * value);
        image.data[index + 3] = 255;
      }
    }
    const offscreen = document.createElement("canvas");
    offscreen.width = cols;
    offscreen.height = rows;
    offscreen.getContext("2d")?.putImageData(image, 0, 0);
    context.imageSmoothingEnabled = true;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(offscreen, 0, 0, canvas.width, canvas.height);
  }, [grid]);

  const commit = (edit: SpectralEdit) => {
    const next = [...(edits ?? []), edit].slice(-maxSpectralEdits);
    onChange(next.length ? next : undefined);
  };

  const positionAt = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, 1 - (event.clientY - rect.top) / rect.height));
    return { x, y, point: { t: sampleStart + x * length, y } };
  };

  const beginDrag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y, point } = positionAt(event);
    drag.current = { pointer: event.pointerId, points: [point], startX: x, startY: y };
    if (tool === "freeze") setFreezeDraft({ x0: x, y0: y, x1: x, y1: y });
    else setDraft([point]);
  };

  const moveDrag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    const { x, y, point } = positionAt(event);
    if (tool === "freeze") {
      setFreezeDraft({ x0: drag.current.startX, y0: drag.current.startY, x1: x, y1: y });
      return;
    }
    const last = drag.current.points[drag.current.points.length - 1];
    if (Math.abs(point.t - last.t) < length / 240 && Math.abs(point.y - last.y) < 0.01) return;
    drag.current.points.push(point);
    setDraft([...drag.current.points]);
  };

  const endDrag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    const finished = drag.current;
    drag.current = null;
    setDraft([]);
    setFreezeDraft(null);
    if (tool === "freeze") {
      const { x, y } = positionAt(event);
      const start = sampleStart + Math.min(finished.startX, x) * length;
      const end = sampleStart + Math.max(finished.startX, x) * length;
      const y0 = Math.min(finished.startY, y);
      const y1 = Math.max(finished.startY, y);
      if (end - start > 0.02 && y1 - y0 > 0.02) commit({ kind: "freeze", start, end, y0, y1 });
      return;
    }
    commit({
      kind: tool,
      points: finished.points.slice(0, 512),
      radiusTime: Math.max(0.01, length * brush / 100 * 0.08),
      radiusOctaves: 0.08 + brush / 100 * 0.55,
    });
  };

  const draftLine = draft.map((point) =>
    `${(point.t - sampleStart) / length * 100},${(1 - point.y) * 100}`).join(" ");

  return (
    <div className="spectral-editor nodrag nopan nowheel" role="group" aria-label="Spectral editor">
      <div className="spectral-editor-head">
        {(["erase", "draw", "freeze"] as const).map((entry) => (
          <button key={entry} type="button" aria-pressed={tool === entry}
            title={entry === "erase" ? "Erase: brush away time-frequency energy"
              : entry === "draw" ? "Draw: brush in new tonal energy"
              : "Freeze: drag a rectangle to hold that spectrum"}
            onClick={() => setTool(entry)}>
            {entry[0].toUpperCase() + entry.slice(1)}
          </button>
        ))}
        <label className="spectral-editor-slider" title="Brush size">
          Brush
          <input type="range" aria-label="Spectral brush size" min={10} max={100} value={brush}
            onChange={(event) => setBrush(event.target.valueAsNumber)} />
        </label>
        <button type="button" title="Keep the tonal (sustained/harmonic) part of the selection, drop the noisy part"
          onClick={() => commit({ kind: "split", mode: "tonal", amount: splitAmount / 100, start: sampleStart, end: sampleEnd })}>
          Tonal
        </button>
        <button type="button" title="Keep the noisy (transient/broadband) part of the selection, drop the tonal part"
          onClick={() => commit({ kind: "split", mode: "noisy", amount: splitAmount / 100, start: sampleStart, end: sampleEnd })}>
          Noisy
        </button>
        <label className="spectral-editor-slider" title="Tonal/Noisy split strength">
          Split
          <input type="range" aria-label="Tonal noisy split amount" min={10} max={100} value={splitAmount}
            onChange={(event) => setSplitAmount(event.target.valueAsNumber)} />
        </label>
        <button type="button" title="Harmonic stretch: shift the selection's spectral content by the Stretch amount, same duration"
          onClick={() => { if (stretch !== 0) commit({ kind: "stretch", semitones: stretch, start: sampleStart, end: sampleEnd }); }}>
          Stretch
        </button>
        <label className="spectral-editor-slider" title="Harmonic stretch amount in semitones">
          {stretch > 0 ? `+${stretch}` : stretch}st
          <input type="range" aria-label="Spectral stretch semitones" min={-12} max={12} step={1} value={stretch}
            onChange={(event) => setStretch(event.target.valueAsNumber)} />
        </label>
        <button type="button" title="Spectral morph: blend the selection toward the spectrum interpolated between its first and last frames (Split slider = amount)"
          onClick={() => commit({ kind: "morph", amount: splitAmount / 100, start: sampleStart, end: sampleEnd })}>
          Morph
        </button>
        {onMakeSynth && (
          <button type="button" title="Turn this spectral selection into a playable Synth card (Make synth); this card stays untouched"
            onClick={onMakeSynth}>To synth</button>
        )}
        <span className="spectral-editor-count" data-spectral-edit-count={editCount}>
          {editCount ? `${editCount} edit${editCount === 1 ? "" : "s"}` : "no edits"}
        </span>
        <button type="button" disabled={!editCount} title="Remove the last spectral edit"
          onClick={() => onChange(editCount > 1 ? edits!.slice(0, -1) : undefined)}>Undo edit</button>
        <button type="button" disabled={!editCount} title="Remove all spectral edits"
          onClick={() => onChange(undefined)}>Clear</button>
      </div>
      <div className="spectral-editor-view">
        <canvas ref={canvasRef} className="spectral-editor-canvas" width={480} height={150}
          data-spectral-canvas role="img"
          aria-label={`Spectrogram of the selection. ${tool === "freeze" ? "Drag a rectangle to freeze." : `Drag to ${tool}.`}`}
          onPointerDown={beginDrag} onPointerMove={moveDrag}
          onPointerUp={endDrag} onPointerCancel={() => { drag.current = null; setDraft([]); setFreezeDraft(null); }} />
        {draft.length > 1 && (
          <svg className="spectral-editor-draft" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline points={draftLine} fill="none" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        {freezeDraft && (
          <div className="spectral-editor-freeze" aria-hidden="true" style={{
            left: `${Math.min(freezeDraft.x0, freezeDraft.x1) * 100}%`,
            width: `${Math.abs(freezeDraft.x1 - freezeDraft.x0) * 100}%`,
            top: `${(1 - Math.max(freezeDraft.y0, freezeDraft.y1)) * 100}%`,
            height: `${Math.abs(freezeDraft.y1 - freezeDraft.y0) * 100}%`,
          }} />
        )}
        {freqLabels.map((freq) => (
          <span key={freq} className="spectral-editor-freq" aria-hidden="true"
            style={{ top: `${(1 - freqToSpectralY(freq, audio.sampleRate)) * 100}%` }}>
            {freq >= 1000 ? `${freq / 1000}k` : freq}
          </span>
        ))}
      </div>
    </div>
  );
}
