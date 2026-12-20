export type Crossfader = { a: string[]; b: string[]; position: number };

export function validCrossfader(value: unknown): value is Crossfader {
  if (!value || typeof value !== "object") return false;
  const { a, b, position } = value as Crossfader;
  if (!Array.isArray(a) || !Array.isArray(b) || !Number.isFinite(position) || position < 0 || position > 100) return false;
  const ids = [...a, ...b];
  return ids.every(id => typeof id === "string" && !!id) && new Set(ids).size === ids.length;
}

export function blendGains(faders: Crossfader[], active: ReadonlySet<string>) {
  const gains = new Map<string, number>();
  for (const { a, b, position } of faders) {
    // Bypass incomplete pairs, including when a group has been deleted.
    if (!a.some(id => active.has(id)) || !b.some(id => active.has(id))) continue;
    const angle = position * Math.PI / 200;
    for (const id of a) gains.set(id, (gains.get(id) ?? 1) * (position === 100 ? 0 : Math.cos(angle)));
    for (const id of b) gains.set(id, (gains.get(id) ?? 1) * Math.sin(angle));
  }
  return gains;
}
