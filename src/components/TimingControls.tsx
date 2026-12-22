import { normalizeTiming, type TimingSettings } from "../audio/sequencer";

/** Timing feel strip: Tightness scales recorded offsets/groove back
 * to the grid (0 = as played, 100 = straight), Swing delays odd 16ths.
 * Both are playback-only; the recorded feel underneath never changes. */
export default function TimingControls({ timing, onChange }: {
  timing?: TimingSettings;
  onChange: (timing: TimingSettings | undefined) => void;
}) {
  const tightness = timing?.tightness ?? 0;
  const swing = timing?.swing ?? 0;
  const set = (next: TimingSettings) => onChange(normalizeTiming(next));
  return <div className="timing-strip nodrag nopan nowheel" aria-label="Timing">
    <span title="Timing feel: Tightness pulls recorded offsets to the grid, Swing delays odd 16ths">Timing</span>
    <label>Tightness
      <input type="range" min={0} max={100} step={5} value={tightness}
        aria-label="Tightness"
        title="0% = as played (raw offsets kept), 100% = straight grid"
        onChange={(event) => set({ tightness: Number(event.currentTarget.value), swing })} />
      <span>{tightness}%</span>
    </label>
    <label>Swing
      <input type="range" min={0} max={75} step={5} value={swing}
        aria-label="Swing"
        title="Delays odd 16th steps by this percent of a step"
        onChange={(event) => set({ tightness, swing: Number(event.currentTarget.value) })} />
      <span>{swing}%</span>
    </label>
  </div>;
}
