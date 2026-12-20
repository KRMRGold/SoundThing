import { useReactFlow } from "@xyflow/react";
import type { Crossfader } from "../audio/crossfader";
import CardHeading from "./CardHeading";

export function CrossfaderCard({ id, name, sources, value, change }: {
  id: string; name: string; sources: readonly { id: string; name: string }[];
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
    <div className="blend-control nodrag nopan">
      A<input type="range" min="0" max="100" step="0.1" aria-label="Crossfade" value={value.position}
        onChange={e => change({ ...value, position: e.target.valueAsNumber })}
        onDoubleClick={() => change({ ...value, position: 50 })} />B
    </div>
    <div className="blend-groups nodrag nopan nowheel">
      {(["a", "b"] as const).map(side => {
        const other = side === "a" ? "b" : "a";
        return <fieldset key={side}><legend>Group {side.toUpperCase()}</legend>
          {sources.map(source => <label key={source.id} title={source.name}>
            <input type="checkbox" aria-label={side.toUpperCase() + " · " + source.name}
              checked={value[side].includes(source.id)} onChange={e => change({
                ...value, [side]: e.target.checked ? [...value[side], source.id] : value[side].filter(v => v !== source.id),
                [other]: value[other].filter(v => v !== source.id),
              })} />{source.name}
          </label>)}
        </fieldset>;
      })}
    </div>
    {(!sources.some(s => value.a.includes(s.id)) || !sources.some(s => value.b.includes(s.id))) &&
      <small>Choose a sound or rack on each side to start blending.</small>}
  </article>;
}
