import { validEffectGainDb } from "./effectGain";

export const driveModes = ["clip", "saturate"] as const;
export const saturateFlavors = ["tape", "tube", "transistor"] as const;
export type DistortionSettings = { type: "distortion"; drive: number; tone: number; output: number; mix: number; outputGainDb?: number; bypass: boolean;
  mode?: typeof driveModes[number]; flavor?: typeof saturateFlavors[number] };
export const compressorModes = ["standard", "ott"] as const;
export type CompressorSettings = { type: "compressor"; threshold: number; ratio: number; attack: number; release: number; makeup: number; outputGainDb?: number; bypass: boolean;
  mode?: typeof compressorModes[number]; ottDepth?: number; ottTime?: number };
export type LimiterSettings = { type: "limiter"; ceiling: number; release: number; outputGainDb?: number; bypass: boolean };
export type DynamicsSettings = DistortionSettings | CompressorSettings | LimiterSettings;
export type MasterLimiterSettings = { enabled: boolean; ceiling: number; volumeDb?: number };
export const defaultMasterLimiter: MasterLimiterSettings = { enabled: true, ceiling: -1, volumeDb: 0 };
export const minMasterVolumeDb = -60;
export const maxMasterVolumeDb = 12;
export function isMasterLimiterSettings(value: unknown): value is MasterLimiterSettings {
  if (!value || typeof value !== "object") return false;
  const settings = value as Record<string, unknown>;
  return typeof settings.enabled === "boolean" && typeof settings.ceiling === "number"
    && settings.ceiling >= -12 && settings.ceiling <= 0
    && (settings.volumeDb === undefined || (typeof settings.volumeDb === "number"
      && settings.volumeDb >= minMasterVolumeDb && settings.volumeDb <= maxMasterVolumeDb));
}

export const defaultDistortion: DistortionSettings = { type: "distortion", drive: 12, tone: 8_000, output: -6, mix: 100, bypass: false };
export const defaultCompressor: CompressorSettings = { type: "compressor", threshold: -24, ratio: 4, attack: 10, release: 120, makeup: 0, bypass: false };
export const defaultLimiter: LimiterSettings = { type: "limiter", ceiling: -1, release: 100, bypass: false };

export const dynamicsControls = {
  drive: { label: "Drive", min: 0, max: 36, step: 1, unit: "dB" },
  tone: { label: "Tone", min: 300, max: 20_000, step: 100, unit: "Hz" },
  output: { label: "Output level", min: -24, max: 12, step: 1, unit: "dB" },
  mix: { label: "Wet / dry", min: 0, max: 100, step: 1, unit: "%" },
  threshold: { label: "Threshold", min: -60, max: 0, step: 1, unit: "dB" },
  ratio: { label: "Ratio", min: 1, max: 20, step: 0.1, unit: ":1" },
  attack: { label: "Attack", min: 0, max: 200, step: 1, unit: "ms" },
  release: { label: "Release", min: 10, max: 1000, step: 1, unit: "ms" },
  makeup: { label: "Makeup gain", min: 0, max: 24, step: 1, unit: "dB" },
  ottDepth: { label: "Depth", min: 0, max: 100, step: 1, unit: "%" },
  ottTime: { label: "Time", min: 10, max: 400, step: 5, unit: "%" },
  ceiling: { label: "Ceiling", min: -12, max: 0, step: 0.5, unit: "dB" },
} as const;

export const distortionControls = ["drive", "tone", "output", "mix"] as const;
export const compressorControls = ["threshold", "ratio", "attack", "release", "makeup"] as const;
export const ottControls = ["ottDepth", "ottTime", "makeup"] as const;
export const defaultOttDepth = 100;
export const defaultOttTime = 100;
export const limiterControls = ["ceiling", "release"] as const;

