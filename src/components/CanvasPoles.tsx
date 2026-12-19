import { useStore } from "@xyflow/react";
import { canvasPolePitch, canvasPoleThickness } from "../cardLayout";

// Thick round horizontal poles (VCV Rack rails, but cylinders): gradient
// shading dark -> light -> dark so each pole reads round. Pole tops sit on
// multiples of canvasPolePitch in flow coordinates, exactly where card
// bottoms snap in Poles background mode.
export default function CanvasPoles({ color, pitch = canvasPolePitch }: { color: string; pitch?: number }) {
  const transform = useStore(state => state.transform);
  const width = useStore(state => state.width);
  const height = useStore(state => state.height);
  const [, ty, zoom] = transform;
  const topFlow = -ty / zoom;
  const bottomFlow = (height - ty) / zoom;
  const first = Math.floor(topFlow / pitch);
  const last = Math.ceil(bottomFlow / pitch);
  const poles = [];
  for (let row = first; row <= last; row++) {
    poles.push(
      <div key={row} className="canvas-pole" data-pole-row={row}
        style={{
          top: row * pitch * zoom + ty,
          height: Math.max(2, canvasPoleThickness * (pitch / canvasPolePitch) * zoom),
          ["--pole-color" as string]: color,
        }} />,
    );
  }
  return <div className="canvas-poles" aria-hidden="true" style={{ width, height }}>{poles}</div>;
}
