import { playheadColors } from "../audio/playheads";
import RangeSlider from "./RangeSlider";
import { useContext } from "react";
import { OverviewContext } from "./CardOverview";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import * as Tone from "tone";
import { getCardInput } from "../audio/cardMixer";
import { createScrubber } from "../audio/scrub";
import { drawWaveform, observeWaveformAppearance, type WaveformEnvelope } from "../audio/waveform";
import { watchVisual } from "../visualScheduler";
import { fadeCurves, fadeGain, fitSampleFades, type FadeCurve, type SampleFades } from "../audio/playback";
import {
  defaultSectionAutomation, moveSectionAutomation, normalizeSectionAutomation, resizeSectionAutomation,
  sectionLevelRange, sectionPitchRange, setSectionAutomationPoint,
  type SectionAutomation, type SectionAutomationPoint,
} from "../audio/sectionAutomation";
import type { SpectralEdit } from "../audio/spectralEdit";
import SpectralEditor from "./SpectralEditor";

type Region = { sampleStart: number; sampleEnd: number };
type View = { start: number; length: number };
type FadeSide = "fadeIn" | "fadeOut";
type FadeContext = {
  start: number; end: number; base: SampleFades;
  fitted: { fadeIn: number; fadeOut: number };
  sliceIndex?: number;
  commit: (fades: SampleFades) => void;
};
type FadeDrag = { pointer: number; side: FadeSide; x: number; secondsPerPixel: number; ctx: FadeContext; curve?: { y: number; height: number; initial: FadeCurve } };
type DragState = {
  kind: "select" | "start" | "end";
  pointer: number;
  clientX: number;
  anchor: number;
  sampleStart: number;
  sampleEnd: number;
};

const sourceEdgeSnapPixels = 8;

type SamplerWaveformProps = {
  audio?: AudioBuffer;
  waveform: number[];
  duration: number;
  sampleStart: number;
  sampleEnd: number;
  fades?: SampleFades;
  gateLength?: number;
  onFadesChange?: (fades: SampleFades) => void;
  focusRegion?: string;
  playing: boolean;
  paused: boolean;
  active?: boolean;
  activeSlices?: (Region & { index: number })[];
  viewSwitch?: { label: string; onClick: () => void };
  readPlayhead: () => number | null;
  /** Stopped playhead position (seconds) so the line is always visible. */
  fallbackPlayhead?: number;
  /** Extra playheads 2-4: colored region bands + moving markers. */
  playheads?: readonly { start: number; end: number }[];
  readPlayheads?: () => number[];
  onRegionChange: (region: Region) => void;
  sectionAutomation?: SectionAutomation;
  onSectionAutomationChange?: (automation: SectionAutomation | undefined) => void;
  spectralEdits?: SpectralEdit[];
  onSpectralEditsChange?: (edits: SpectralEdit[] | undefined) => void;
  onMakeSynth?: () => void;
  onDrawAudio?: (points: { time: number; value: number }[]) => void;
  /** Card whose input scrub audio plays through; enables tape scrubbing. */
  scrubCardId?: string;
  onDragRegion?: (transfer: DataTransfer) => void;
  readOnly?: boolean;
  regionLabel?: string;
  minimumRegion?: number;
  beatOrigin?: { time: number; onMove: (time: number | undefined) => void };
  /** Beat grid ticks from the beat origin at the loop original BPM. */
  beatGrid?: { origin: number; bpm: number };
  slices?: {
    ranges: (Region & { index: number })[];
    active: number;
    onInsert?: (time: number) => void;
    onSelect: (index: number) => void;
    onMove: (index: number, time: number) => void;
    clamp: (index: number, time: number) => number;
    fades?: Record<number, SampleFades>;
    gateLengths?: Record<number, number | undefined>;
    onFadesChange?: (index: number, fades: SampleFades) => void;
  };
};

