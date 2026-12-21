import { defaultEuclidean, type EuclideanSettings } from "../audio/euclidean";

/**
 * Compact Euclidean generator strip: hits spread evenly over the step
 * length, rotation shifts them, probability thins them by seed — the
 * same settings always fill the same pattern. First Fill opts the
 * row/pad in; after that, tweaks refill live.
 */
export default function EuclidControls({ label, length, settings, onUpdate, onFill }: {
  label: string;
  length: number;
  settings?: EuclideanSettings;
  onUpdate: (update: Partial<EuclideanSettings>) => void;
  onFill: () => void;
}) {
  const current = settings ?? { ...defaultEuclidean, hits: Math.min(defaultEuclidean.hits, length) };
  const field = (name: string, key: keyof EuclideanSettings, min: number, max: number, title: string) => (
    <label className="euclid-field">{name}
      <input type="number" min={min} max={max} step={1} value={current[key]}
        aria-label={`${label} euclid ${name.toLowerCase()}`} title={title}
        onChange={(event) => {
          const value = Number(event.currentTarget.value);
          if (Number.isFinite(value)) onUpdate({ [key]: value });
        }} />
    </label>
  );
  return (
    <span className="euclid-controls nodrag nopan nowheel">
      <span className="euclid-label" title="Euclidean rhythm: hits spread as evenly as possible over the steps">
        Euclid
      </span>
      {field("Hits", "hits", 0, length, `Hits spread over ${length} steps`)}
      {field("Rot", "rotation", 0, length - 1, "Rotate the pattern later by this many steps")}
      {field("Prob", "probability", 0, 100, "Percent of hits kept, chosen by the seed — same seed, same survivors")}
      {field("Seed", "seed", 0, 999999, "Seed for probability thinning: repeatable randomness")}
      <button type="button" className="card-action euclid-fill"
        aria-label={`Fill ${label} with euclidean pattern`}
        title={settings
          ? "Re-fill from the Euclid settings (tweaks already refill live)"
          : "Fill steps from the Euclid settings; after that, tweaks refill live"}
        onClick={onFill}>Fill</button>
    </span>
  );
}
