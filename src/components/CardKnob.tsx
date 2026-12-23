import { useContext, useCallback, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useNodeId } from "@xyflow/react";
import { CardIdentity } from "./CardHeading";

import { modulationTargetKey, parameterRegistry, type ParameterId } from "../audio/modulation";

import { readModulationFeedback, subscribeModulationFeedback } from "../audio/modulationEngine";
import { OverviewContext } from "./CardOverview";

const keySteps = new Map([["ArrowLeft", -1], ["ArrowDown", -1], ["ArrowRight", 1], ["ArrowUp", 1], ["PageDown", -10], ["PageUp", 10]]);

export type KnobBookmarkControl = { positions?: number[]; onChange: (positions: number[]) => void };

/** Right-click (or ContextMenu key) on any knob asks the app shell for
 * the knob menu: automate (when the knob is a modulation target),
 * bookmark/recall, and reset. The knob supplies its own callbacks so
 * pad/fade bookmarks and resets work wherever the knob lives. */
export const knobMenuEvent = "soundthing-knob-menu";
export type KnobMenuDetail = {
  x: number; y: number; control: HTMLInputElement; label: string;
  parameter?: string; nodeId?: string;
  canBookmark: boolean; bookmarked: boolean; bookmarks: number[];
  readout: string; format: (value: number) => string;
  toggleBookmark: () => void; recallBookmark: (point: number) => void;
  clearBookmarks: () => void; reset: () => void;
};

