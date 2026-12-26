export type PerformWidgetKind = "pad" | "slider" | "xy";

export type PerformWidget = {
  id: string;
  label: string;
  kind: PerformWidgetKind;
  /** Pad action: "play" | "stop" | "mute" | "nextScene" | "recordLoop"
   *  | "card:<cardId>" | "scene:<scene name>". */
  action?: string;
  /** Slider target: "tempo" | "crossfade" | "level:<cardId>" | "pan:<cardId>". */
  parameter?: string;
  xParameter?: string;
  yParameter?: string;
};

export const maxPerformWidgets = 48;

function text(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value.slice(0, 80) : fallback;
}

export function normalizePerformWidget(value: unknown): PerformWidget | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const widget = value as Partial<PerformWidget>;
  if (typeof widget.id !== "string" || !widget.id) return undefined;
  if (widget.kind !== "pad" && widget.kind !== "slider" && widget.kind !== "xy") return undefined;
  return {
    id: widget.id,
    label: text(widget.label, widget.kind === "pad" ? "Pad" : widget.kind === "slider" ? "Slider" : "XY"),
    kind: widget.kind,
    ...(typeof widget.action === "string" && widget.action ? { action: widget.action.slice(0, 200) } : {}),
    ...(typeof widget.parameter === "string" && widget.parameter ? { parameter: widget.parameter.slice(0, 200) } : {}),
    ...(typeof widget.xParameter === "string" && widget.xParameter ? { xParameter: widget.xParameter.slice(0, 200) } : {}),
    ...(typeof widget.yParameter === "string" && widget.yParameter ? { yParameter: widget.yParameter.slice(0, 200) } : {}),
  };
}

export function normalizePerformWidgets(value: unknown): PerformWidget[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const widgets = value.slice(0, maxPerformWidgets)
    .map(normalizePerformWidget)
    .filter((widget): widget is PerformWidget => Boolean(widget));
  return widgets.length ? widgets : undefined;
}

export function validPerformWidgets(value: unknown) {
  return value === undefined || (Array.isArray(value)
    && value.length <= maxPerformWidgets
    && value.every((widget) => normalizePerformWidget(widget) !== undefined));
}
