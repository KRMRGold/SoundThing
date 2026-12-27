import { validEffectGainDb } from "./effectGain";
import { createWorkletNode } from "./workletNode";

export type GranulatorSettings = {
  type: "granulator";
  /** Grain length in milliseconds. */
  size: number;
  /** Grains spawned per second. */
  density: number;
  /** How far behind the live edge grains read, in milliseconds. */
  position: number;
  /** Base grain pitch in semitones. */
  pitch: number;
  /** Random pitch + position spray, percent. */
  variation: number;
  /** Random stereo placement, percent. */
  spread: number;
  /** Hold the buffer still: grains keep reading the same moment. */
  freeze: boolean;
  /** SeaOfGrains mode: slow swells breathe density/position/size. */
  sea?: boolean;
  /** Swell depth, percent (Sea mode). */
  swell?: number;
  /** LooperGranulator mode: grains feed back into the buffer, so the
   * loop granulates itself and keeps evolving after the input stops. */
  looper?: boolean;
  /** How much grain output is written back, percent (Looper mode). */
  feedback?: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultGranulator: GranulatorSettings = {
  type: "granulator", size: 120, density: 18, position: 400, pitch: 0,
  variation: 25, spread: 60, freeze: false, mix: 100, bypass: false,
};
const bounded = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
export function isGranulatorSettings(value: unknown): value is GranulatorSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<GranulatorSettings>;
  return s.type === "granulator" && bounded(s.size, 20, 500) && bounded(s.density, 1, 60)
    && bounded(s.position, 50, 3000) && bounded(s.pitch, -12, 12)
    && bounded(s.variation, 0, 100) && bounded(s.spread, 0, 100)
    && typeof s.freeze === "boolean" && (s.sea === undefined || typeof s.sea === "boolean")
    && (s.swell === undefined || bounded(s.swell, 0, 100))
    && (s.looper === undefined || typeof s.looper === "boolean")
    && (s.feedback === undefined || bounded(s.feedback, 0, 95)) && bounded(s.mix, 0, 100)
    && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
/** Expected overlapping grains; drives loudness compensation. */
export function grainOverlap(settings: Pick<GranulatorSettings, "size" | "density">) {
  return settings.size / 1000 * settings.density;
}
export function grainGain(settings: Pick<GranulatorSettings, "size" | "density">) {
  return 1.4 / Math.sqrt(Math.max(1, grainOverlap(settings)));
}
const workletUrl = new URL("./granulator.worklet.js?no-inline", import.meta.url);
const workletModules = new WeakMap<BaseAudioContext, Promise<void>>();
// Live granular cloud: the worklet keeps a 4s ring buffer of the input
// and spawns windowed grains behind the live edge (or around the frozen
// moment when Freeze is on), each optionally pitch-shifted and panned.
export function createGranulator(context: BaseAudioContext, initial: GranulatorSettings,
  onParametersChanged?: () => void) {
  const input = context.createGain();
  const output = context.createGain();
  input.connect(output);
  let settings = initial;
  let processor: AudioWorkletNode | undefined;
  let disposed = false;
  function update(next: GranulatorSettings, immediate = false) {
    settings = next;
    if (!processor) return;
    const values: Record<string, number> = {
      size: next.size, density: next.density, position: next.position,
      pitch: next.pitch, variation: next.variation, spread: next.spread,
      freeze: next.freeze ? 1 : 0, sea: next.sea ? 1 : 0, swell: next.swell ?? 60,
      looper: next.looper ? 1 : 0, feedback: next.feedback ?? 70,
    };
    for (const [name, value] of Object.entries(values)) {
      const param = processor.parameters.get(name)!;
      if (immediate) param.value = value; else param.setTargetAtTime(value, context.currentTime, 0.01);
    }
  }
  function disconnectProcessor() {
    if (!processor) return;
    input.disconnect(processor); processor.disconnect();
    processor.onprocessorerror = null; processor.port.close(); processor = undefined;
    if (!disposed) input.connect(output);
  }
  async function start() {
    if (!context.audioWorklet) return;
    try {
      let ready = workletModules.get(context);
      if (!ready) { ready = context.audioWorklet.addModule(workletUrl.href); workletModules.set(context, ready); }
      await ready;
      if (disposed) return;
      processor = createWorkletNode(context, "soundthing-granulator", {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      });
      processor.onprocessorerror = () => { disconnectProcessor(); onParametersChanged?.(); };
      update(settings, true);
      input.disconnect(output);
      input.connect(processor).connect(output);
      onParametersChanged?.();
    } catch { disconnectProcessor(); }
  }
  const ready = start();
  return {
    ready,
    input, output, update,
    parameter: (name: string) => processor?.parameters.get(name),
    flush: () => processor?.port.postMessage("flush"),
    dispose: () => { disposed = true; disconnectProcessor(); input.disconnect(); output.disconnect(); },
  };
}
