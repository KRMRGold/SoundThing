import { createContext, useContext } from "react";
import { BaseEdge, EdgeLabelRenderer, useStore, type Edge, type EdgeProps } from "@xyflow/react";

export type WireEdgeData = { caption?: string; hovered?: boolean };
export type WireEdgeType = Edge<WireEdgeData, "hanging">;

// App owns routing state; the edge only asks for its own removal.
export const wireActions = createContext<{ removeWire: (id: string) => void }>({
  removeWire: () => {},
});

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

// Patch cables hang: the curve droops below the straight line between
// ports, more for longer spans. A wire into the same card loops out the
// right side, droops in a big curve below the whole card, and comes back
// in the left side (self-modulation / self-feedback, design W3).
export function hangingWirePath(
  sourceX: number, sourceY: number, targetX: number, targetY: number,
  selfBottom?: number,
): { path: string; labelX: number; labelY: number } {
  if (selfBottom !== undefined) {
    const loopBottom = Math.max(selfBottom + 72, sourceY + 96, targetY + 96);
    const midX = (sourceX + targetX) / 2;
    const path = `M ${sourceX} ${sourceY} `
      + `C ${sourceX + 124} ${sourceY + 18}, ${sourceX + 124} ${loopBottom}, ${midX} ${loopBottom} `
      + `C ${targetX - 124} ${loopBottom}, ${targetX - 124} ${targetY + 18}, ${targetX} ${targetY}`;
    return { path, labelX: midX, labelY: loopBottom };
  }
  const dx = targetX - sourceX;
  const sag = clamp(34 + Math.abs(dx) * 0.16, 40, 150);
  const reach = Math.max(48, Math.abs(dx) * 0.28);
  const c1x = sourceX + reach;
  const c2x = targetX - reach;
  const c1y = sourceY + sag;
  const c2y = targetY + sag;
  const path = `M ${sourceX} ${sourceY} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${targetX} ${targetY}`;
  // Cubic midpoint (t = 0.5) for the remove button / label anchor.
  const labelX = (sourceX + 3 * c1x + 3 * c2x + targetX) / 8;
  const labelY = (sourceY + 3 * c1y + 3 * c2y + targetY) / 8;
  return { path, labelX, labelY };
}

export default function WireEdge(props: EdgeProps<WireEdgeType>) {
  const { id, source, target, sourceX, sourceY, targetX, targetY, style, selected, data } = props;
  const { removeWire } = useContext(wireActions);
  const self = source === target;
  // Self loops droop below the card, so they need its real bottom edge.
  const selfBottom = useStore((state) => {
    if (!self) return undefined;
    const node = state.nodeLookup.get(source);
    if (!node) return undefined;
    return node.internals.positionAbsolute.y + (node.measured.height ?? 460);
  });
  const { path, labelX, labelY } = hangingWirePath(sourceX, sourceY, targetX, targetY, self ? selfBottom : undefined);
  const showRemove = Boolean(selected || data?.hovered);
  return (
    <>
      <BaseEdge id={id} path={path} style={style} interactionWidth={44} />
      {showRemove && (
        <EdgeLabelRenderer>
          {data?.caption && <span className="wire-caption nodrag nopan" aria-hidden="true"
            style={{ transform: `translate(-50%, -100%) translate(${labelX}px, ${labelY - 18}px)` }}>{data.caption}</span>}
          <button type="button" className="wire-remove nodrag nopan"
            aria-label={`Remove wire ${data?.caption ?? ""}`.trim()}
            title="Remove this wire"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => { event.stopPropagation(); removeWire(id); }}>
            ×
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
