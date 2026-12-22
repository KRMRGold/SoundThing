export type ModeOption<T extends string> = { value: T; label: string; title?: string };

/** Effect mode picker: every mode visible side by side, like Granulator Cloud/Sea/Looper. */
export default function ModeSegmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly ModeOption<T>[];
  onChange: (value: T) => void;
}) {
  return <span className="segmented mode-segmented nodrag nopan nowheel" role="group" aria-label={label}>
    {options.map((option) => <button key={option.value} type="button"
      aria-pressed={option.value === value}
      className={option.value === value ? "toolbar-button is-active" : "toolbar-button"}
      title={option.title}
      onClick={() => { if (option.value !== value) onChange(option.value); }}>
      {option.label}
    </button>)}
  </span>;
}