export function isDynamicsSettings(value: unknown): value is DynamicsSettings {
  if (!value || typeof value !== "object") return false;
  const settings = value as Record<string, unknown>;
  const controls = settings.type === "distortion" ? distortionControls : settings.type === "compressor" ? compressorControls : settings.type === "limiter" ? limiterControls : undefined;
  const modeOk = settings.mode === undefined
    || (settings.type === "distortion" && driveModes.includes(settings.mode as typeof driveModes[number]))
    || (settings.type === "compressor" && compressorModes.includes(settings.mode as typeof compressorModes[number]));
  const ottOk = (settings.ottDepth === undefined || (typeof settings.ottDepth === "number" && settings.ottDepth >= 0 && settings.ottDepth <= 100))
    && (settings.ottTime === undefined || (typeof settings.ottTime === "number" && settings.ottTime >= 10 && settings.ottTime <= 400));
  return !!controls && typeof settings.bypass === "boolean" && modeOk && ottOk
    && (settings.flavor === undefined || saturateFlavors.includes(settings.flavor as typeof saturateFlavors[number])) && validEffectGainDb(settings.outputGainDb) && controls.every(key => {
    const { min, max } = dynamicsControls[key];
    const field = settings[key];
    return typeof field === "number" && field >= min && field <= max;
  });
}

const dBToGain = (value: number) => 10 ** (value / 20);
const saturation = Float32Array.from({ length: 4097 }, (_, index) => Math.tanh(2 * index / 4096 - 1));

type ApplyParameter = (param: AudioParam, value: number, glide: number) => void;

export function createDistortion(context: BaseAudioContext) {
  const input = context.createGain();
  const shape = context.createWaveShaper();
  shape.curve = saturation;
  shape.oversample = "2x";
  const tone = context.createBiquadFilter();
  tone.type = "lowpass";
  tone.Q.value = Math.SQRT1_2;
  const compensation = context.createGain();
  input.connect(shape).connect(tone).connect(compensation);
  let curveKey = "";
  return {
    input, output: compensation, tone,
    update(settings: DistortionSettings, apply: ApplyParameter) {
      const saturate = settings.mode === "saturate";
      const flavor = settings.flavor ?? "tape";
      const key = saturate ? flavor : "clip";
      if (key !== curveKey) {
        curveKey = key;
        shape.curve = saturate ? Float32Array.from({ length: 4097 }, (_, i) => {
          const x = 2 * i / 4096 - 1;
          return flavor === "tube" ? Math.tanh(x * 1.4 + .12 * x * x) / Math.tanh(1.52)
            : flavor === "transistor" ? Math.max(-1, Math.min(1, x * 1.25 - .18 * x ** 3))
            : Math.tanh(x * 1.2) / Math.tanh(1.2);
        }) : saturation;
      }
      const driveDb = saturate ? settings.drive * .55 : settings.drive;
      apply(input.gain, dBToGain(driveDb), 0.01);
      // Level compensation: saturating gets warmer, not just louder.
      apply(compensation.gain, saturate ? dBToGain(-driveDb * .72) : 1, 0.01);
      apply(tone.frequency, Math.min(settings.tone, context.sampleRate / 2), 0.01);
    },
    dispose() { input.disconnect(); shape.disconnect(); tone.disconnect(); compensation.disconnect(); },
  };
}

// OTT mode: three bands (Linkwitz-Riley style crossovers at 100 Hz and
// 2.5 kHz), each heavily compressed with makeup so quiet detail is
// boosted up while loud peaks are pushed down — upward + downward
// compression per band, the classic OTT glue/punch. Depth blends the
// processed bands against the dry signal; Time scales attack/release.
export const ottCrossovers = [100, 2_500] as const;
// Per band, in series: an upward stage (low threshold, makeup boost, so
// quiet detail rises) into a downward stage (higher threshold, peaks
// pushed down). Gains cancel the native compressor's auto-makeup.
const ottUp = { threshold: -42, ratio: 2, boostDb: 16 };
const ottDown = { threshold: -24, ratio: 4, boostDb: 0 };
const ottStageGain = (stage: typeof ottUp) =>
  dBToGain(stage.boostDb - (-stage.threshold * (1 - 1 / stage.ratio) * 0.6));

