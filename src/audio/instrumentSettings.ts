export type AmpEnvelope = {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
};

export type InstrumentSettings = AmpEnvelope & {
  rootNote: number;
  polyphony: number;
  hold: "play-through" | "gate" | "loop";
  velocitySensitivity: number;
  tune?: number;
  // Gate length % of the sample region (5-100); omitted = 100 (full).
  gateLength?: number;
};

export const maxTransposeSemitones = 24;

export const minGateLength = 5;
export function validGateLength(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= minGateLength && value <= 100;
}
export function normalizeGateLength(value: unknown): { gateLength?: number } {
  if (typeof value !== "number" || !Number.isFinite(value)) return {};
  const gateLength = Math.max(minGateLength, Math.min(100, value));
  return gateLength < 100 ? { gateLength } : {};
}

export function normalizeTuning(tune: unknown) {
  return typeof tune === "number" && Number.isFinite(tune) && tune !== 0
    ? { tune: Math.max(-maxTransposeSemitones, Math.min(maxTransposeSemitones, tune)) }
    : {};
}

export const defaultPadEnvelope: AmpEnvelope = { attack: 0.001, decay: 0, sustain: 1, release: 0.08 };
export const envelopeKeys = ["attack", "decay", "sustain", "release"] as const;

export function isAmpEnvelope(value: unknown): value is AmpEnvelope {
  return Boolean(value && typeof value === "object" && envelopeKeys.every((key) => {
    const setting = (value as Partial<AmpEnvelope>)[key];
    return typeof setting === "number" && Number.isFinite(setting) && setting >= 0 && setting <= instrumentRanges[key][1];
  }));
}

export const defaultInstrument: InstrumentSettings = {
  rootNote: 60, polyphony: 8, hold: "play-through",
  attack: 0.005, decay: 0.15, sustain: 0.8, release: 0.08, velocitySensitivity: 1,
};

export const instrumentRanges = {
  rootNote: [0, 127], polyphony: [1, 16], attack: [0, 2], decay: [0, 2],
  sustain: [0, 1], release: [0, 2], velocitySensitivity: [0, 1],
} as const;

export function normalizeInstrumentSettings(value: Partial<InstrumentSettings> = {}): InstrumentSettings {
  function read(key: keyof typeof instrumentRanges) {
    const input = value?.[key];
    const [min, max] = instrumentRanges[key];
    return typeof input === "number" && Number.isFinite(input) ? Math.max(min, Math.min(max, input)) : defaultInstrument[key];
  }
  return {
    rootNote: Math.round(read("rootNote")), polyphony: Math.round(read("polyphony")),
    hold: value?.hold === "loop" || value?.hold === "gate" ? value.hold : "play-through",
    attack: read("attack"), decay: read("decay"), sustain: read("sustain"),
    release: read("release"), velocitySensitivity: read("velocitySensitivity"),
    ...normalizeTuning(value?.tune),
    ...normalizeGateLength(value?.gateLength),
  };
}