export default function SamplerWaveform({
  audio,
  waveform,
  duration,
  sampleStart,
  sampleEnd,
  fades,
  gateLength,
  onFadesChange,
  focusRegion,
  playing,
  paused,
  active,
  activeSlices,
  viewSwitch,
  readPlayhead,
  fallbackPlayhead,
  playheads,
  readPlayheads,
  onRegionChange,
  sectionAutomation,
  onSectionAutomationChange,
  spectralEdits,
  onSpectralEditsChange,
  onMakeSynth,
  onDrawAudio,
  scrubCardId,
  onDragRegion,
  readOnly,
  regionLabel,
  minimumRegion,
  beatOrigin,
  beatGrid,
  slices,
}: SamplerWaveformProps) {
  const [draft, setDraft] = useState<Region | null>(null);
  const drag = useRef<DragState | null>(null);
  const waveformRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overview = useContext(OverviewContext);
  const playheadRef = useRef<HTMLDivElement>(null);
  const headRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [view, setView] = useState<View | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [panning, setPanning] = useState(false);
  const panDrag = useRef<{ pointer: number; x: number; start: number; secondsPerPixel: number } | null>(null);
  const sliceDrag = useRef<{ index: number; pointer: number; time: number; moved: boolean } | null>(null);
  const [sliceDraft, setSliceDraft] = useState<{ index: number; time: number } | null>(null);
  const beatDrag = useRef<{ pointer: number; clientX: number; anchorX: number } | null>(null);
  const [beatDraft, setBeatDraft] = useState<number | null>(null);
  const fadeDrag = useRef<FadeDrag | null>(null);
  const drawDrag = useRef<{ pointer: number; points: { time: number; value: number }[] } | null>(null);
  const [drawDraft, setDrawDraft] = useState<{ time: number; value: number }[] | null>(null);
  const [fadeHint, setFadeHint] = useState("");
  const [fadeDraft, setFadeDraft] = useState<{ sliceIndex?: number; fades: SampleFades } | null>(null);
  const [scrubMode, setScrubMode] = useState(false);
  const [scrubPos, setScrubPos] = useState<number | null>(null);
  const scrubDrag = useRef<{ pointer: number; lastPos: number; lastTime: number; velocity: number } | null>(null);
  const scrubber = useRef<ReturnType<typeof createScrubber> | null>(null);
  useEffect(() => () => { scrubber.current?.dispose(); scrubber.current = null; }, []);
  const [automationOpen, setAutomationOpen] = useState(false);
  const [spectralOpen, setSpectralOpen] = useState(false);
  const [automationDraft, setAutomationDraft] = useState<SectionAutomation | null>(null);
  const automationDrag = useRef<{
    kind: "move" | "start" | "end" | "create" | "level" | "pitch";
    pointer: number; anchor: number; original: SectionAutomation;
  } | null>(null);
  const automation = automationDraft ?? sectionAutomation
    ?? defaultSectionAutomation(sampleStart, sampleEnd, duration);
  // Follow external changes (undo/redo, audio edits) without losing a
  // flat section's position: commits record what they stored, and only
  // a prop that differs from that is treated as external.
  const committedAutomation = useRef<string | undefined>(undefined);
  useEffect(() => {
    const stored = JSON.stringify(sectionAutomation ?? null);
    if (committedAutomation.current === undefined) { committedAutomation.current = stored; return; }
    if (stored !== committedAutomation.current && !automationDrag.current) {
      committedAutomation.current = stored;
      setAutomationDraft(sectionAutomation ?? null);
    }
  }, [sectionAutomation]);
  const commitAutomation = (next: SectionAutomation) => {
    setAutomationDraft(next);
    const normalized = normalizeSectionAutomation(next, duration);
    committedAutomation.current = JSON.stringify(normalized ?? null);
    onSectionAutomationChange?.(normalized);
  };
  const region = draft ?? {
    sampleStart: sliceDraft && sliceDraft.index === slices?.active ? sliceDraft.time : sampleStart,
    sampleEnd,
  };
  const minimum = Math.min(minimumRegion ?? 1 / (audio?.sampleRate ?? 48000), duration);
  const minView = Math.min(duration, audio ? 24 / audio.sampleRate : duration);
  const viewLength = Math.max(minView, Math.min(duration, view?.length ?? duration));
  const maxViewStart = Math.max(0, duration - viewLength);
  const clampedViewStart = Math.max(0, Math.min(maxViewStart, view?.start ?? 0));
  // Range inputs serialize fractional endpoints with rounded decimal precision.
  const halfFrame = 0.5 / (audio?.sampleRate ?? 48_000);
  const atSourceEnd = maxViewStart - clampedViewStart <= halfFrame;
  const viewStart = atSourceEnd ? maxViewStart : clampedViewStart <= halfFrame ? 0 : clampedViewStart;
  const viewEnd = atSourceEnd ? duration : viewStart + viewLength;
  const zoomed = viewLength < duration;

  // Follow a boundary changed by the trim controls if it leaves the visible range.
  // Manual pan remains independent until the next actual trim change.
  const previousRegion = useRef({ sampleStart, sampleEnd });
  useLayoutEffect(() => {
    const previous = previousRegion.current;
    previousRegion.current = { sampleStart, sampleEnd };
    if (!zoomed || slices || drag.current || readOnly) return;
    const changed = previous.sampleStart !== sampleStart ? sampleStart : previous.sampleEnd !== sampleEnd ? sampleEnd : undefined;
    if (changed === undefined || (changed >= viewStart - halfFrame && changed <= viewEnd + halfFrame)) return;
    const start = Math.max(0, Math.min(maxViewStart, changed < viewStart ? changed : changed - viewLength));
    setView({ start, length: viewLength });
  }, [sampleStart, sampleEnd, zoomed, slices, readOnly, viewStart, viewEnd, halfFrame, maxViewStart, viewLength]);

  // Follow explicit pad selections, leaving manual pans and live trims alone.
  const previousFocus = useRef(focusRegion);
  useLayoutEffect(() => {
    if (previousFocus.current === focusRegion) return;
    previousFocus.current = focusRegion;
    cancelPointer();
    if (!zoomed || !focusRegion) return;
    const margin = Math.max(0, (viewLength - (sampleEnd - sampleStart)) / 2);
    const start = Math.max(0, Math.min(maxViewStart, sampleStart - margin));
    setView((current) => current && { ...current, start });
  }, [focusRegion, sampleStart, sampleEnd, maxViewStart, zoomed, viewLength]);

  const changeZoom = useCallback((factor: number, anchor = 0.5) => {
    setView((previous) => {
      const oldLength = Math.max(minView, Math.min(previous?.length ?? duration, duration));
      const oldStart = Math.min(previous?.start ?? 0, duration - oldLength);
      const length = Math.min(duration, Math.max(minView, oldLength * factor));
      const start = Math.max(0, Math.min(duration - length, oldStart + anchor * (oldLength - length)));
      return length === duration ? null : { start, length };
    });
  }, [duration, minView]);

  // Effective waveform: fade envelope + gate chop, per region/slice.
  // Fade drafts are included so dragging handles/knobs redraws live.
  const envelopes: WaveformEnvelope[] = slices?.fades
    ? slices.ranges.map((range) => ({
        start: sliceDraft?.index === range.index ? sliceDraft.time : range.sampleStart,
        end: range.sampleEnd,
        fades: fadeDraft?.sliceIndex === range.index ? fadeDraft.fades : slices.fades?.[range.index],
        gateLength: slices.gateLengths?.[range.index],
      }))
    : (!slices || slices.active >= 0)
      ? [{ start: region.sampleStart, end: region.sampleEnd,
          fades: fadeDraft && fadeDraft.sliceIndex === undefined ? fadeDraft.fades : fades, gateLength }]
      : [];
  const envelopeKey = JSON.stringify(envelopes);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (overview || !canvas) return;
    const paint = () => drawWaveform(canvas, audio, waveform, viewStart, viewLength, duration, JSON.parse(envelopeKey) as WaveformEnvelope[]);
    let frame = requestAnimationFrame(paint);
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    });
    observer.observe(canvas);
    const stopAppearance = observeWaveformAppearance(canvas, () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    });
    return () => {
      stopAppearance();
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [overview, audio, duration, viewLength, viewStart, waveform, envelopeKey]);

  // Scrolling over a waveform zooms the waveform view around the pointer.
  // The canvas wheel handler ignores .waveform-editor, so no double zoom.
  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    if (!audio || duration <= 0) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = event.currentTarget.getBoundingClientRect();
    const anchor = bounds.width ? Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) : 0.5;
    const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaMode === 2 ? event.deltaY * 400 : event.deltaY;
    changeZoom(Math.exp(delta * 0.0015), anchor);
  }

  useLayoutEffect(() => {
    const marker = playheadRef.current;
    const waveform = waveformRef.current;
    if (overview || !marker || !waveform || duration <= 0) return;
    let width = waveform.clientWidth;
    let previousX: number | undefined;

    const draw = () => {
      const position = readPlayhead() ?? fallbackPlayhead ?? sampleStart;
      const outsideRegion = position !== null && (position < sampleStart || position >= sampleEnd);
      const visiblePosition = paused && outsideRegion ? sampleStart : position;
      const hidden = visiblePosition === null || visiblePosition < viewStart || visiblePosition > viewEnd;
      if (marker.hidden !== hidden) marker.hidden = hidden;
      if (hidden || visiblePosition === null) {
        (readPlayheads?.() ?? []).forEach((headPosition, index) => {
          const headMarker = headRefs.current[index];
          if (!headMarker) return;
          const headHidden = headPosition < viewStart || headPosition > viewEnd;
          if (headMarker.hidden !== headHidden) headMarker.hidden = headHidden;
          if (!headHidden) headMarker.style.transform =
            `translateX(${(headPosition - viewStart) / viewLength * width - 1}px)`;
        });
        return;
      }
      const x = (visiblePosition - viewStart) / viewLength * width;
      if (x !== previousX) marker.style.transform = `translateX(${x - 1}px)`;
      previousX = x;
      (readPlayheads?.() ?? []).forEach((headPosition, index) => {
        const headMarker = headRefs.current[index];
        if (!headMarker) return;
        const headHidden = headPosition < viewStart || headPosition > viewEnd;
        if (headMarker.hidden !== headHidden) headMarker.hidden = headHidden;
        if (!headHidden) headMarker.style.transform =
          `translateX(${(headPosition - viewStart) / viewLength * width - 1}px)`;
      });
    };

    draw();
    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      draw();
    });
    resize.observe(waveform);
    const stop = playing ? watchVisual(waveform, draw) : undefined;
    return () => {
      resize.disconnect();
      stop?.();
    };
  }, [overview, duration, playing, paused, readPlayhead, fallbackPlayhead, readPlayheads, sampleStart, sampleEnd, viewEnd, viewLength, viewStart]);

  function positionAt(clientX: number, snapSourceEdges = false): number {
    const editor = waveformRef.current;
    if (!editor?.offsetWidth || duration <= 0) return 0;
    const bounds = editor.getBoundingClientRect();
    if (!bounds.width) return 0;
    const offset = clientX - bounds.left;
    // Pointer coordinates are scaled by the canvas zoom. Match the handle geometry.
    const snap = snapSourceEdges ? bounds.width * Math.min(sourceEdgeSnapPixels / editor.offsetWidth, 0.25) : 0;
    if (viewStart === 0 && offset <= snap) return 0;
    if (atSourceEnd && bounds.width - offset <= snap) return duration;
    const ratio = Math.min(1, Math.max(0, offset / bounds.width));
    const seconds = viewStart + ratio * viewLength;
    return audio ? Math.min(duration, Math.round(seconds * audio.sampleRate) / audio.sampleRate) : seconds;
  }

  function dragRegionAt(current: DragState, clientX: number): Region {
    const point = positionAt(clientX, true);
    const { kind, anchor, sampleStart, sampleEnd } = current;
    if (kind === "start") return { sampleStart: Math.min(point, sampleEnd - minimum), sampleEnd };
    if (kind === "end") return { sampleStart, sampleEnd: Math.max(point, Math.min(sampleStart + minimum, duration)) };
    const start = Math.min(anchor, point);
    const end = Math.min(duration, Math.max(anchor, point, start + minimum));
    return { sampleStart: Math.min(start, Math.max(0, end - minimum)), sampleEnd: end };
  }

  function clampBeatOrigin(time: number) {
    const lastSample = sampleEnd - 1 / (audio?.sampleRate ?? 1000);
    return Math.max(sampleStart, Math.min(lastSample, time));
  }

  // Alt/Option-drag draws directly on any waveform, rewriting the samples
  // under the stroke. Plain drag keeps region select / slice / fade work.
  function drawPointAt(event: PointerEvent<HTMLDivElement>) {
    const bounds = waveformRef.current?.getBoundingClientRect();
    const value = bounds?.height ? Math.max(-1, Math.min(1, 1 - 2 * (event.clientY - bounds.top) / bounds.height)) : 0;
    return { time: positionAt(event.clientX), value };
  }
  function handleDrawPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.altKey || event.button !== 0 || !onDrawAudio || readOnly || duration <= 0) return;
    event.preventDefault();
    event.stopPropagation();
    const point = drawPointAt(event);
    drawDrag.current = { pointer: event.pointerId, points: [point] };
    setDrawDraft([point]);
    waveformRef.current?.setPointerCapture(event.pointerId);
  }

  // Tape scrubbing: Scrub toggle turns plain drag into tape scrub
  // (Shift-drag is canvas multi-select, so it cannot be the gesture).
  // Region selection is untouched; audio plays through the card input
  // so level/pan/effects/mute all apply.
  function scrubAt(event: PointerEvent<HTMLDivElement>, begin = false) {
    if (!audio) return;
    const position = positionAt(event.clientX);
    const now = performance.now();
    const dragState = scrubDrag.current;
    if (!dragState) return;
    const dt = (now - dragState.lastTime) / 1000;
    if (dt >= 0.008) {
      const instant = (position - dragState.lastPos) / dt;
      dragState.velocity = begin ? instant : dragState.velocity * 0.55 + instant * 0.45;
      dragState.lastPos = position;
      dragState.lastTime = now;
    }
    setScrubPos(position);
    scrubber.current?.move(audio, position, dragState.velocity);
  }
  function beginScrub(event: PointerEvent<HTMLDivElement>) {
    if (!audio || !scrubCardId) return false;
    void Tone.start();
    if (!scrubber.current) {
      const context = Tone.getContext().rawContext as BaseAudioContext;
      const input = getCardInput(scrubCardId, true);
      // Tone's rawContext nodes are standardized-audio-context wrappers,
      // so instanceof AudioNode is false for them; check connect instead.
      const destination = input && typeof (input as AudioNode).connect === "function"
        ? input as AudioNode : context.destination;
      scrubber.current = createScrubber(context, destination);
    }
    scrubDrag.current = { pointer: event.pointerId, lastPos: positionAt(event.clientX), lastTime: performance.now(), velocity: 0 };
    waveformRef.current?.setPointerCapture(event.pointerId);
    event.preventDefault();
    return true;
  }
  function endScrub() {
    if (!scrubDrag.current) return;
    scrubDrag.current = null;
    scrubber.current?.stop();
    setScrubPos(null);
  }


  // Section automation: while the lanes are open, dragging on the
  // waveform moves/resizes/creates the automation section instead of
  // changing the playback region. Points travel with the section.
  function beginAutomationDrag(event: PointerEvent<HTMLDivElement>) {
    if (!automationOpen || !onSectionAutomationChange || slices || readOnly || duration <= 0) return false;
    if ((event.target as Element).closest("button")) return false;
    const time = positionAt(event.clientX);
    const edge = viewLength * 0.025;
    const kind = Math.abs(time - automation.start) <= edge ? "start"
      : Math.abs(time - automation.end) <= edge ? "end"
      : time > automation.start && time < automation.end ? "move" : "create";
    automationDrag.current = { kind, pointer: event.pointerId, anchor: time, original: automation };
    if (kind === "create") {
      setAutomationDraft({ ...automation, start: time, end: Math.min(duration, time + Math.min(0.01, duration)) });
    }
    waveformRef.current?.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
    return true;
  }
  function automationAt(event: PointerEvent<HTMLElement>): SectionAutomation | null {
    const dragState = automationDrag.current;
    if (!dragState) return null;
    const { kind, anchor, original } = dragState;
    if (kind === "level" || kind === "pitch") return null;
    const time = positionAt(event.clientX);
    if (kind === "move") return moveSectionAutomation(original, original.start + time - anchor, duration);
    if (kind === "start" || kind === "end") return resizeSectionAutomation(original, kind, time, duration);
    const start = Math.min(anchor, time);
    const end = Math.max(anchor, time, start + Math.min(0.01, duration));
    return { ...original, start, end: Math.min(duration, end) };
  }
  function laneAutomationAt(event: PointerEvent<HTMLElement>, kind: "level" | "pitch"): SectionAutomation {
    const bounds = event.currentTarget.getBoundingClientRect();
    const time = positionAt(event.clientX);
    const x = Math.max(0, Math.min(1, (time - automation.start) / (automation.end - automation.start)));
    const range = kind === "level" ? sectionLevelRange : sectionPitchRange;
    const ratio = bounds.height ? Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)) : 0.5;
    const raw = range.max - ratio * (range.max - range.min);
    const value = kind === "pitch" ? Math.round(raw) : Math.round(raw * 2) / 2;
    return { ...automation, [kind]: setSectionAutomationPoint(automation[kind], x, value, range) };
  }
  function beginLaneDrag(event: PointerEvent<HTMLDivElement>, kind: "level" | "pitch") {
    if (event.button !== 0 || readOnly) return;
    const time = positionAt(event.clientX);
    if (time < automation.start || time > automation.end) return;
    automationDrag.current = { kind, pointer: event.pointerId, anchor: time, original: automation };
    setAutomationDraft(laneAutomationAt(event, kind));
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (beatDrag.current || fadeDrag.current) return;
    if (event.button === 1) {
      event.preventDefault();
      event.stopPropagation();
      if (!zoomed || drag.current || sliceDrag.current || panDrag.current) return;
      const { width } = event.currentTarget.getBoundingClientRect();
      if (!width) return;
      panDrag.current = { pointer: event.pointerId, x: event.clientX, start: viewStart, secondsPerPixel: viewLength / width };
      event.currentTarget.setPointerCapture(event.pointerId);
      setPanning(true);
      return;
    }
    if (panDrag.current || drag.current) return;
    if (event.button !== 0 || duration <= 0) return;
    if ((event.target as Element).closest(".waveform-region-grip")) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-edge]");
    if (scrubMode && !target && beginScrub(event)) return;
    if (beginAutomationDrag(event)) return;
    if (readOnly) return;
    if (slices && target?.dataset.edge === "start" && slices.active >= 0) {
      const range = slices.ranges.find((entry) => entry.index === slices.active);
      if (!range) return;
      sliceDrag.current = { index: slices.active, pointer: event.pointerId, time: range.sampleStart, moved: false };
      waveformRef.current?.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    if (slices && !target) {
      const time = positionAt(event.clientX);
      const contains = ({ sampleStart, sampleEnd }: Region) => sampleStart <= time && time < sampleEnd;
      const slice = slices.ranges.find((range) => range.index === slices.active && contains(range)) ?? slices.ranges.find(contains);
      if (slice) slices.onSelect(slice.index);
      return;
    }
    const kind = target?.dataset.edge === "start"
      ? "start"
      : target?.dataset.edge === "end"
        ? "end"
        : "select";
    const current: DragState = {
      kind, pointer: event.pointerId, clientX: event.clientX,
      anchor: positionAt(event.clientX, true), sampleStart, sampleEnd,
    };
    drag.current = current;
    if (kind === "select") setDraft(dragRegionAt(current, event.clientX));
    waveformRef.current?.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (automationDrag.current?.pointer === event.pointerId
      && automationDrag.current.kind !== "level" && automationDrag.current.kind !== "pitch") {
      const next = automationAt(event);
      if (next) setAutomationDraft(next);
      return;
    }
    if (scrubDrag.current?.pointer === event.pointerId) { scrubAt(event); return; }
    const drawing = drawDrag.current;
    if (drawing?.pointer === event.pointerId) {
      drawing.points.push(drawPointAt(event));
      setDrawDraft([...drawing.points]);
      return;
    }
    const fade = fadeDrag.current;
    if (fade?.pointer === event.pointerId) {
      setFadeDraft({ sliceIndex: fade.ctx.sliceIndex, fades: dragFadeAt(fade, event.clientX, event.clientY) });
      return;
    }
    const beat = beatDrag.current;
    if (beat?.pointer === event.pointerId) {
      setBeatDraft(clampBeatOrigin(positionAt(beat.anchorX + event.clientX - beat.clientX)));
      return;
    }
    const pan = panDrag.current;
    if (pan?.pointer === event.pointerId) {
      const start = pan.start - (event.clientX - pan.x) * pan.secondsPerPixel;
      setView({ length: viewLength, start: Math.max(0, Math.min(duration - viewLength, start)) });
      return;
    }
    const marker = sliceDrag.current;
    if (marker && marker.pointer === event.pointerId && slices) {
      marker.time = slices.clamp(marker.index, positionAt(event.clientX));
      marker.moved = true;
      setSliceDraft({ index: marker.index, time: marker.time });
      return;
    }
    const current = drag.current;
    if (current?.pointer === event.pointerId) setDraft(dragRegionAt(current, event.clientX));
  }

  function finishPointer(event: PointerEvent<HTMLDivElement>) {
    if (automationDrag.current?.pointer === event.pointerId
      && automationDrag.current.kind !== "level" && automationDrag.current.kind !== "pitch") {
      const next = automationAt(event);
      automationDrag.current = null;
      if (next) commitAutomation(next);
      return;
    }
    if (scrubDrag.current?.pointer === event.pointerId) { scrubAt(event); endScrub(); return; }
    const drawing = drawDrag.current;
    if (drawing?.pointer === event.pointerId) {
      drawDrag.current = null;
      setDrawDraft(null);
      drawing.points.push(drawPointAt(event));
      onDrawAudio?.(drawing.points);
      return;
    }
    const fade = fadeDrag.current;
    if (fade?.pointer === event.pointerId) {
      fadeDrag.current = null;
      setFadeDraft(null);
      if (fade.curve ? fade.curve.y !== event.clientY : fade.x !== event.clientX) fade.ctx.commit(dragFadeAt(fade, event.clientX, event.clientY));
      return;
    }
    const beat = beatDrag.current;
    if (beat?.pointer === event.pointerId) {
      beatDrag.current = null;
      setBeatDraft(null);
      if (beat.clientX !== event.clientX) beatOrigin?.onMove(clampBeatOrigin(positionAt(beat.anchorX + event.clientX - beat.clientX)));
      return;
    }
    if (panDrag.current?.pointer === event.pointerId) {
      panDrag.current = null;
      setPanning(false);
      return;
    }
    if (sliceDrag.current?.pointer === event.pointerId) {
      const { index, time, moved } = sliceDrag.current;
      sliceDrag.current = null;
      setSliceDraft(null);
      if (moved) slices?.onMove(index, time);
      return;
    }
    const current = drag.current;
    if (current?.pointer !== event.pointerId) return;
    if (current.kind === "select" || current.clientX !== event.clientX) onRegionChange(dragRegionAt(current, event.clientX));
    drag.current = null;
    setDraft(null);
    if (waveformRef.current?.hasPointerCapture(event.pointerId)) {
      waveformRef.current.releasePointerCapture(event.pointerId);
    }
  }

  function cancelPointer() {
    automationDrag.current = null;
    endScrub();
    drawDrag.current = null;
    setDrawDraft(null);
    fadeDrag.current = null;
    setFadeDraft(null);
    beatDrag.current = null;
    setBeatDraft(null);
    panDrag.current = null;
    setPanning(false);
    sliceDrag.current = null;
    setSliceDraft(null);
    drag.current = null;
    setDraft(null);
  }

  const percent = (seconds: number) => ((seconds - viewStart) / viewLength) * 100;
  const length = region.sampleEnd - region.sampleStart;
  const fitted = fitSampleFades(fades ?? {}, length);
  const activeDraft = fadeDraft && (slices ? fadeDraft.sliceIndex === slices.active : fadeDraft.sliceIndex === undefined)
    ? fadeDraft.fades : null;
  const { fadeIn, fadeOut } = activeDraft ? fitSampleFades(activeDraft, length) : fitted;
  const startPercent = Math.max(0, Math.min(100, percent(region.sampleStart)));
  const endPercent = Math.max(0, Math.min(100, percent(region.sampleEnd)));
  const timeLabel = (seconds: number) => `${seconds.toFixed(viewLength < 0.01 ? 5 : viewLength < 1 ? 3 : 2)}s`;
  const hasSelection = !slices || slices.active >= 0;
  const activity = activeSlices ?? (active ? [{ sampleStart, sampleEnd, index: undefined }] : []);
  const beatTime = beatDraft ?? beatOrigin?.time;

  function fadeContext(start: number, end: number, base: SampleFades | undefined,
    commit: (fades: SampleFades) => void, sliceIndex?: number): FadeContext {
    const draft = fadeDraft && fadeDraft.sliceIndex === sliceIndex ? fadeDraft.fades : null;
    return { start, end, base: base ?? {}, sliceIndex, commit,
      fitted: fitSampleFades(draft ?? base ?? {}, Math.max(0, end - start)) };
  }
  const activeContext = () => fadeContext(region.sampleStart, region.sampleEnd, fades,
    (next) => onFadesChange?.(next), slices ? slices.active : undefined);

  function changeFade(ctx: FadeContext, side: FadeSide, value: number): SampleFades {
    const other = side === "fadeIn" ? "fadeOut" : "fadeIn";
    const seconds = Math.max(0, Math.min(ctx.end - ctx.start - ctx.fitted[other], value));
    return { ...ctx.base, [side]: seconds || undefined, [other]: ctx.fitted[other] || undefined };
  }

  const curveKey = (side: FadeSide) => side === "fadeIn" ? "fadeInCurve" : "fadeOutCurve";
  const visibleCurve = (ctx: FadeContext, side: FadeSide) => (fadeDrag.current?.curve
    && fadeDrag.current.side === side && fadeDrag.current.ctx.sliceIndex === ctx.sliceIndex && fadeDraft
    ? fadeDraft.fades[curveKey(side)] : ctx.base[curveKey(side)]) ?? "smooth";
  const curveOrder: FadeCurve[] = ["slow", "linear", "smooth", "fast"];
  const bend = (curve: FadeCurve) => typeof curve === "number" ? curve : (fadeGain(0.5, curve) - 0.5) / 0.46875;
  const curveText = (curve: FadeCurve) => typeof curve === "number" ? Math.round(curve * 100) + "%" : curve;

  function dragFadeAt({ side, x, secondsPerPixel, curve, ctx }: FadeDrag, clientX: number, clientY: number): SampleFades {
    if (curve) {
      const amount = bend(curve.initial) + (curve.y - clientY) / (curve.height * 0.46875);
      const next = clientY === curve.y ? curve.initial : Math.max(-1, Math.min(1, amount));
      return { ...ctx.base, fadeIn: ctx.fitted.fadeIn || undefined, fadeOut: ctx.fitted.fadeOut || undefined,
        [curveKey(side)]: next === "smooth" ? undefined : next };
    }
    const seconds = ctx.fitted[side] + (clientX - x) * secondsPerPixel;
    const rate = audio?.sampleRate ?? 48000;
    return changeFade(ctx, side, Math.round(seconds * rate) / rate);
  }

  function cycleFadeCurve(ctx: FadeContext, side: FadeSide) {
    const key = curveKey(side);
    const current = ctx.base[key] ?? "smooth";
    const next = fadeCurves[((typeof current === "number" ? -1 : fadeCurves.indexOf(current)) + 1) % fadeCurves.length];
    ctx.commit({ ...ctx.base, [key]: next === "smooth" ? undefined : next });
  }

  function beginFadeDrag(event: PointerEvent<HTMLElement>, ctx: FadeContext, side: FadeSide) {
    const width = waveformRef.current?.getBoundingClientRect().width;
    if (!width || drag.current || panDrag.current || sliceDrag.current || beatDrag.current || fadeDrag.current) return false;
    fadeDrag.current = { pointer: event.pointerId, side, x: event.clientX, ctx,
      secondsPerPixel: viewLength / width * (event.ctrlKey ? 0.1 : 1) * (side === "fadeIn" ? 1 : -1) };
    // Capture on the grabbed element so click/double-click still target it;
    // move/up bubble to the waveform handlers.
    event.currentTarget.setPointerCapture(event.pointerId);
    return true;
  }

  // D4: wide invisible strip along the top of the region/slice. Dragging
  // anywhere in it moves that slice's nearest fade; the line and curve
  // circle stay as the visual. Slice flags (z-index above) still drag
  // slice points, curve circles still shape curves.
  function fadeStrip(ctx: FadeContext, label: string) {
    if (readOnly) return null;
    const left = Math.max(0, percent(ctx.start));
    const right = Math.min(100, percent(ctx.end));
    if (right <= left) return null;
    return <div key={`strip-${ctx.sliceIndex ?? "region"}`} className="waveform-fade-strip" aria-hidden="true"
      data-inactive={ctx.sliceIndex !== undefined && ctx.sliceIndex !== slices?.active || undefined}
      data-fade-strip={ctx.sliceIndex === undefined ? "region" : ctx.sliceIndex + 1} title={label}
      style={{ left: `${left}%`, width: `${right - left}%` }}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        const time = positionAt(event.clientX);
        const inPoint = ctx.start + ctx.fitted.fadeIn;
        const outPoint = ctx.end - ctx.fitted.fadeOut;
        const side: FadeSide = Math.abs(time - inPoint) <= Math.abs(time - outPoint) ? "fadeIn" : "fadeOut";
        if (ctx.sliceIndex !== undefined) slices?.onSelect(ctx.sliceIndex);
        if (beginFadeDrag(event, ctx, side)) event.preventDefault();
      }} />;
  }

  function fadeHandle(side: FadeSide) {
    if (!hasSelection || !onFadesChange || readOnly) return null;
    const ctx = activeContext();
    const incoming = side === "fadeIn";
    const seconds = incoming ? fadeIn : fadeOut;
    const time = incoming ? region.sampleStart + seconds : region.sampleEnd - seconds;
    if (time < viewStart - halfFrame || time > viewEnd + halfFrame) return null;
    const name = incoming ? "Fade in" : "Fade out";
    // Leave separate hit targets even where the two ramps meet.
    const middle = percent((region.sampleStart + fadeIn + region.sampleEnd - fadeOut) / 2);
    const grip = slices ? 12 : 18;
    const split = `clamp(${grip}px, ${middle}%, calc(100% - ${grip}px))`;
    const left = incoming ? `clamp(1px, ${percent(time)}%, calc(${split} - ${grip}px))`
      : `clamp(calc(${split} + ${grip}px), ${percent(time)}%, calc(100% - 1px))`;
    return <button type="button" className={`waveform-fade-handle nodrag nopan ${incoming ? "in" : "out"}${beatOrigin ? " below-beat" : ""}`}
      aria-label={`${name} handle`} style={{ left }}
      onPointerEnter={() => setFadeHint(name + "  ↔  Length · Ctrl for fine control")}
      onPointerLeave={() => setFadeHint("")}
      title={name + " · Drag sideways for length · Ctrl for fine control · Double-click to reset"}
      data-fade-curve={(incoming ? fades?.fadeInCurve : fades?.fadeOutCurve) ?? "smooth"}
      onContextMenu={event => { event.preventDefault(); event.stopPropagation(); cycleFadeCurve(ctx, side); }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        if (event.shiftKey) { event.preventDefault(); cycleFadeCurve(ctx, side); return; }
        event.currentTarget.focus({ preventScroll: true });
        if (beginFadeDrag(event, ctx, side)) event.preventDefault();
      }}
      onDoubleClick={(event) => { event.stopPropagation(); ctx.commit(changeFade(ctx, side, 0)); }}
      onKeyDown={(event) => {
        if (event.key.toLowerCase() === "c") { event.preventDefault(); event.stopPropagation(); cycleFadeCurve(ctx, side); return; }
        if (!["ArrowLeft", "ArrowRight", "Home", "0", "Escape"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") return cancelPointer();
        const direction = (event.key === "ArrowRight") === incoming ? 1 : -1;
        const next = event.key === "Home" || event.key === "0" ? 0 : seconds + direction * (event.ctrlKey ? 0.001 : 0.005);
        ctx.commit(changeFade(ctx, side, next));
      }} />;
  }

  function curveHandle(ctx: FadeContext, side: FadeSide) {
    if (readOnly) return null;
    const incoming = side === "fadeIn";
    const seconds = ctx.fitted[side];
    if (seconds <= 0 || seconds / viewLength < 0.032) return null;
    const time = incoming ? ctx.start + seconds / 2 : ctx.end - seconds / 2;
    if (time < viewStart || time > viewEnd) return null;
    const curve = visibleCurve(ctx, side);
    const name = incoming ? "Fade in" : "Fade out";
    const label = ctx.sliceIndex === undefined || ctx.sliceIndex === slices?.active
      ? `${name} curve handle` : `Slice ${ctx.sliceIndex + 1} ${name.toLowerCase()} curve handle`;
    const reset = () => ctx.commit({ ...ctx.base, [curveKey(side)]: undefined });
    return <button key={`curve-${ctx.sliceIndex ?? "region"}-${side}`} type="button" className="waveform-curve-handle nodrag nopan" aria-label={label}
      aria-description={`${curveText(curve)}. Drag vertically to shape the fade; double-click to reset.`}
      onPointerEnter={() => setFadeHint(name + "  ↕  Curve · Double-click to reset")}
      onPointerLeave={() => setFadeHint("")}
      title={`${name} curve · ${curveText(curve)} · Drag up/down; double-click to reset`}
      data-fade-curve={curve} style={{ left: `clamp(7px, ${percent(time)}%, calc(100% - 7px))`,
        top: `clamp(5px, ${100 * (1 - fadeGain(0.5, curve))}%, calc(100% - 5px))` }}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.preventDefault(); event.stopPropagation();
        const height = waveformRef.current?.getBoundingClientRect().height;
        if (!height || drag.current || panDrag.current || sliceDrag.current || beatDrag.current || fadeDrag.current) return;
        if (ctx.sliceIndex !== undefined) slices?.onSelect(ctx.sliceIndex);
        fadeDrag.current = { pointer: event.pointerId, side, x: event.clientX, secondsPerPixel: 0, ctx,
          curve: { y: event.clientY, height, initial: curve } };
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onDoubleClick={event => { event.stopPropagation(); reset(); }}
      onKeyDown={event => {
        if (!["ArrowUp", "ArrowDown", "Home", "0", "Escape"].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        if (event.key === "Escape") return cancelPointer();
        if (event.key === "Home" || event.key === "0") return reset();
        const direction = event.key === "ArrowUp" ? 1 : -1;
        const next = event.ctrlKey || typeof curve === "number"
          ? Math.max(-1, Math.min(1, bend(curve) + direction * (event.ctrlKey ? 0.01 : 0.05)))
          : curveOrder[Math.max(0, Math.min(curveOrder.length - 1, curveOrder.indexOf(curve) + direction))];
        ctx.commit({ ...ctx.base, [curveKey(side)]: next === "smooth" ? undefined : next });
      }} />;
  }

  function fadeLine(ctx: FadeContext, side: FadeSide) {
    const incoming = side === "fadeIn";
    const seconds = ctx.fitted[side];
    if (seconds <= 0) return null;
    const curve = visibleCurve(ctx, side);
    const points = Array.from({ length: 41 }, (_, i) => {
      const x = i / 40;
      return `${x * 100},${100 * (1 - fadeGain(incoming ? x : 1 - x, curve))}`;
    }).join(" ");
    return <svg key={`line-${ctx.sliceIndex ?? "region"}-${side}`} className={`waveform-fade-line ${incoming ? "in" : "out"}`} aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"
      style={{ left: `${percent(incoming ? ctx.start : ctx.end - seconds)}%`, width: `${100 * seconds / viewLength}%` }}>
      <polygon points={`0,100 ${points} 100,100`} fill="currentColor" opacity=".16" stroke="none" />
      <polyline points={points} fill="none" vectorEffect="non-scaling-stroke" />
    </svg>;
  }

  // Every slice shows its own fade line/circle/strip when slice fades are
  // provided; otherwise the single active region does.
  const fadeContexts: FadeContext[] = slices?.fades && slices.onFadesChange
    ? slices.ranges.map((range) => fadeContext(
        sliceDraft?.index === range.index ? sliceDraft.time : range.sampleStart,
        range.sampleEnd, slices.fades?.[range.index],
        (next) => slices.onFadesChange?.(range.index, next), range.index))
    : hasSelection && onFadesChange ? [activeContext()] : [];

  function boundary(edge: "start" | "end", position: number, label: string, sliceEnd = false) {
    return <>
      <div className={`waveform-boundary ${edge}`} aria-hidden="true"
        style={{ left: `clamp(0px, calc(${position}% - 1px), calc(100% - 2px))` }} />
      <button type="button" className={`waveform-handle nodrag nopan ${edge}`} data-edge={edge}
        style={{ left: `clamp(8px, ${position}%, calc(100% - 8px))` }}
        aria-label={label} title={sliceEnd ? "Drag to trim just this pad" : undefined} tabIndex={-1} />
    </>;
  }

  return (
    <div className="waveform-panel nodrag nopan">
      <div
        ref={waveformRef}
        className={`waveform-editor nowheel${expanded ? " waveform-expanded" : ""}${slices ? " slice-editor" : ""}`}
        role="group"
        aria-label={regionLabel ?? (slices ? "Drum slices" : "Sample playback region. Drag across the waveform to select a region, or drag either boundary.")}
        aria-description={[slices?.onInsert ? "Double-click to add a slice." : "", onDrawAudio && !readOnly ? "Alt-drag to draw on the waveform." : "", scrubCardId ? "Turn on Scrub and drag to hear the waveform like tape." : "", "Scroll to zoom the waveform."].filter(Boolean).join(" ") || undefined}
        onDoubleClick={slices?.onInsert ? (event) => slices.onInsert?.(positionAt(event.clientX)) : undefined}
        data-panning={panning || undefined}
        data-scrubbing={scrubPos !== null || undefined}
        data-playing={activity.length > 0 || undefined}
        data-waveform-envelope={envelopeKey}
        onWheel={handleWheel}
        onPointerDownCapture={handleDrawPointerDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={cancelPointer}
        onLostPointerCapture={cancelPointer}
      >
        <canvas ref={canvasRef} className="waveform-samples" aria-hidden="true" />
        {drawDraft && drawDraft.length > 1 && <svg className="waveform-draw-stroke" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polyline points={drawDraft.map((point) => `${percent(point.time)},${50 - point.value * 50}`).join(" ")}
            fill="none" vectorEffect="non-scaling-stroke" />
        </svg>}
        {hasSelection && <>
          <div className="waveform-outside left" style={{ width: `${startPercent}%` }} />
          <div className="waveform-selection"
            style={{ left: `${startPercent}%`, width: `${Math.max(0, endPercent - startPercent)}%` }} />
          <div className="waveform-outside right" style={{ left: `${endPercent}%` }} />
        </>}

        {automationOpen && onSectionAutomationChange && !slices && (() => {
          const left = Math.max(0, percent(automation.start));
          const right = Math.min(100, percent(automation.end));
          if (right <= left) return null;
          const preview = (points: SectionAutomationPoint[], range: { min: number; max: number }) =>
            points.map((point) => {
              const time = automation.start + point.x * (automation.end - automation.start);
              const y = 100 - (point.value - range.min) / (range.max - range.min) * 100;
              return `${percent(time)},${y}`;
            }).join(" ");
          return <>
            <div className="waveform-automation-section" aria-hidden="true" data-automation-section
              style={{ left: `${left}%`, width: `${right - left}%` }}>
              <span>Section</span>
            </div>
            <svg className="waveform-automation-preview" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
              <polyline className="level" points={preview(automation.level, sectionLevelRange)} fill="none" vectorEffect="non-scaling-stroke" />
              <polyline className="pitch" points={preview(automation.pitch, sectionPitchRange)} fill="none" vectorEffect="non-scaling-stroke" />
            </svg>
          </>;
        })()}
        {activity.map(({ index, sampleStart, sampleEnd }) => {
          const left = Math.max(0, percent(sampleStart));
          const right = Math.min(100, percent(sampleEnd));
          if (right <= left) return null;
          return <div key={index ?? "region"} className="waveform-activity" aria-hidden="true"
            data-playing-slice={index === undefined ? undefined : index + 1} style={{ left: `${left}%`, width: `${right - left}%` }} />;
        })}
        {envelopes.map((envelope, index) => {
          const gate = envelope.gateLength ?? 100;
          if (gate >= 100) return null;
          const gateTime = envelope.start + (envelope.end - envelope.start) * gate / 100;
          if (gateTime < viewStart || gateTime > viewEnd) return null;
          return <div key={`gate-${index}`} className="waveform-gate-line" aria-hidden="true"
            data-gate-percent={gate} style={{ left: `${percent(gateTime)}%` }} />;
        })}
        {hasSelection && onDragRegion && !draft && !sliceDraft && endPercent > startPercent && <span
          className="waveform-region-grip" draggable aria-label={slices ? "Drag selected slice" : "Drag selected audio"}
          title="Drag this selected audio to another card, pad, reverb impulse, or the canvas"
          onMouseDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}
          style={{ left: `${startPercent}%`, width: `${endPercent - startPercent}%` }}
          onDragStart={(event) => { event.stopPropagation(); onDragRegion(event.dataTransfer); }} />}
        {playheads?.map((head, index) => {
          const left = Math.max(0, percent(head.start * duration));
          const right = Math.min(100, percent(head.end * duration));
          if (right <= left) return null;
          return <div key={index} className="waveform-head-band" aria-hidden="true"
            data-playhead-band={index + 2}
            style={{ left: `${left}%`, width: `${right - left}%`,
              background: playheadColors[index], borderColor: playheadColors[index] }} />;
        })}
        {duration > 0 && <div ref={playheadRef} className="waveform-playhead" data-playhead-line aria-hidden="true" />}
        {(playing || paused) && playheads?.map((_, index) =>
          <div key={index} ref={(el) => { headRefs.current[index] = el; }}
            className="waveform-playhead waveform-head-marker" aria-hidden="true"
            data-playhead-marker={index + 2} style={{ background: playheadColors[index] }} />)}
        {beatGrid && beatGrid.bpm > 0 && (() => {
          const step = 60 / beatGrid.bpm;
          const first = Math.ceil((region.sampleStart - beatGrid.origin) / step - 1e-9);
          const count = Math.floor((region.sampleEnd - beatGrid.origin) / step + 1e-9) - first + 1;
          if (!(count > 1) || count > 129) return null;
          return Array.from({ length: count }, (_, i) => {
            const beat = first + i;
            const time = beatGrid.origin + beat * step;
            if (time < viewStart || time > viewEnd) return null;
            return <div key={`beat-${beat}`} aria-hidden="true" data-beat-tick={beat}
              className={`beat-tick${beat % 4 === 0 ? " beat-tick-bar" : ""}`}
              style={{ left: `${percent(time)}%` }} />;
          });
        })()}
        {beatOrigin && beatTime !== undefined && beatTime >= viewStart && beatTime <= viewEnd &&
          <div className="beat-origin-line" aria-hidden="true" data-beat-origin={beatTime}
            style={{ left: `${percent(beatTime)}%` }} />}
        {slices?.ranges.map(({ index, sampleStart: start }) => {
          const time = sliceDraft?.index === index ? sliceDraft.time : start;
          if (time < viewStart || time > viewEnd) return null;
          return <div key={index} className="slice-marker-group">
            <div className={`slice-marker-line${index === slices.active ? " active" : ""}`} aria-hidden="true"
              data-slice-marker-line={index + 1} style={{ left: `clamp(0px, ${percent(time)}%, calc(100% - 1px))` }} />
            <button type="button" className={`slice-marker nodrag nopan${index === slices.active ? " active" : ""}${time === viewStart ? " at-start" : time === viewEnd ? " at-end" : ""}`}
            aria-label={`Slice ${index + 1} marker`} title={`Pad ${index + 1} start · ${start.toFixed(3)}s · Drag to trim`}
            style={{ left: `${percent(time)}%` }}
            aria-pressed={index === slices.active}
            onDoubleClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              slices.onSelect(index);
              sliceDrag.current = { index, pointer: event.pointerId, time: start, moved: false };
              waveformRef.current?.setPointerCapture(event.pointerId);
              event.preventDefault();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                slices.onSelect(index);
                return;
              }
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              event.stopPropagation();
              slices.onSelect(index);
              const step = event.shiftKey ? 0.01 : 0.001;
              slices.onMove(index, slices.clamp(index, start + (event.key === "ArrowLeft" ? -step : step)));
            }}></button></div>;
        })}
        {hasSelection && !readOnly && region.sampleStart >= viewStart - halfFrame && region.sampleStart <= viewEnd + halfFrame
          && boundary("start", startPercent, slices ? "Drag slice start" : "Drag sample start", Boolean(slices))}
        {hasSelection && !readOnly && region.sampleEnd >= viewStart - halfFrame && region.sampleEnd <= viewEnd + halfFrame
          && boundary("end", endPercent, slices ? "Drag slice end" : "Drag sample end", Boolean(slices))}
        {scrubPos !== null && <div className="waveform-scrub-line" aria-hidden="true" data-scrub-position={scrubPos}
          style={{ left: `${percent(scrubPos)}%` }} />}
        {scrubPos !== null && <span className="fade-readout">Scrub · {timeLabel(scrubPos)}</span>}
        {fadeContexts.flatMap((ctx) => [fadeLine(ctx, "fadeIn"), fadeLine(ctx, "fadeOut")])}
        {fadeContexts.map((ctx) => fadeStrip(ctx, ctx.sliceIndex === undefined
          ? "Drag along the top to set the nearest fade"
          : `Drag along the top of slice ${ctx.sliceIndex + 1} to set its nearest fade`))}
        {fadeHandle("fadeIn")}{fadeHandle("fadeOut")}
        {fadeHint && !fadeDraft && <span className="fade-readout" aria-hidden="true">{fadeHint}</span>}
        {fadeDraft && fadeDrag.current && <span className="fade-readout">
          {fadeDrag.current.side === "fadeIn" ? "In" : "Out"} · {fadeDrag.current.curve
            ? curveText(fadeDraft.fades[curveKey(fadeDrag.current.side)] ?? "smooth")
            : ((fadeDraft.fades[fadeDrag.current.side] ?? 0) * 1000).toFixed(1) + " ms"}
        </span>}
        {fadeContexts.flatMap((ctx) => [curveHandle(ctx, "fadeIn"), curveHandle(ctx, "fadeOut")])}
      </div>

      {automationOpen && onSectionAutomationChange && !slices && (
        <div className="section-automation nodrag nopan nowheel" role="group" aria-label="Section automation">
          <div className="section-automation-head">
            <span>Section {timeLabel(automation.start)}–{timeLabel(automation.end)}</span>
            <span className="section-automation-hint">Drag section on waveform to move · edges resize · click lanes for points</span>
            <button type="button" onClick={() => {
              setAutomationDraft(defaultSectionAutomation(sampleStart, sampleEnd, duration));
              committedAutomation.current = "null";
              onSectionAutomationChange(undefined);
            }}>Clear</button>
          </div>
          {(["level", "pitch"] as const).map((kind) => {
            const range = kind === "level" ? sectionLevelRange : sectionPitchRange;
            const points = automation[kind];
            const flat = points.every((point) => point.value === points[0].value) ? points[0].value : undefined;
            const label = kind === "level" ? "Level" : "Pitch";
            const unit = kind === "level" ? "dB" : "st";
            const line = points.map((point) => {
              const time = automation.start + point.x * (automation.end - automation.start);
              const y = 100 - (point.value - range.min) / (range.max - range.min) * 100;
              return `${percent(time)},${y}`;
            }).join(" ");
            const zeroY = 100 - (0 - range.min) / (range.max - range.min) * 100;
            return <div key={kind} className="section-automation-row">
              <span className="section-automation-label">{label}</span>
              <div className={`section-automation-lane ${kind}`} role="group"
                aria-label={`${label} automation lane`}
                title={`${label}: click or drag inside the section to set points`}
                onPointerDown={(event) => beginLaneDrag(event, kind)}
                onPointerMove={(event) => {
                  if (automationDrag.current?.pointer === event.pointerId && automationDrag.current.kind === kind) {
                    setAutomationDraft(laneAutomationAt(event, kind));
                  }
                }}
                onPointerUp={(event) => {
                  if (automationDrag.current?.pointer !== event.pointerId) return;
                  automationDrag.current = null;
                  commitAutomation(laneAutomationAt(event, kind));
                }}
                onPointerCancel={() => { automationDrag.current = null; }}>
                <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <line className="zero" x1="0" x2="100" y1={zeroY} y2={zeroY} vectorEffect="non-scaling-stroke" />
                  <polyline points={line} fill="none" vectorEffect="non-scaling-stroke" />
                </svg>
                <div className="section-automation-band" aria-hidden="true"
                  style={{ left: `${Math.max(0, percent(automation.start))}%`,
                    width: `${Math.max(0, Math.min(100, percent(automation.end)) - Math.max(0, percent(automation.start)))}%` }} />
                {points.map((point, index) => {
                  const time = automation.start + point.x * (automation.end - automation.start);
                  const top = 100 - (point.value - range.min) / (range.max - range.min) * 100;
                  return <button key={index} type="button" className="section-automation-point"
                    aria-label={`${label} point ${index + 1}: ${point.value} ${unit}`}
                    title={`${label} ${point.value} ${unit} · Arrow keys adjust${index > 0 && index < points.length - 1 ? " · Delete removes" : ""}`}
                    style={{ left: `${percent(time)}%`, top: `${top}%` }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onKeyDown={(event) => {
                      const step = kind === "pitch" ? 1 : 0.5;
                      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                        event.preventDefault(); event.stopPropagation();
                        const value = Math.max(range.min, Math.min(range.max,
                          point.value + (event.key === "ArrowUp" ? step : -step)));
                        commitAutomation({ ...automation, [kind]: points.map((entry, i) =>
                          i === index ? { ...entry, value } : entry) });
                      } else if ((event.key === "Delete" || event.key === "Backspace")
                        && index > 0 && index < points.length - 1) {
                        event.preventDefault(); event.stopPropagation();
                        commitAutomation({ ...automation, [kind]: points.filter((_, i) => i !== index) });
                      }
                    }} />;
                })}
              </div>
              <input type="range" aria-label={`Section ${label.toLowerCase()}`}
                min={range.min} max={range.max} step={kind === "pitch" ? 1 : 0.5}
                value={flat ?? 0} title={`Set the whole section ${label.toLowerCase()} flat`}
                onChange={(event) => commitAutomation({ ...automation,
                  [kind]: [{ x: 0, value: event.target.valueAsNumber }, { x: 1, value: event.target.valueAsNumber }] })} />
              <span className="section-automation-value">{flat === undefined ? "curve" : `${flat > 0 ? "+" : ""}${flat} ${unit}`}</span>
            </div>;
          })}
        </div>
      )}
      {spectralOpen && onSpectralEditsChange && !slices && audio && (
        <SpectralEditor audio={audio} sampleStart={region.sampleStart} sampleEnd={region.sampleEnd}
          edits={spectralEdits} onChange={onSpectralEditsChange} onMakeSynth={onMakeSynth} />
      )}
      <div className="waveform-ruler" aria-label="Visible waveform time range">
        <span>{timeLabel(viewStart)}</span>
        {zoomed && (
          <RangeSlider
            aria-label="Pan waveform"
            aria-valuetext={`Starts at ${timeLabel(viewStart)}`}
            min={0}
            max={duration - viewLength}
            step="any"
            value={viewStart}
            onChange={(event) => setView({ start: event.target.valueAsNumber, length: viewLength })}
            onKeyDown={(event) => {
              if (event.key === "Home" || event.key === "End") {
                event.preventDefault();
                setView({ start: event.key === "End" ? maxViewStart : 0, length: viewLength });
                return;
              }
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              const direction = event.key === "ArrowLeft" ? -1 : 1;
              setView({ start: Math.max(0, Math.min(duration - viewLength, viewStart + direction * viewLength / 4)), length: viewLength });
              event.preventDefault();
            }}
          />
        )}
        <span>{timeLabel(viewEnd)}</span>
      </div>
      <div className="waveform-tools" role="group" aria-label="Waveform view">
        {viewSwitch && <button type="button" className="waveform-switch" onClick={viewSwitch.onClick}>{viewSwitch.label}</button>}
        {onSectionAutomationChange && !slices && <button type="button" aria-label="Section automation" aria-pressed={automationOpen} disabled={!audio || readOnly}
          title="Section automation: Level and Pitch lanes for one movable section of the waveform"
          onClick={() => {
            setAutomationOpen((value) => !value);
            if (!automationDraft && !sectionAutomation) {
              setAutomationDraft(defaultSectionAutomation(sampleStart, sampleEnd, duration));
            }
          }}>Automation</button>}
        {onSpectralEditsChange && !slices && <button type="button" aria-pressed={spectralOpen} disabled={!audio || readOnly}
          title="Spectral: draw/erase/freeze time-frequency energy, tonal/noisy split"
          onClick={() => setSpectralOpen((value) => !value)}>Spectral{spectralEdits?.length ? ` · ${spectralEdits.length}` : ""}</button>}
        {scrubCardId && <button type="button" aria-pressed={scrubMode} disabled={!audio}
          title="Scrub: drag across the waveform to hear it like tape, forwards or backwards"
          onClick={() => setScrubMode((value) => !value)}>Scrub</button>}
        <button type="button" aria-label="Zoom waveform out" title="Zoom out" onClick={() => changeZoom(2)} disabled={!zoomed}>−</button>
        <button type="button" aria-label="Zoom waveform in" title="Zoom in" onClick={() => changeZoom(0.5)} disabled={!audio || viewLength <= minView}>+</button>
        {!slices && <button type="button" title="Select the whole waveform"
          onClick={() => onRegionChange({ sampleStart: 0, sampleEnd: duration })}
          disabled={readOnly || duration <= 0 || (sampleStart === 0 && sampleEnd === duration)}>Select all</button>}
        <button type="button" onClick={() => setView({ start: sampleStart, length: sampleEnd - sampleStart })}
          disabled={!audio || !hasSelection || (sampleStart === 0 && sampleEnd === duration)}>{slices ? "Zoom to slice" : "Zoom to selection"}</button>
        <button type="button" title="Fit the entire waveform and keep the selection" aria-pressed={!zoomed}
          onClick={() => setView(null)} disabled={!zoomed}>Full</button>
        <button type="button" aria-label="Expand waveform" aria-pressed={expanded} title={expanded ? "Shrink waveform" : "Expand waveform"} onClick={() => setExpanded((value) => !value)}>↕</button>
      </div>
    </div>
  );
}
