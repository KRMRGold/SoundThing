export type DeckSettings = {
  bpm?: number; sync?: boolean; keyLock?: boolean; cue?: boolean;
  gainDb: number; lowDb: number; midDb: number; highDb: number; filter: number;
};
export type Crossfader = {
  a: string[]; b: string[]; position: number;
  decks?: { a: DeckSettings; b: DeckSettings };
};

export const defaultDeck = (): DeckSettings => ({
  gainDb: 0, lowDb: 0, midDb: 0, highDb: 0, filter: 0,
});
export const deckOf = (fader: Crossfader, side: "a" | "b"): DeckSettings =>
  ({ ...defaultDeck(), ...fader.decks?.[side] });

const inRange = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export function validDeck(value: unknown): value is DeckSettings {
  if (!value || typeof value !== "object") return false;
  const deck = value as DeckSettings;
  return inRange(deck.gainDb, -24, 12)
    && inRange(deck.lowDb, -60, 12) && inRange(deck.midDb, -60, 12)
    && inRange(deck.highDb, -60, 12) && inRange(deck.filter, -100, 100)
    && (deck.bpm === undefined || inRange(deck.bpm, 40, 240))
    && [deck.sync, deck.keyLock, deck.cue].every(flag => flag === undefined || typeof flag === "boolean");
}

export function validCrossfader(value: unknown): value is Crossfader {
  if (!value || typeof value !== "object") return false;
  const { a, b, position, decks } = value as Crossfader;
  if (!Array.isArray(a) || !Array.isArray(b) || !Number.isFinite(position) || position < 0 || position > 100) return false;
  if (decks !== undefined && (!decks || !validDeck(decks.a) || !validDeck(decks.b))) return false;
  const ids = [...a, ...b];
  return ids.every(id => typeof id === "string" && !!id) && new Set(ids).size === ids.length;
}

/** DJ filter knob: left = low-pass closing, right = high-pass opening. */
export function deckFilter(deck: DeckSettings): { type: BiquadFilterType; frequency: number } {
  if (deck.filter < 0) return { type: "lowpass", frequency: 18000 * (80 / 18000) ** (-deck.filter / 100) };
  if (deck.filter > 0) return { type: "highpass", frequency: 20 * (8000 / 20) ** (deck.filter / 100) };
  return { type: "lowpass", frequency: 20000 };
}

export function blendGains(faders: Crossfader[], active: ReadonlySet<string>) {
  const gains = new Map<string, number>();
  for (const fader of faders) {
    const { a, b, position } = fader;
    const both = a.some(id => active.has(id)) && b.some(id => active.has(id));
    // Incomplete pairs bypass the crossfade itself, but a deck's own
    // gain/cue still applies so a lone deck can be prepared.
    if (!both && !fader.decks) continue;
    const angle = position * Math.PI / 200;
    for (const side of ["a", "b"] as const) {
      const deck = deckOf(fader, side);
      const cross = !both || deck.cue ? 1
        : side === "a" ? (position === 100 ? 0 : Math.cos(angle)) : Math.sin(angle);
      const gain = cross * 10 ** (deck.gainDb / 20);
      for (const id of fader[side]) gains.set(id, (gains.get(id) ?? 1) * gain);
    }
  }
  return gains;
}

/** First deck (across all crossfaders) containing a card, for EQ/filter. */
export function deckForCard(faders: Iterable<Crossfader>, id: string): DeckSettings | undefined {
  for (const fader of faders) {
    if (fader.a.includes(id)) return deckOf(fader, "a");
    if (fader.b.includes(id)) return deckOf(fader, "b");
  }
  return undefined;
}
