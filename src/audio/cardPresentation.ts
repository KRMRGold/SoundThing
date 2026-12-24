export const cardColors = ["amber", "red", "green", "blue", "purple", "pink", "gray"] as const;
export type CardColor = typeof cardColors[number];
/** One tint per card color, shared by the card border, minimap block,
 * wires from the card, and Pattern Card cells referencing it. */
export const cardColorHex: Record<CardColor, string> = {
  amber: "#c69b56", red: "#d77471", green: "#78b995", blue: "#7caecf",
  purple: "#a697d5", pink: "#d99ab8", gray: "#a6a6a6",
};
export const maxSamplePitch = 12;
export const defaultStereoWidth = 100;
export const maxStereoWidth = 200;
export type CardMix = { crossfader?: import("./crossfader").Crossfader; morph?: import("./morph").MorphSettings; macroXy?: import("./macroXy").MacroXySettings; xyMode?: "morph" | "macro"; stretch?: boolean; pan?: number; width?: number; muted?: boolean; solo?: boolean; samplePitch?: number; scenePinned?: boolean };
export function validStereoWidth(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maxStereoWidth;
}
export function validSamplePitch(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && Math.abs(value) <= maxSamplePitch;
}
export type KnobBookmarks = Record<string, number[]>;
export type CardPresentation = { color?: CardColor; bookmarks?: KnobBookmarks; deviceParentId?: string };
/** Named color groups: a name per card color (e.g. blue = "Drums"). */
export type ColorGroups = Partial<Record<CardColor, string>>;
export function normalizeColorGroups(value: unknown): ColorGroups | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const groups: ColorGroups = {};
  for (const color of cardColors) {
    const name = (value as Record<string, unknown>)[color];
    if (typeof name === "string" && name.trim()) groups[color] = name.trim().slice(0, 40);
  }
  return Object.keys(groups).length ? groups : undefined;
}
export function validBookmarks(value: unknown): value is KnobBookmarks {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length <= 64 && Object.entries(value).every(([key, positions]) =>
      /^[a-zA-Z][a-zA-Z0-9 _-]{0,39}$/.test(key) && Array.isArray(positions) && positions.length <= 8 &&
      positions.every(position => typeof position === "number" && Number.isFinite(position) && Math.abs(position) <= 100000)));
}
export function isCardColor(value: unknown): value is CardColor {
  return cardColors.some(color => color === value);
}
export function validCardMix(value: { pan?: unknown; muted?: unknown; solo?: unknown; scenePinned?: unknown }) {
  return (value.pan === undefined || (typeof value.pan === "number" && Number.isFinite(value.pan) && value.pan >= -1 && value.pan <= 1))
    && (value.muted === undefined || typeof value.muted === "boolean")
    && (value.solo === undefined || typeof value.solo === "boolean")
    && (value.scenePinned === undefined || typeof value.scenePinned === "boolean");
}
