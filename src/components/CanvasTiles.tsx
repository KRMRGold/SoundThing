import { useStore } from "@xyflow/react";
import { canvasGridPitch } from "../cardLayout";

// Canvas tiled theme layer: checker-garage floor under the grid/dots/
// poles overlay. Alternating dark/light squares, one tile per
// 120px snap pitch. A conic gradient makes a 2x2 checker in one repeating
// background; sizing it to 2 pitches and anchoring its origin at flow
// (0,0) keeps every tile edge on a snap intersection at any pan/zoom.
export default function CanvasTiles({ dark, light, pitch = canvasGridPitch }: { dark: string; light: string; pitch?: number }) {
  const transform = useStore(state => state.transform);
  const width = useStore(state => state.width);
  const height = useStore(state => state.height);
  const [tx, ty, zoom] = transform;
  const tile = pitch * zoom;
  return <div className="canvas-tiles" aria-hidden="true" data-tile-pitch={pitch}
    style={{
      width, height,
      backgroundSize: `${tile * 2}px ${tile * 2}px`,
      backgroundPosition: `${tx}px ${ty}px`,
      ["--tile-dark" as string]: dark,
      ["--tile-light" as string]: light,
    }} />;
}
