import { validEffectGainDb } from "./effectGain";
import { createWorkletNode } from "./workletNode";
import { defaultBpm } from "./tempo";

export const shufflerDivisions = [4, 8, 16, 32] as const;
export type ShufflerSettings = {
  type: "shuffler";
  /** Slices per bar. */
  division: typeof shufflerDivisions[number];
  /** Percent of slices replaced by another slice from the bar. */
  chance: number;
  /** Percent of slices played backwards. */
  reverse: number;
  /** Deterministic pattern seed: same seed + settings = same shuffle every bar. */
  seed: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultShuffler: ShufflerSettings = {
  type: "shuffler", division: 16, chance: 60, reverse: 15, seed: 7, mix: 100, bypass: false,
};
const bounded = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
export function isShufflerSettings(value: unknown): value is ShufflerSettings {
  if (!value || typeof value !== "object") return false;
  const { type, division, chance, reverse, seed, mix, outputGainDb, bypass } = value as Partial<ShufflerSettings>;
  return type === "shuffler" && shufflerDivisions.includes(division as never)
    && bounded(chance, 0, 100) && bounded(reverse, 0, 100)
    && typeof seed === "number" && Number.isInteger(seed) && seed >= 0 && seed <= 9999
    && bounded(mix, 0, 100) && validEffectGainDb(outputGainDb) && typeof bypass === "boolean";
}
/** Deterministic slice map: for each output slice, source slice + reversed flag. */
export function shufflePattern(settings: Pick<ShufflerSettings, "division" | "chance" | "reverse" | "seed">) {
  let state = (Math.imul(settings.seed + 1, 2654435761) ^ Math.imul(settings.division, 40503)) >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return Array.from({ length: settings.division }, (_, index) => {
    const shuffled = random() * 100 < settings.chance;
    const source = shuffled ? Math.floor(random() * settings.division) : index;
    const reversed = random() * 100 < settings.reverse;
    return { source, reversed };
  });
}
const workletUrl = new URL("./shuffler.worklet.js?no-inline", import.meta.url);
const workletModules = new WeakMap<BaseAudioContext, Promise<void>>();
// Live buffer shuffling: the worklet records each bar while playing the
// previous bar's slices in the seeded pattern (one bar of latency at
// 100% mix; blend Mix down to hear it against the dry input).
export function createShuffler(context: BaseAudioContext, initial: ShufflerSettings,
  onParametersChanged?: () => void, initialBpm = defaultBpm) {
  const input = context.createGain();
  const output = context.createGain();
  input.connect(output);
  let settings = initial;
  let bpm = initialBpm;
  let processor: AudioWorkletNode | undefined;
  let disposed = false;
  function update(next: ShufflerSettings, nextBpm = bpm, immediate = false) {
    settings = next; bpm = nextBpm;
    if (!processor) return;
    const sliceSeconds = 4 * 60 / Math.max(1, bpm) / next.division;
    const values: Record<string, number> = {
      sliceFrames: Math.max(256, Math.round(sliceSeconds * context.sampleRate)),
      division: next.division, chance: next.chance, reverse: next.reverse, seed: next.seed,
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
      processor = createWorkletNode(context, "soundthing-shuffler", {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      });
      processor.onprocessorerror = () => { disconnectProcessor(); onParametersChanged?.(); };
      update(settings, bpm, true);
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
