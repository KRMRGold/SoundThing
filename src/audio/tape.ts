import { validEffectGainDb } from "./effectGain";
import { createWorkletNode } from "./workletNode";

export type TapeSettings = {
  type: "tape";
  /** Playback speed percent; negative is reverse, 0 is scrubbed to a stop. */
  speed: number;
  /** Seconds for speed changes (including Stop/Start) to glide. */
  glide: number;
  /** Bounded random wow/flutter drift, percent. */
  wow: number;
  warmth: number;
  mix: number;
  stopped: boolean;
  /** Stationary grain hold: loops a short captured window. */
  hold: boolean;
  outputGainDb?: number;
  bypass: boolean;
};

export const defaultTape: TapeSettings = {
  type: "tape", speed: 100, glide: 0.8, wow: 18, warmth: 35, mix: 100,
  stopped: false, hold: false, bypass: false,
};

const bounded = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export function isTapeSettings(value: unknown): value is TapeSettings {
  if (!value || typeof value !== "object") return false;
  const { type, speed, glide, wow, warmth, mix, stopped, hold, outputGainDb, bypass } =
    value as Partial<TapeSettings>;
  return type === "tape" && bounded(speed, -200, 200) && bounded(glide, 0.05, 4)
    && bounded(wow, 0, 100) && bounded(warmth, 0, 100) && bounded(mix, 0, 100)
    && typeof stopped === "boolean" && typeof hold === "boolean"
    && validEffectGainDb(outputGainDb) && typeof bypass === "boolean";
}

const workletUrl = new URL("./tape.worklet.js?no-inline", import.meta.url);
const workletModules = new WeakMap<BaseAudioContext, Promise<void>>();

// Variable-speed tape head over a rolling stereo buffer. The worklet
// owns the buffer; until it loads (or if worklets are unavailable) the
// wet path passes dry signal so the card never goes silent by surprise.
export function createTape(context: BaseAudioContext, initial: TapeSettings, onParametersChanged?: () => void) {
  const input = context.createGain();
  const output = context.createGain();
  input.connect(output);
  let settings = initial;
  let processor: AudioWorkletNode | undefined;
  let disposed = false;

  function update(next: TapeSettings, immediate = false) {
    settings = next;
    if (!processor) return;
    const values: Record<string, number> = {
      speed: next.speed / 100, glide: next.glide, wow: next.wow / 100,
      warmth: next.warmth / 100, stopped: next.stopped ? 1 : 0, hold: next.hold ? 1 : 0,
    };
    for (const [name, value] of Object.entries(values)) {
      const param = processor.parameters.get(name)!;
      if (immediate) param.value = value;
      else param.setTargetAtTime(value, context.currentTime, 0.01);
    }
  }

  function disconnectProcessor() {
    if (!processor) return;
    input.disconnect(processor);
    processor.disconnect();
    processor.onprocessorerror = null;
    processor.port.close();
    processor = undefined;
    if (!disposed) input.connect(output);
  }

  async function start() {
    if (!context.audioWorklet) return;
    try {
      let ready = workletModules.get(context);
      if (!ready) {
        ready = context.audioWorklet.addModule(workletUrl.href);
        workletModules.set(context, ready);
      }
      await ready;
      if (disposed) return;
      processor = createWorkletNode(context, "soundthing-tape", {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      });
      processor.onprocessorerror = () => { disconnectProcessor(); onParametersChanged?.(); };
      update(settings, true);
      input.disconnect(output);
      input.connect(processor).connect(output);
      onParametersChanged?.();
    } catch {
      disconnectProcessor();
    }
  }

  const ready = start();
  return {
    ready,
    input, output, update,
    parameter: (name: string) => processor?.parameters.get(name),
    flush: () => processor?.port.postMessage("flush"),
    dispose: () => {
      disposed = true;
      disconnectProcessor();
      input.disconnect();
      output.disconnect();
    },
  };
}
