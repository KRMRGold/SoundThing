import type { ComponentPropsWithoutRef, CSSProperties } from "react";

// Shared native range input: preserve keyboard, pointer and accessibility semantics.
type Props = Omit<ComponentPropsWithoutRef<"input">, "type" | "value"> & {
  value: number;
  vertical?: boolean;
};
export default function RangeSlider({ value, min=0, max=100, vertical=false, className="", style, ...props }: Props) {
  const span = Number(max)-Number(min);
  const progress = span > 0 ? Math.max(0,Math.min(100,(value-Number(min))/span*100)) : 0;
  return <input {...props} type="range" min={min} max={max} value={value}
    className={`range-slider ${className}`} data-vertical={vertical || undefined}
    style={{...style,"--slider-progress":`${progress}%`} as CSSProperties} />;
}
