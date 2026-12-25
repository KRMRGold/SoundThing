import { useContext, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { WaveShape } from "../audio/sampleEditing";
import { defaultStereoWidth, maxSamplePitch, maxStereoWidth } from "../audio/cardPresentation";
import { parameterRegistry } from "../audio/modulation";

import CardKnob from "./CardKnob";
import LoopCaptureControl, { type LoopCaptureControlProps } from "./LoopCaptureControl";
import LiveStrip from "./LiveStrip";
import { defaultLiveInput, type LiveInputSettings } from "../audio/liveInput";
import { loopCaptureContext } from "./loopCaptureContext";

import { defaultCreationState, drawingPoints as points, noiseShapes, toneShapes,
  type CreationState, type CreationTool } from "../audio/creationState";

// Drawn SVG icons, one style (design F4). No emoji/folder glyphs.
const toolIcons: Record<CreationTool, ReactNode> = {
  draw: <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 15 L12 3 L15 6 L6 15 L3 15" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>,
  record: <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="5" fill="currentColor" /></svg>,
  live: <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 9 L5 9 L7 4 L10 14 L12 9 L16 9" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>,
  tone: <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 9 C5 2 8 16 11 9 C13 4 15 12 16 9" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>,
  noise: <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 6 L5 3 L8 8 L11 4 L14 9 L16 6 M2 13 L5 10 L8 15 L11 11 L14 16" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>,
  file: <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 13 L9 3 M5 7 L9 3 L13 7 M3 15 L15 15" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>,
};
const toolLabels: Record<CreationTool, string> = {
  draw: "Draw", record: "Record", live: "Live", tone: "Tone", noise: "Noise", file: "File",
};

export type CreationKnobs = { pitch: number; level: number; pan: number; width: number };

export default function EmptySound({ onStageFile, onMakeStaged, onGenerate, previewOnly = false, knobs, onKnobs, creation, onCreation, live, onLiveChange, onLiveCapture, takesOpen = false, onToggleTakes, ...recording }: LoopCaptureControlProps & {
  previewOnly?: boolean;
  knobs: CreationKnobs;
  onKnobs: (changes: Partial<CreationKnobs>) => void;
  creation?: CreationState;
  onCreation: (changes: Partial<CreationState>) => void;
  live?: LiveInputSettings;
  onLiveChange: (changes: Partial<LiveInputSettings>) => void;
  onLiveCapture?: (bars: number) => void;
  takesOpen?: boolean;
  onToggleTakes?: () => void;
  onStageFile: (file: File) => void;
  onMakeStaged: () => void;
  onGenerate: (shape: WaveShape, drawing: Float32Array, seconds: number, frequency: number) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const { status } = useContext(loopCaptureContext);
  const state = creation ?? defaultCreationState;
  const { tool, toneShape, noiseShape } = state;
  const setTool = (next: CreationTool) => onCreation({ tool: next });
  const setToneShape = (next: CreationState["toneShape"]) => onCreation({ toneShape: next });
  const setNoiseShape = (next: CreationState["noiseShape"]) => onCreation({ noiseShape: next });
  const [seconds, setSecondsText] = useState(String(state.seconds));
  const [frequency, setFrequencyText] = useState(String(state.frequency));
  useEffect(() => { setSecondsText(String(state.seconds)); }, [state.seconds]);
  useEffect(() => { setFrequencyText(String(state.frequency)); }, [state.frequency]);
  const setSeconds = (text: string) => {
    setSecondsText(text);
    const value = Number(text);
    if (value >= 0.02 && value <= 30) onCreation({ seconds: value });
  };
  const setFrequency = (text: string) => {
    setFrequencyText(text);
    const value = Number(text);
    if (value >= 20 && value <= 12_000) onCreation({ frequency: value });
  };
  const drawing = useMemo(() => {
    const values = new Float32Array(points);
    values.set(state.drawing.slice(0, points));
    return values;
  }, [state.drawing]);
  const setDrawing = (next: Float32Array) => onCreation({ drawing: Array.from(next) });
  const stroke = useRef<{ pointer: number; index: number; value: number } | null>(null);
  const length = state.seconds;
  const pitchHz = state.frequency;
  const validLength = length >= 0.02 && length <= 30;
  const validTone = validLength && pitchHz >= 20 && pitchHz <= 12_000;
  const hasDrawing = drawing.some((point) => point !== 0);
  const file = state.staged;

  // Canvas preview: the drawing itself, a tone shape, or deterministic noise.
  const preview = useMemo(() => {
    if (tool === "tone") {
      return Array.from({ length: points }, (_, i) => {
        const phase = (i / points) * Math.PI * 4;
        if (toneShape === "Triangle") return Math.asin(Math.sin(phase)) * (2 / Math.PI) * 0.8;
        if (toneShape === "Square") return Math.sign(Math.sin(phase)) * 0.7;
        if (toneShape === "Sawtooth") return (((phase / Math.PI) % 2) - 1) * 0.8;
        return Math.sin(phase) * 0.8;
      });
    }
    if (tool === "noise") {
      let seed = noiseShape === "White noise" ? 7 : noiseShape === "Pink noise" ? 13 : 29;
      let smooth = 0;
      return Array.from({ length: points }, () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        const white = seed / 1073741824 - 1;
        smooth = noiseShape === "White noise" ? white : smooth * 0.82 + white * 0.18;
        return Math.max(-0.9, Math.min(0.9, noiseShape === "White noise" ? white * 0.8 : smooth * 2.4));
      });
    }
    return Array.from(drawing);
  }, [tool, toneShape, noiseShape, drawing]);

  function draw(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.round(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * (points - 1));
    const value = Math.max(-1, Math.min(1, 1 - 2 * (event.clientY - box.top) / box.height));
    const previous = stroke.current;
    stroke.current = { pointer: event.pointerId, index, value };
    const next = drawing.slice();
    if (previous && previous.index !== index) {
      const span = index - previous.index;
      for (let i = Math.min(previous.index, index); i <= Math.max(previous.index, index); i += 1) {
        next[i] = previous.value + (value - previous.value) * (i - previous.index) / span;
      }
    } else next[index] = value;
    setDrawing(next);
  }

  const canMake = !previewOnly && (
    (tool === "draw" && validLength && hasDrawing)
    || (tool === "tone" && validTone)
    || (tool === "noise" && validLength)
    || (tool === "file" && Boolean(file))
  );

  function make() {
    if (!canMake) return;
    if (tool === "file" && file) onMakeStaged();
    else if (tool === "tone") onGenerate(toneShape, drawing, length, pitchHz);
    else if (tool === "noise") onGenerate(noiseShape, drawing, length, pitchHz);
    else if (tool === "draw") onGenerate("Draw", drawing, length, pitchHz);
  }

  // Recording lives on the blank card itself (Alex): the recorder takes
  // the waveform area, one Record/Stop button, take lands on this card.
  const recordingActive = status?.cardId === recording.id;
  const showRecorder = tool === "record" || recordingActive;

  return <div className="empty-sound creation-card nodrag nopan nowheel">
    <input type="file" hidden ref={picker} accept="audio/*,image/png,image/jpeg,image/webp,image/gif,.wav,.mp3,.ogg,.flac,.m4a,.aiff,.png,.jpg,.jpeg,.webp,.gif" onChange={(event) => {
      const chosen = event.target.files?.[0];
      if (chosen) onStageFile(chosen);
      event.target.value = "";
    }} />
    {showRecorder ? <LoopCaptureControl {...recording} /> : tool === "live" ? <div className="creation-live">
      <LiveStrip id={recording.id} settings={live ?? defaultLiveInput} previewOnly={previewOnly} tool
        onChange={onLiveChange} onCapture={onLiveCapture} />
    </div> : <svg role="img" aria-label="Draw waveform" className="wave-drawing creation-canvas drawable"
      viewBox="0 0 511 100" preserveAspectRatio="none"
      onPointerDown={(event) => {
        // Dragging the waveform always draws — no need to press Draw first.
        if (event.button !== 0) return;
        if (tool !== "draw") setTool("draw");
        event.currentTarget.setPointerCapture(event.pointerId);
        draw(event);
      }} onPointerMove={(event) => { if (stroke.current?.pointer === event.pointerId) draw(event); }}
      onPointerUp={() => { stroke.current = null; }} onPointerCancel={() => { stroke.current = null; }} onLostPointerCapture={() => { stroke.current = null; }}>
      <path className="drawing-center" d="M0 50H511" />
      <polyline points={preview.map((value, index) => `${index},${50 - value * 47}`).join(" ")} />
    </svg>}
    <div className="creation-tools" role="group" aria-label="Create sound">
      {(Object.keys(toolLabels) as CreationTool[]).map((name) => (
        <button key={name} type="button" className={`creation-tool${tool === name ? " active" : ""}`}
          aria-pressed={tool === name} disabled={recordingActive} onClick={() => setTool(name)}>
          {toolIcons[name]}<span>{toolLabels[name]}</span>
        </button>
      ))}
      <button type="button" className="card-action" aria-pressed={takesOpen}
        title="Take lanes and comp live on this sound card (the testing ground), not on sample cards: capture with the Live tool and each take stacks as a lane"
        onClick={onToggleTakes}>Takes</button>
      <div className="creation-make">
        <button type="button" className="card-action creation-make-button" disabled={!canMake}
          title={tool === "record" ? "Press Record above — the take lands on this card" : tool === "live" ? "Use Record loop above — the take lands on this sound card as a take lane" : undefined} onClick={make}>
          Make sample card →
        </button>
      </div>
    </div>
    {takesOpen && <div className="take-lanes take-lanes-empty" role="group" aria-label="Takes and comp">
      <p>No takes yet — pick the <strong>Live</strong> tool, Start input, then <strong>Record loop</strong>. Each capture stacks here as a take lane; drag across a lane to comp that part into what this sound card plays.</p>
    </div>}
    <div className="creation-panel">
      {tool === "draw" && <div className="source-options">
        <label>Seconds <input type="number" min={0.02} max={30} step={0.01} value={seconds} onChange={(event) => setSeconds(event.target.value)} /></label>
        <button type="button" className="card-action" disabled={!hasDrawing} onClick={() => setDrawing(new Float32Array(points))}>Clear drawing</button>
      </div>}
      {tool === "tone" && <div className="source-options">
        <label>Shape <select value={toneShape} onChange={(event) => setToneShape(event.target.value as (typeof toneShapes)[number])}>
          {toneShapes.map((value) => <option key={value}>{value}</option>)}
        </select></label>
        <label>Hz <input type="number" min={20} max={12000} step={0.01} value={frequency} onChange={(event) => setFrequency(event.target.value)} /></label>
        <label>Seconds <input type="number" min={0.02} max={30} step={0.01} value={seconds} onChange={(event) => setSeconds(event.target.value)} /></label>
      </div>}
      {tool === "noise" && <div className="source-options">
        <label>Noise <select value={noiseShape} onChange={(event) => setNoiseShape(event.target.value as (typeof noiseShapes)[number])}>
          {noiseShapes.map((value) => <option key={value}>{value}</option>)}
        </select></label>
        <label>Seconds <input type="number" min={0.02} max={30} step={0.01} value={seconds} onChange={(event) => setSeconds(event.target.value)} /></label>
      </div>}
      {tool === "file" && <div className="source-options">
        <button type="button" className="card-action" onClick={() => { if (!previewOnly) picker.current?.click(); }}>Open file</button>
        {file && <span className="creation-file-name">{file.name}</span>}
      </div>}
    </div>
    <div className="creation-knobs">
      <CardKnob label="Pitch" min={-maxSamplePitch} max={maxSamplePitch} step={1} resetValue={0}
        value={knobs.pitch} display={(value) => `${value > 0 ? "+" : ""}${value} st`}
        title="Shift pitch in semitones without changing Rate or BPM"
        onChange={(pitch) => onKnobs({ pitch })} />
      <CardKnob label="Pan" min={-1} max={1} step={0.01} value={knobs.pan} resetValue={0}
        display={(value) => value === 0 ? "C" : `${Math.round(Math.abs(value) * 100)}${value < 0 ? "L" : "R"}`}
        onChange={(pan) => onKnobs({ pan })} />
      <CardKnob label="Width" min={0} max={maxStereoWidth} step={1} value={knobs.width} resetValue={defaultStereoWidth}
        display={(value) => `${value}%`} title="Stereo width. 0% mono, 100% original width. Double-click to reset."
        onChange={(width) => onKnobs({ width })} />
      <CardKnob label="Level" resetValue={-6} min={-30} max={parameterRegistry.level.max} step={1}
        value={knobs.level} display={`${knobs.level > 0 ? "+" : ""}${knobs.level} dB`}
        onChange={(level) => onKnobs({ level })} />
    </div>
  </div>;
}
