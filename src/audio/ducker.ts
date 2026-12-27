import * as Tone from "tone";
import { createWorkletNode } from "./workletNode";
import { duckerShapes, type DuckerSettings } from "./routing";
import { defaultBpm } from "./tempo";

const workletUrl = new URL("./ducker.worklet.js?no-inline", import.meta.url);
const workletModules = new WeakMap<BaseAudioContext, Promise<void>>();
const unavailable = new WeakSet<BaseAudioContext>();
const listeners = new Set<() => void>();

function reportUnavailable(context: BaseAudioContext) {
  if (unavailable.has(context)) return;
  unavailable.add(context);
  for (const listen of listeners) listen();
}

export function isSidechainAvailable() {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  return Boolean(context.audioWorklet) && !unavailable.has(context);
}

export function subscribeSidechainAvailability(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function createDucker(context: BaseAudioContext, initial: DuckerSettings, onParametersChanged?: () => void, initialBpm = defaultBpm) {
  const gain = context.createGain();
  const key = context.createGain();
  let settings = initial;
  let bpm = initialBpm;
  let processor: AudioWorkletNode | undefined;
  let disposed = false;

  function update(next: DuckerSettings, nextBpm = bpm, immediate = false) {
    settings = next;
    bpm = nextBpm;
    if (!processor) return;
    const amount = processor.parameters.get("amount")!;
    const release = processor.parameters.get("release")!;
    const mode = processor.parameters.get("mode")!;
    const period = processor.parameters.get("period")!;
    const shape = processor.parameters.get("shape")!;
    const periodSeconds = (next.rhythmBeats ?? 1) * 60 / Math.max(1, bpm);
    if (immediate) {
      amount.value = next.amount / 100;
      release.value = next.releaseMs / 1000;
      mode.value = next.mode === "rhythm" ? 1 : 0;
      period.value = periodSeconds;
      shape.value = Math.max(0, duckerShapes.indexOf(next.rhythmShape ?? "pump"));
    } else {
      amount.setTargetAtTime(next.amount / 100, context.currentTime, 0.005);
      release.setTargetAtTime(next.releaseMs / 1000, context.currentTime, 0.01);
      mode.setTargetAtTime(next.mode === "rhythm" ? 1 : 0, context.currentTime, 0.005);
      period.setTargetAtTime(periodSeconds, context.currentTime, 0.01);
      shape.value = Math.max(0, duckerShapes.indexOf(next.rhythmShape ?? "pump"));
    }
  }

  function disconnectProcessor() {
    if (!processor) return;
    key.disconnect();
    processor.disconnect();
    processor.onprocessorerror = null;
    processor.port.close();
    processor = undefined;
  }

  async function start() {
    if (!context.audioWorklet || unavailable.has(context)) return;
    try {
      let ready = workletModules.get(context);
      if (!ready) {
        ready = context.audioWorklet.addModule(workletUrl.href);
        workletModules.set(context, ready);
      }
      await ready;
      if (disposed) return;
      processor = createWorkletNode(context, "soundthing-sidechain-envelope", { outputChannelCount: [1] });
      processor.onprocessorerror = () => {
        disconnectProcessor();
        reportUnavailable(context);
        onParametersChanged?.();
      };
      update(settings, bpm, true);
      // The gain starts at unity. A silent or unavailable key produces zero modulation.
      key.connect(processor);
      processor.connect(gain.gain);
      onParametersChanged?.();
    } catch {
      disconnectProcessor();
      reportUnavailable(context);
    }
  }

  const ready = start();
  return {
    ready,
    gain, key, update,
    parameter: (id: "amount" | "release") => processor?.parameters.get(id),
    dispose: () => { disposed = true; disconnectProcessor(); },
  };
}