export default function CardKnob({ id, label, ariaLabel, min, max, step, value, display, valueText, renderValue, dragRange, exactValue, commitOnRelease,
  fineStep, fineStepPerPixel, pageStep, resetValue, modulationParameter, modulationScale = 1, bookmark, disabled, title = "Drag up or down (Alt-drag for fine). Arrow keys adjust; double-click or press 0 to reset.", onChange }: {
  id?: string;
  label: string;
  ariaLabel?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  display: string | ((value: number) => string);
  valueText?: string;
  renderValue?: (value: number) => ReactNode;
  dragRange?: number;
  exactValue?: boolean;
  commitOnRelease?: boolean;
  fineStep?: number;
  fineStepPerPixel?: boolean;
  pageStep?: number;
  resetValue: number;
  modulationParameter?: ParameterId | `head${number}${string}`;
  // Live modulation values arrive in registry units; multiply by this to
  // get knob units (e.g. ADSR registry ms -> knob seconds: 0.001).
  modulationScale?: number;
  bookmark?: KnobBookmarkControl;
  disabled?: boolean;
  title?: string;
  onChange: (value: number) => void;
}) {
  const reset = () => onChange(Math.max(min, Math.min(max, resetValue)));
  const drag = useRef<{ clientY: number; startY: number; value: number; travel: number; draft?: number; altClick?: boolean; emitted?: number } | null>(null);
  const [draft, setDraft] = useState<number>();
  const displayedValue = draft ?? value;
  const readout = typeof display === "function" ? display(displayedValue) : display;
  const position = max > min ? Math.max(0, Math.min(1, (displayedValue - min) / (max - min))) : 0;
  // B4 knobs: flat face, accent arc. Symmetric center-zero knobs (Pan,
  // Pitch, Gain, Tape/Recorder Speed) arc out from top center like Pan —
  // negative fills left, positive right — even when reset isn't 0
  // (Speed resets to 100%). Others arc from min.
  const bipolar = min < 0 && max > 0 && Math.abs(min + max) <= (max - min) * 0.01;
  const arcPoint = (angle: number) => `${18 + 16 * Math.sin(angle * Math.PI / 180)} ${18 - 16 * Math.cos(angle * Math.PI / 180)}`;
  const arcPath = (from: number, to: number) => Math.abs(to - from) < 0.01 ? "" :
    `M ${arcPoint(from)} A 16 16 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${arcPoint(to)}`;
  const valueAngle = -135 + position * 270;
  const arcD = bipolar ? arcPath(0, valueAngle) : arcPath(-135, valueAngle);
  const nodeId = useNodeId();
  const overview = useContext(OverviewContext);
  const feedbackKey = !overview && nodeId && modulationParameter && Object.hasOwn(parameterRegistry, modulationParameter) ? modulationTargetKey({ targetId: nodeId, parameter: modulationParameter as ParameterId }) : undefined;
  const subscribe = useCallback((listener: () => void) => feedbackKey ? subscribeModulationFeedback(feedbackKey, listener) : () => {}, [feedbackKey]);
  const read = useCallback(() => feedbackKey ? readModulationFeedback(feedbackKey) : undefined, [feedbackKey]);
  const live = useSyncExternalStore(subscribe, read);
  const spec = modulationParameter && Object.hasOwn(parameterRegistry, modulationParameter) ? parameterRegistry[modulationParameter as ParameterId] : undefined;
  const livePosition = live !== undefined && spec
    ? Math.max(0, Math.min(1, spec.scale === "log" ? Math.log(live / spec.min) / Math.log(spec.max / spec.min) : (live - min) / (max - min)))
    : position;
  const liveReadout = live !== undefined && spec
    ? typeof display === "function"
      ? display(Math.round(live * modulationScale / step) * step)
      : spec.unit === "Hz" ? `${live >= 100 ? Math.round(live).toLocaleString() : live.toFixed(2)} Hz`
      : spec.unit === "Q" ? live.toFixed(1)
      : spec.unit === "s" ? `${live.toFixed(2)} s`
      : `${Math.round(live)}${spec.unit === "%" ? "" : " "}${spec.unit}`
    : undefined;
  const identity = useContext(CardIdentity);
  // Every knob can bookmark: key by modulation parameter when it has
  // one (Pan/Width keep their label keys for existing bookmarks),
  // otherwise by its accessible name so same-label knobs on one card
  // (Chain step Chance vs Chain Chance) stay separate.
  const bookmarkKey = (modulationParameter === "pan" || modulationParameter === "width" ? label : modulationParameter)
    ?? (ariaLabel ?? label).replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 40);
  const canBookmark = Boolean(bookmark || bookmarkKey && identity.setBookmarks);
  const positions = bookmark ? bookmark.positions ?? [] : bookmarkKey ? identity.bookmarks?.[bookmarkKey] ?? [] : [];
  const bookmarks = positions.filter(point => point >= min && point <= max);
  function setPositions(nextPositions: number[]) {
    if (bookmark) {
      bookmark.onChange(nextPositions);
      return;
    }
    if (!bookmarkKey || !identity.setBookmarks) return;
    const next = { ...identity.bookmarks };
    if (nextPositions.length) next[bookmarkKey] = nextPositions;
    else delete next[bookmarkKey];
    identity.setBookmarks(next);
  }
  function saveBookmark() {
    if (!canBookmark || positions.length >= 8 || positions.includes(value)) return;
    setPositions([...positions, value].sort((a, b) => a - b));
  }
  function removeBookmark(point: number) {
    setPositions(positions.filter(value => value !== point));
  }
  function openKnobMenu(control: HTMLInputElement, x?: number, y?: number) {
    const rect = control.getBoundingClientRect();
    const detail: KnobMenuDetail = {
      x: x ?? rect.right, y: y ?? rect.bottom, control,
      label: ariaLabel ?? label, parameter: modulationParameter, nodeId: nodeId ?? undefined,
      canBookmark, bookmarked: positions.includes(value), bookmarks,
      readout, format: (point) => typeof display === "function" ? display(point) : `${point}`,
      toggleBookmark: () => positions.includes(value) ? removeBookmark(value) : saveBookmark(),
      recallBookmark: (point) => onChange(point),
      clearBookmarks: () => setPositions([]),
      reset,
    };
    const event = new CustomEvent<KnobMenuDetail>(knobMenuEvent, { detail, cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }
  const Wrapper = renderValue || canBookmark ? "div" : "label";

  function start(event: PointerEvent<HTMLInputElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const control = event.currentTarget;
    control.focus({ preventScroll: true });
    control.setPointerCapture(event.pointerId);
    // Alt-drag is fine control; a plain Alt-click (no travel) still bookmarks.
    drag.current = { clientY: event.clientY, startY: event.clientY, value,
      travel: control.getBoundingClientRect().height * 3, altClick: event.altKey && canBookmark };
  }

  function move(event: PointerEvent<HTMLInputElement>) {
    const active = drag.current;
    if (!active || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    if (active.clientY === event.clientY) return;
    const fine = event.ctrlKey || event.altKey;
    const increment = fine ? fineStep ?? step / 10 : step;
    const perPixel = fine && fineStepPerPixel && fineStep !== undefined
      ? fineStep : (dragRange ?? max - min) * (increment / step) / active.travel;
    const next = active.value + (active.clientY - event.clientY) * perPixel;
    active.clientY = event.clientY;
    active.value = fineStep === undefined ? next : Math.max(min, Math.min(max, next));
    const snapped = min + Math.round((next - min) / increment) * increment;
    const clamped = exactValue && next >= max ? max : Math.max(min, Math.min(max, Number(snapped.toFixed(6))));
    if (commitOnRelease) {
      active.draft = clamped;
      setDraft(clamped);
    } else if (clamped !== active.emitted) {
      // Live knobs (BPM/Beat Offset) apply while dragging; skip
      // repeats of the same snapped value so a slow drag does not
      // re-apply (and re-render) on every pointer move.
      active.emitted = clamped;
      onChange(clamped);
    }
  }

  function finish(event: PointerEvent<HTMLInputElement>) {
    if (drag.current?.altClick && Math.abs(event.clientY - drag.current.startY) < 3) saveBookmark();
    const next = drag.current?.draft;
    if (next !== undefined) onChange(next);
    clearDrag();
  }

  function clearDrag() {
    drag.current = null;
    setDraft(undefined);
  }

  function handleExactValueKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "0") {
      event.preventDefault();
      event.stopPropagation();
      reset();
      return;
    }
    const steps = keySteps.get(event.key);
    if (steps === undefined && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    if (steps === undefined) {
      onChange(event.key === "Home" ? min : max);
      return;
    }
    const delta = pageStep !== undefined && event.key.startsWith("Page")
      ? Math.sign(steps) * pageStep : steps * (event.ctrlKey || event.altKey ? fineStep ?? step / 10 : step);
    const next = displayedValue + delta;
    onChange(next >= max ? max : Math.max(min, Number(next.toFixed(6))));
  }

  return <Wrapper className={`card-knob nodrag nopan nowheel${liveReadout !== undefined ? " modulation-live" : ""}`}>
    <span className="card-knob-label">{label}</span>
    <span className="card-knob-body" style={{ "--knob-angle": `${-135 + position * 270}deg`, "--modulation-angle": `${-135 + livePosition * 270}deg` } as CSSProperties}>
      <svg className="card-knob-arc" viewBox="0 0 36 36" aria-hidden="true">
        {arcD && <path className="card-knob-arc-value" d={arcD} />}
        {bipolar && <circle className="card-knob-arc-center" cx="18" cy="2" r="1.4" />}
      </svg>
      <span className="card-knob-dial" aria-hidden="true" />
      {liveReadout !== undefined && <span className="card-knob-live-indicator" aria-hidden="true" />}
      <input id={id} type="range" disabled={disabled} min={min} max={max} step={exactValue ? "any" : step} value={displayedValue} aria-label={ariaLabel ?? label}
        aria-valuetext={valueText ?? readout} data-modulation-parameter={modulationParameter}
        aria-haspopup="dialog" data-knob="true"
        title={`${title} Right-click for ${modulationParameter ? "automation, bookmark, and reset" : "bookmark and reset"}.`}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
        onContextMenu={event => {
          if (openKnobMenu(event.currentTarget, event.clientX, event.clientY)) {
            event.preventDefault(); event.stopPropagation();
          }
        }}
        onKeyDown={event => {
          if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            if (openKnobMenu(event.currentTarget)) { event.preventDefault(); event.stopPropagation(); }
            return;
          }
          if (canBookmark && event.altKey && event.key.toLowerCase() === "b") {
            event.preventDefault(); event.stopPropagation(); saveBookmark(); return;
          }
          if (exactValue) handleExactValueKey(event);
          else if (event.key === "0") { event.preventDefault(); event.stopPropagation(); reset(); }
        }}
        onDoubleClick={(event) => { event.stopPropagation(); reset(); }}
        onPointerDown={start} onPointerMove={move} onPointerUp={finish} onLostPointerCapture={clearDrag} />
      {canBookmark && <span className="knob-bookmarks">
        {bookmarks.map((point, index) => <button key={point} type="button" className="knob-bookmark" title={`Recall bookmark ${index + 1}; Shift-click or Delete to remove`}
          aria-label={`Recall ${label} bookmark ${index + 1}`}
          onClick={event => event.shiftKey ? removeBookmark(point) : onChange(point)}
          onContextMenu={event => { event.preventDefault(); event.stopPropagation(); removeBookmark(point); }}
          onKeyDown={event => { if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); event.stopPropagation(); removeBookmark(point); } }}>•</button>)}
        {positions.length < 8 && <button type="button" className="knob-bookmark-add" aria-label={`Bookmark ${label}`}
          title="Save current position (Alt-click knob or Alt+B)" onClick={saveBookmark}>+</button>}
      </span>}
    </span>
    {renderValue ? renderValue(displayedValue) : <output aria-hidden="true" title={liveReadout !== undefined ? `Live: ${liveReadout} · Saved: ${readout}` : undefined} data-modulation-value={liveReadout !== undefined ? live : undefined}>{liveReadout ?? readout}</output>}
  </Wrapper>;
}
