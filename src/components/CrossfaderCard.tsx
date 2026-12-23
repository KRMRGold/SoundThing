import { useEffect, useRef, useState } from "react";
import { previewCrossfade } from "../audio/cardMixer";
import RangeSlider from "./RangeSlider";
import { useReactFlow } from "@xyflow/react";
import type { Crossfader } from "../audio/crossfader";
import CardHeading from "./CardHeading";

export function CrossfadeSlider({ id, position, change, overview = false }: {
  id: string; position: number; change: (value: number) => void; overview?: boolean;
}) {
  const [draft, setDraft] = useState<number>();
  const drag = useRef<{ pointer: number; value: number } | null>(null);
  const value = draft ?? position;
  // Clear after the committed position reaches the mixer in App's layout effect.
  useEffect(() => {
    if (draft === undefined) previewCrossfade(id);
  }, [draft, id]);
  useEffect(() => () => previewCrossfade(id), [id]);

  function input(next: number) {
    if (!drag.current) { change(next); return; }
    drag.current.value = next;
    previewCrossfade(id, next);
    setDraft(next);
  }
  function finish(pointer: number, cancel = false) {
    const active = drag.current;
    if (!active || active.pointer !== pointer) return;
    drag.current = null;
    if (!cancel && active.value !== position) change(active.value);
    setDraft(undefined);
    if (cancel || active.value === position) previewCrossfade(id);
  }

  return <div className="blend-control nodrag nopan nowheel" data-overview={overview || undefined}>
    A<RangeSlider className="blend-slider" step={0.1} value={value}
      aria-label={overview ? "Overview crossfade" : "Crossfade"}
      aria-valuetext={value === 50 ? "Center" : Math.abs(Math.round((value - 50) * 20) / 10) + "% toward " + (value < 50 ? "A" : "B")}
      title="Drag to blend · Double-click to center"
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return;
        drag.current = { pointer: e.pointerId, value: position };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onChange={e => input(e.target.valueAsNumber)}
      onPointerUp={e => finish(e.pointerId)}
      onPointerCancel={e => finish(e.pointerId, true)}
      onLostPointerCapture={e => finish(e.pointerId)}
      onDoubleClick={() => change(50)} />B
  </div>;
}

export function CrossfaderCard({ id, name, sources, value, change }: {
  id: string; name: string; sources: readonly { id: string; name: string; kind?: string }[];
  value: Crossfader; change: (next: Crossfader) => void;
}) {
  const { deleteElements } = useReactFlow();
  return <article className="sound-thing blend-card" aria-label={name}>
    <div className="sound-thing-top">
      <CardHeading name={name} actions={<button className="card-action nodrag" aria-label="Delete card"
        onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>}>
        <small>Equal power</small>
      </CardHeading>
    </div>
    <CrossfadeSlider id={id} position={value.position} change={position => change({ ...value, position })} />
    <div className="blend-groups nodrag nopan nowheel">
      {(["a", "b"] as const).map(side => {
        const other = side === "a" ? "b" : "a";
        return <fieldset key={side}><legend>Group {side.toUpperCase()}</legend>
          {sources.map(source => <label key={source.id} title={source.kind ? `${source.kind} · ${source.name}` : source.name}>
            <input type="checkbox" aria-label={side.toUpperCase() + " · " + (source.kind ? `${source.kind} · ${source.name}` : source.name)}
              checked={value[side].includes(source.id)} onChange={e => change({
                ...value, [side]: e.target.checked ? [...value[side], source.id] : value[side].filter(v => v !== source.id),
                [other]: value[other].filter(v => v !== source.id),
              })} />{source.kind ? `${source.kind} · ${source.name}` : source.name}
          </label>)}
        </fieldset>;
      })}
    </div>
    {(!sources.some(s => value.a.includes(s.id)) || !sources.some(s => value.b.includes(s.id))) &&
      <small>Choose a sound or rack on each side to start blending.</small>}
  </article>;
}
