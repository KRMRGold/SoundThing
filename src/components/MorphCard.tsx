import { useRef } from "react";
import { useReactFlow } from "@xyflow/react";
import CardHeading from "./CardHeading";
import RangeSlider from "./RangeSlider";
import ModeSegmented from "./ModeSegmented";
import {
  morphStateStats, type MorphAction, type MorphCorner, type MorphSettings,
} from "../audio/morph";

const corners = ["A", "B", "C", "D"] as const;


/** The XY pad itself, shared by the full card and the zoomed-out
 * overview tile (which otherwise was just a label in a tall empty
 * card — no pad, no actions, unlike Crossfader's overview slider). */
export function MorphPad({ value, onMorph, overview = false }: {
  value: MorphSettings; onMorph: (action: MorphAction) => void; overview?: boolean;
}) {
  const pad = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; group: symbol } | null>(null);
  const captured = value.states.map((state) => morphStateStats(state));
  function xyFromEvent(event: React.PointerEvent) {
    const rect = pad.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(100, (event.clientX - rect.left) / rect.width * 100)),
      y: Math.max(0, Math.min(100, (event.clientY - rect.top) / rect.height * 100)),
    };
  }
  return <div ref={pad} className={`morph-pad nodrag nopan nowheel${overview ? " morph-pad-overview" : ""}`}
    role="group" aria-label={overview ? "Overview morph XY pad" : "Morph XY pad"}
    title="Drag to blend the captured corner states"
    onPointerDown={(event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      drag.current = { pointer: event.pointerId, group: Symbol() };
      event.currentTarget.setPointerCapture(event.pointerId);
      onMorph({ kind: "xy", ...xyFromEvent(event), group: drag.current.group });
    }}
    onPointerMove={(event) => {
      if (drag.current?.pointer !== event.pointerId) return;
      onMorph({ kind: "xy", ...xyFromEvent(event), group: drag.current.group });
    }}
    onPointerUp={(event) => {
      if (drag.current?.pointer === event.pointerId) drag.current = null;
    }}
    onPointerCancel={() => { drag.current = null; }}>
    {corners.map((corner, index) => <span key={corner}
      className={`morph-corner morph-corner-${corner.toLowerCase()}`}
      data-captured={captured[index].cards > 0 || undefined}>{corner}</span>)}
    <span className="morph-crosshair" aria-hidden="true"
      style={{ left: `${value.x}%`, top: `${value.y}%` }} />
    <span className="morph-puck" aria-hidden="true"
      style={{ left: `clamp(10px, ${value.x}%, calc(100% - 10px))`,
        top: `clamp(10px, ${value.y}%, calc(100% - 10px))` }} />
  </div>;
}

/** XY preset morph: capture four knob states at the corners, drag the
 * pad to blend them live. Below, seeded musical mutation nudges the
 * captured original (knobs + Sequencer/rack steps) deterministically. */
export function MorphCard({ id, name, value, onMorph, onMode }: {
  id: string; name: string; value: MorphSettings;
  onMorph: (action: MorphAction) => void;
  onMode?: (mode: "morph" | "macro") => void;
}) {
  const { deleteElements } = useReactFlow();
  const captured = value.states.map((state) => morphStateStats(state));
  const capturedCount = captured.filter((entry) => entry.cards > 0).length;
  return <article className="sound-thing morph-card" aria-label={name}>
    <div className="sound-thing-top">
      <CardHeading name={name} actions={<button className="card-action nodrag" aria-label="Delete card"
        onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>}>
        <small>XY preset morph</small>
      </CardHeading>
    </div>
    {onMode && <div className="resonator-top nodrag nopan nowheel"><ModeSegmented label="XY mode" value="morph" onChange={onMode} options={[{ value: "morph", label: "Morph" }, { value: "macro", label: "Macro" }]} /></div>}
    <MorphPad value={value} onMorph={onMorph} />
    <div className="morph-xy nodrag nopan nowheel">
      <label>X<RangeSlider aria-label="Morph X" data-modulation-parameter="morphX" title="Right-click for modulation / MIDI Learn" step={0.1} value={value.x}
        onChange={(event) => onMorph({ kind: "xy", x: event.target.valueAsNumber, y: value.y })} /></label>
      <label>Y<RangeSlider aria-label="Morph Y" data-modulation-parameter="morphY" title="Right-click for modulation / MIDI Learn" step={0.1} value={value.y}
        onChange={(event) => onMorph({ kind: "xy", x: value.x, y: event.target.valueAsNumber })} /></label>
    </div>
    <div className="morph-capture nodrag nopan nowheel" role="group" aria-label="Capture morph states">
      {corners.map((corner, index) => <button key={corner} type="button" className="card-action"
        aria-pressed={captured[index].cards > 0}
        title={captured[index].cards
          ? `${corner}: ${captured[index].cards} cards, ${captured[index].params} knobs. Click to recapture.`
          : `Capture the selected cards (or every card) as state ${corner}`}
        onClick={() => onMorph({ kind: "capture", corner: index as MorphCorner })}>
        {captured[index].cards ? `● ${corner}` : `Capture ${corner}`}
      </button>)}
    </div>
    <small className="morph-hint">
      {capturedCount === 0
        ? "Capture A–D from the selected cards, or every card if none are selected. Drag the pad to blend knobs live."
        : `${capturedCount} of 4 states captured — drag the pad, or use X/Y. Routing and discrete settings never change.`}
    </small>
    <div className="morph-mutation nodrag nopan nowheel">
      <label>Amount
        <RangeSlider aria-label="Mutation amount" step={1} value={value.mutationAmount}
          onChange={(event) => onMorph({ kind: "settings", mutationAmount: event.target.valueAsNumber })} />
        <span aria-hidden="true">{Math.round(value.mutationAmount)}%</span>
      </label>
      <label>Seed
        <input aria-label="Mutation seed" type="number" min={0} max={999999} step={1}
          value={value.mutationSeed}
          onChange={(event) => {
            const seed = Math.max(0, Math.min(999999, Math.floor(event.target.valueAsNumber || 0)));
            onMorph({ kind: "settings", mutationSeed: seed });
          }} />
      </label>
      <button type="button" className="card-action"
        title="Seeded gradual change from the original: knobs nudge, Sequencer and rack steps toggle"
        onClick={() => onMorph({ kind: "mutate" })}>Mutate</button>
      <button type="button" className="card-action" disabled={!value.original}
        title="Restore the pre-mutation original exactly"
        onClick={() => onMorph({ kind: "return" })}>Return original</button>
      <button type="button" className="card-action" aria-pressed={Boolean(value.autoMutate)}
        title="Mutate automatically every few bars while something is playing"
        onClick={() => onMorph({ kind: "settings", autoMutate: !value.autoMutate })}>
        Auto-mutate</button>
      <label>Every
        <select aria-label="Auto-mutate bars" value={value.autoMutateBars ?? 4}
          onChange={(event) => onMorph({ kind: "settings", autoMutateBars: Number(event.target.value) })}>
          {[1, 2, 4, 8, 16].map((bars) => <option key={bars} value={bars}>{bars} {bars === 1 ? "bar" : "bars"}</option>)}
        </select>
      </label>
      <small aria-label="Mutation generation">
        {value.mutationGeneration > 0 ? `Generation ${value.mutationGeneration} · seed ${value.mutationSeed}` : "Not mutated"}
      </small>
    </div>
  </article>;
}
