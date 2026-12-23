import { clockRates, normalizeClockRate } from "../audio/tempo";

/** Independent clock: this card's steps run at master BPM x rate,
 * keeping their relationship through tempo changes. */
export default function ClockRateSelect({ value, label, onChange }: {
  value?: number;
  label: string;
  onChange: (clockRate: number | undefined) => void;
}) {
  return (
    <label className="clock-rate">Clock
      <select aria-label={label} value={String(value ?? 1)}
        title="Independent clock: steps run at master BPM × this rate (3/4 against a 4-bar loop keeps its relationship through tempo changes)"
        onChange={(event) => onChange(normalizeClockRate(Number(event.currentTarget.value)))}>
        {clockRates.map((rate) => (
          <option key={rate.label} value={String(rate.value)}>{rate.label}</option>
        ))}
      </select>
    </label>
  );
}
