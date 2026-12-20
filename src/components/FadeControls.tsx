import type { SampleFades } from "../audio/playback";
import CardKnob, { type KnobBookmarkControl } from "./CardKnob";

export default function FadeControls({ fades, length, onChange, bookmark }: {
  fades: SampleFades;
  length: number;
  onChange: (changes: SampleFades) => void;
  bookmark?: (key: "fadeIn" | "fadeOut") => KnobBookmarkControl;
}) {
  const step = 0.005;
  const max = Math.ceil(Math.max(step, length, fades.fadeIn ?? 0, fades.fadeOut ?? 0) / step) * step;
  return <>
    {(["fadeIn", "fadeOut"] as const).map((key) => <CardKnob key={key} label={key === "fadeIn" ? "Fade In" : "Fade Out"}
      min={0} max={max} step={step} fineStep={0.001} fineStepPerPixel title="Drag vertically · Ctrl-drag for 1 ms per pixel · Double-click to reset" pageStep={Math.max(1, Math.round(max / (10 * step))) * step}
      exactValue resetValue={0} value={fades[key] ?? 0} bookmark={bookmark?.(key)}
      display={(seconds) => seconds > 0 && seconds < 0.01 ? `${Number((seconds * 1000).toFixed(2))} ms` : seconds < 1 ? `${Math.round(seconds * 1000)} ms` : `${seconds.toFixed(2)}s`}
      commitOnRelease onChange={(value) => onChange({ [key]: value || undefined })} />)}
  </>;
}
