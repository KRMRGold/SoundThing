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
      min={0} max={max} step={step} fineStep={0.001} pageStep={Math.max(1, Math.round(max / (10 * step))) * step}
      exactValue resetValue={0} value={fades[key] ?? 0} bookmark={bookmark?.(key)}
      display={(seconds) => seconds < 1 ? `${Math.round(seconds * 1000)} ms` : `${seconds.toFixed(2)}s`}
      commitOnRelease onChange={(value) => onChange({ [key]: value || undefined })} />)}
  </>;
}
