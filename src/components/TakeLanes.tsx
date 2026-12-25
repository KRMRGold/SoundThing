import { useRef, useState } from "react";
import {
  compPromote, compUseWhole, removeTake, type TakesState,
} from "../audio/takes";

// Take lanes + comp strip on the blank-origin sound card. The comp strip on top
// shows which take plays where (coloured by lane); dragging across
// a lane promotes that span of that take into the comp. Use makes
// the whole comp that take; × removes the lane.
const laneColors = ["#e8a04c", "#7fb069", "#5aa9e6", "#c77dbb", "#e65c5c", "#4cc9c0", "#d9c24c", "#9b8ce8"];

export default function TakeLanes({ state, onChange, previewOnly = false }: {
  state: TakesState;
  onChange: (next: TakesState | undefined) => void;
  previewOnly?: boolean;
}) {
  const [drag, setDrag] = useState<{ takeId: string; from: number; to: number }>();
  const dragRef = useRef<typeof drag>(undefined);
  const colorOf = (takeId: string) =>
    laneColors[Math.max(0, state.lanes.findIndex((lane) => lane.id === takeId)) % laneColors.length];
  const fraction = (event: React.PointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  };

  return <div className="take-lanes nodrag nopan nowheel" role="group" aria-label="Takes and comp">
    <div className="take-comp-row">
      <span className="take-lane-name" title="The comp: which take plays where. This is what the card plays.">Comp</span>
      <div className="take-comp-strip" role="img"
        aria-label={`Comp: ${state.comp.map((segment) =>
          `${state.lanes.find((lane) => lane.id === segment.takeId)?.name ?? "take"} ${Math.round(segment.start * 100)}–${Math.round(segment.end * 100)}%`).join(", ")}`}>
        {state.comp.map((segment, index) => <span key={index} className="take-comp-segment"
          style={{ left: `${segment.start * 100}%`, width: `${(segment.end - segment.start) * 100}%`,
            background: colorOf(segment.takeId) }} />)}
      </div>
      <span className="take-comp-hint">drag a lane to comp that part</span>
    </div>
    {state.lanes.map((lane) => {
      const inComp = state.comp.filter((segment) => segment.takeId === lane.id);
      const whole = inComp.length === 1 && inComp[0].start === 0 && inComp[0].end === 1;
      return <div key={lane.id} className="take-lane-row">
        <span className="take-lane-name" style={{ color: colorOf(lane.id) }}>{lane.name}</span>
        <div className="take-lane-wave" role="slider" aria-label={`${lane.name} lane — drag to comp a span`}
          aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(inComp.reduce((sum, s) => sum + s.end - s.start, 0) * 100)}
          title={`Drag across ${lane.name} to use that part in the comp`}
          onPointerDown={(event) => {
            if (previewOnly) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            const next = { takeId: lane.id, from: fraction(event), to: fraction(event) };
            dragRef.current = next; setDrag(next);
          }}
          onPointerMove={(event) => {
            if (!dragRef.current || dragRef.current.takeId !== lane.id) return;
            const next = { ...dragRef.current, to: fraction(event) };
            dragRef.current = next; setDrag(next);
          }}
          onPointerUp={() => {
            const current = dragRef.current;
            dragRef.current = undefined; setDrag(undefined);
            if (current && Math.abs(current.to - current.from) >= 0.005) {
              onChange(compPromote(state, lane.id, current.from, current.to));
            }
          }}
          onPointerCancel={() => { dragRef.current = undefined; setDrag(undefined); }}>
          {lane.waveform.map((peak, index) => <span key={index} className="take-lane-bar"
            style={{ height: `${Math.max(8, Math.min(100, peak * 100))}%` }} />)}
          {inComp.map((segment, index) => <span key={index} className="take-lane-in-comp"
            style={{ left: `${segment.start * 100}%`, width: `${(segment.end - segment.start) * 100}%`,
              borderColor: colorOf(lane.id) }} />)}
          {drag?.takeId === lane.id && <span className="take-lane-drag"
            style={{ left: `${Math.min(drag.from, drag.to) * 100}%`,
              width: `${Math.abs(drag.to - drag.from) * 100}%` }} />}
        </div>
        <button type="button" className="card-action" aria-pressed={whole} disabled={previewOnly}
          aria-label={`Use ${lane.name} for the whole comp`}
          title={`Make the whole comp ${lane.name}`}
          onClick={() => onChange(compUseWhole(state, lane.id))}>Use</button>
        <button type="button" className="card-action" disabled={previewOnly || state.lanes.length < 2}
          aria-label={`Delete ${lane.name}`}
          title={state.lanes.length < 2 ? "Record another take before deleting this one" : `Delete ${lane.name}`}
          onClick={() => onChange(removeTake(state, lane.id))}>×</button>
      </div>;
    })}
  </div>;
}
