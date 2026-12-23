// Linked, reversible sound transformations: a printed sound card
// remembers the card it was rendered from and the recipe, so the
// relationship persists — switch between the rendered loop and the
// live editable source, change the original, re-render in place, or
// branch into a variation. (Make synth has the same idea via its
// origin + Re-analyze + A/B; this is the Print to Sound side.)
export type LinkedTransform = {
  kind: "print";
  /** Card the print was rendered from (may be gone; name survives). */
  sourceCardId: string;
  sourceName: string;
  /** Bars requested for effect/live prints; loop prints use a cycle. */
  bars: number;
  /** 2, 3, … for branches of the same render; absent = the original. */
  branch?: number;
  /** True while switched to the live source (rendered card muted). */
  live?: boolean;
};

export type LinkedTransformAction = "live" | "rendered" | "rerender" | "branch" | "unlink";

export function validLinkedTransform(value: unknown): value is LinkedTransform {
  if (!value || typeof value !== "object") return false;
  const link = value as LinkedTransform;
  return link.kind === "print"
    && typeof link.sourceCardId === "string" && link.sourceCardId.length > 0
    && typeof link.sourceName === "string" && link.sourceName.length > 0
    && typeof link.bars === "number" && Number.isFinite(link.bars)
    && link.bars >= 1 && link.bars <= 64
    && (link.branch === undefined
      || (Number.isInteger(link.branch) && link.branch >= 2 && link.branch <= 999))
    && (link.live === undefined || link.live === true);
}

export function normalizeLinkedTransform(value: unknown): LinkedTransform | undefined {
  if (!validLinkedTransform(value)) return undefined;
  return {
    kind: "print",
    sourceCardId: value.sourceCardId,
    sourceName: value.sourceName,
    bars: Math.round(value.bars),
    ...(value.branch && { branch: value.branch }),
    ...(value.live && { live: true }),
  };
}

/** Next branch number for a source, given every card's link. */
export function nextBranch(links: (LinkedTransform | undefined)[], sourceCardId: string): number {
  const used = links.filter((link) => link?.sourceCardId === sourceCardId)
    .map((link) => link!.branch ?? 1);
  return Math.max(1, ...used) + 1;
}

export function remapLinkedTransform(
  link: LinkedTransform | undefined,
  remap: (id: string) => string,
): LinkedTransform | undefined {
  return link && { ...link, sourceCardId: remap(link.sourceCardId) };
}