export function createCompressor(context: BaseAudioContext) {
  const input = context.createGain();
  const output = context.createGain();
  // Standard path.
  const node = context.createDynamicsCompressor();
  node.knee.value = 0;
  const standardGain = context.createGain();
  input.connect(node).connect(standardGain).connect(output);
  // OTT path: dry blend + three compressed bands.
  const dryGain = context.createGain();
  dryGain.gain.value = 0;
  input.connect(dryGain).connect(output);
  const wetGain = context.createGain();
  wetGain.gain.value = 0;
  wetGain.connect(output);
  const bandComps: DynamicsCompressorNode[] = [];
  const nodes: AudioNode[] = [input, output, node, standardGain, dryGain, wetGain];
  const crossover = (type: BiquadFilterType, frequency: number) => {
    const first = context.createBiquadFilter();
    const second = context.createBiquadFilter();
    for (const filter of [first, second]) {
      filter.type = type; filter.frequency.value = frequency; filter.Q.value = Math.SQRT1_2;
    }
    first.connect(second);
    nodes.push(first, second);
    return { input: first, output: second };
  };
  const bands = [
    crossover("lowpass", ottCrossovers[0]),
    (() => { const low = crossover("highpass", ottCrossovers[0]); const high = crossover("lowpass", ottCrossovers[1]);
      low.output.connect(high.input); return { input: low.input, output: high.output }; })(),
    crossover("highpass", ottCrossovers[1]),
  ];
  for (const band of bands) {
    let head: AudioNode = band.output;
    for (const stage of [ottUp, ottDown]) {
      const comp = context.createDynamicsCompressor();
      comp.threshold.value = stage.threshold;
      comp.ratio.value = stage.ratio;
      comp.knee.value = 12;
      const bandGain = context.createGain();
      bandGain.gain.value = ottStageGain(stage);
      head.connect(comp).connect(bandGain);
      head = bandGain;
      bandComps.push(comp);
      nodes.push(comp, bandGain);
    }
    input.connect(band.input);
    head.connect(wetGain);
  }
  let current: CompressorSettings = defaultCompressor;
  function applyOtt(depth: number, time: number, apply: ApplyParameter) {
    const wet = Math.max(0, Math.min(100, depth)) / 100;
    apply(dryGain.gain, 1 - wet, 0.01);
    apply(wetGain.gain, wet, 0.01);
    const scale = Math.max(10, Math.min(400, time)) / 100;
    for (const comp of bandComps) {
      apply(comp.attack, 0.003 * scale, 0.01);
      apply(comp.release, 0.09 * scale, 0.01);
    }
  }
  return {
    input, output, node,
    update(settings: CompressorSettings, apply: ApplyParameter) {
      current = settings;
      apply(node.threshold, settings.threshold, 0.01);
      apply(node.ratio, settings.ratio, 0.01);
      apply(node.attack, settings.attack / 1000, 0.01);
      apply(node.release, settings.release / 1000, 0.01);
      const ott = settings.mode === "ott";
      apply(standardGain.gain, ott ? 0 : 1, 0.01);
      if (ott) applyOtt(settings.ottDepth ?? defaultOttDepth, settings.ottTime ?? defaultOttTime, apply);
      else { apply(dryGain.gain, 0, 0.01); apply(wetGain.gain, 0, 0.01); }
      // The native compressor adds 60% of the full-scale reduction in dB.
      // Cancel that automatic gain so Makeup gain controls the entire boost.
      // In OTT mode Makeup is plain output gain on the blended result.
      const nativeMakeup = -settings.threshold * (1 - 1 / settings.ratio) * 0.6;
      apply(output.gain, dBToGain(ott ? settings.makeup : settings.makeup - nativeMakeup), 0.01);
    },
    /** Live Depth/Time for modulation, without touching saved settings. */
    setOtt(depth: number, time: number) {
      if (current.mode !== "ott") return;
      applyOtt(depth, time, (param, value, glide) => param.setTargetAtTime(value, context.currentTime, glide));
    },
    dispose() { for (const entry of nodes) entry.disconnect(); },
  };
}

export function createLimiter(context: BaseAudioContext) {
  const input = context.createDynamicsCompressor();
  input.knee.value = 0;
  input.ratio.value = 20;
  input.attack.value = 0;
  const output = context.createGain();
  input.connect(output);
  return {
    input, output,
    get reduction() { return input.reduction; },
    update(settings: LimiterSettings, apply: ApplyParameter) {
      apply(input.threshold, settings.ceiling, 0.01);
      apply(input.release, settings.release / 1000, 0.01);
      // Cancel the native compressor's automatic makeup (see compressor).
      const nativeMakeup = -settings.ceiling * (1 - 1 / 20) * 0.6;
      apply(output.gain, dBToGain(-nativeMakeup), 0.01);
    },
    dispose() { input.disconnect(); output.disconnect(); },
  };
}
