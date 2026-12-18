import { validEffectGainDb } from "./effectGain";

export const eqBandTypes = ["lowshelf", "peaking", "peaking", "highshelf"] as const;
export const eqBandLabels = ["Low shelf", "Peak 1", "Peak 2", "High shelf"] as const;
export const eqBandColors = ["#e0a458", "#7fb069", "#5b8dd9", "#bc6c9f"] as const;
export const minEqFrequency = 20;
export const maxEqFrequency = 20_000;
export const maxEqGainDb = 18;
export const minEqQ = 0.1;
export const maxEqQ = 10;

export type EqBand = { frequency: number; gainDb: number; q: number };
export type EqSettings = {
  type: "eq";
  bands: [EqBand, EqBand, EqBand, EqBand];
  outputGainDb?: number;
  bypass: boolean;
};

export const defaultEq: EqSettings = {
  type: "eq",
  bands: [
    { frequency: 100, gainDb: 0, q: 0.7 },
    { frequency: 400, gainDb: 0, q: 1 },
    { frequency: 1_600, gainDb: 0, q: 1 },
    { frequency: 6_400, gainDb: 0, q: 0.7 },
  ],
  bypass: false,
};

function isEqBand(value: unknown): value is EqBand {
  if (!value || typeof value !== "object") return false;
  const { frequency, gainDb, q } = value as Partial<EqBand>;
  return typeof frequency === "number" && frequency >= minEqFrequency && frequency <= maxEqFrequency
    && typeof gainDb === "number" && Math.abs(gainDb) <= maxEqGainDb
    && typeof q === "number" && q >= minEqQ && q <= maxEqQ;
}

export const defaultMasterEq: EqSettings = { ...defaultEq, bands: defaultEq.bands.map(band => ({ ...band })) as EqSettings["bands"] };

export function masterEqIsDefault(settings: EqSettings) {
  return !settings.bypass && (settings.outputGainDb ?? 0) === 0
    && settings.bands.every((band, index) => band.frequency === defaultEq.bands[index].frequency
      && band.gainDb === 0 && band.q === defaultEq.bands[index].q);
}

export function isEqSettings(value: unknown): value is EqSettings {
  if (!value || typeof value !== "object") return false;
  const { type, bands, outputGainDb, bypass } = value as Partial<EqSettings>;
  return type === "eq" && Array.isArray(bands) && bands.length === eqBandTypes.length
    && bands.every(isEqBand) && validEffectGainDb(outputGainDb) && typeof bypass === "boolean";
}

// RBJ biquad magnitude for one band, matching WebAudio: peaking uses
// alpha = sin(w)/(2Q); shelves ignore Q and fix slope S = 1
// (alpha = sin(w)/2 * sqrt(2)), so shelf gain at the corner is half.
function bandMagnitudeDb(type: typeof eqBandTypes[number], band: EqBand, frequency: number, sampleRate: number) {
  const a = 10 ** (band.gainDb / 40);
  const w0 = 2 * Math.PI * Math.min(band.frequency, sampleRate / 2) / sampleRate;
  const alpha = type === "peaking" ? Math.sin(w0) / (2 * band.q) : Math.sin(w0) / 2 * Math.SQRT2;
  const cos = Math.cos(w0);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (type === "peaking") {
    b0 = 1 + alpha * a; b1 = -2 * cos; b2 = 1 - alpha * a;
    a0 = 1 + alpha / a; a1 = -2 * cos; a2 = 1 - alpha / a;
  } else if (type === "lowshelf") {
    const t = 2 * Math.sqrt(a) * alpha;
    b0 = a * ((a + 1) - (a - 1) * cos + t);
    b1 = 2 * a * ((a - 1) - (a + 1) * cos);
    b2 = a * ((a + 1) - (a - 1) * cos - t);
    a0 = (a + 1) + (a - 1) * cos + t;
    a1 = -2 * ((a - 1) + (a + 1) * cos);
    a2 = (a + 1) + (a - 1) * cos - t;
  } else {
    const t = 2 * Math.sqrt(a) * alpha;
    b0 = a * ((a + 1) + (a - 1) * cos + t);
    b1 = -2 * a * ((a - 1) + (a + 1) * cos);
    b2 = a * ((a + 1) + (a - 1) * cos - t);
    a0 = (a + 1) - (a - 1) * cos + t;
    a1 = 2 * ((a - 1) - (a + 1) * cos);
    a2 = (a + 1) - (a - 1) * cos - t;
  }
  const w = 2 * Math.PI * frequency / sampleRate;
  const cosW = Math.cos(w), cos2W = Math.cos(2 * w), sinW = Math.sin(w), sin2W = Math.sin(2 * w);
  const numRe = b0 + b1 * cosW + b2 * cos2W;
  const numIm = -(b1 * sinW + b2 * sin2W);
  const denRe = a0 + a1 * cosW + a2 * cos2W;
  const denIm = -(a1 * sinW + a2 * sin2W);
  const magnitude = Math.hypot(numRe, numIm) / Math.hypot(denRe, denIm);
  return 20 * Math.log10(Math.max(magnitude, 1e-8));
}

export function eqResponseDb(settings: EqSettings, frequency: number, sampleRate = 48_000) {
  if (settings.bypass) return 0;
  return settings.bands.reduce((sum, band, index) =>
    sum + bandMagnitudeDb(eqBandTypes[index], band, frequency, sampleRate), 0);
}

type ApplyParameter = (param: AudioParam, value: number, glide: number) => void;

export function createEq(context: BaseAudioContext) {
  const input = context.createGain();
  const output = context.createGain();
  const bands = eqBandTypes.map((type) => {
    const filter = context.createBiquadFilter();
    filter.type = type;
    return filter;
  });
  let node: AudioNode = input;
  for (const band of bands) node = node.connect(band);
  node.connect(output);
  return {
    input, output, bands,
    update(settings: EqSettings, apply: ApplyParameter) {
      settings.bands.forEach((band, index) => {
        apply(bands[index].frequency, Math.min(band.frequency, context.sampleRate / 2), 0.008);
        apply(bands[index].gain, band.gainDb, 0.008);
        apply(bands[index].Q, band.q, 0.008);
      });
    },
    dispose() {
      input.disconnect();
      for (const band of bands) band.disconnect();
      output.disconnect();
    },
  };
}
