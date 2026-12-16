import * as Tone from "tone";
import type { DuckerSettings } from "./routing";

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

export function createDucker(context: BaseAudioContext, initial: DuckerSettings, onParametersChanged?: () => void) {
  const gain = context.createGain();
  const key = context.createGain();
  let settings = initial;
  let processor: AudioWorkletNode | undefined;
  let disposed = false;

  function update(next: DuckerSettings, immediate = false) {
    settings = next;
    if (!processor) return;
    const amount = processor.parameters.get("amount")!;
    const release = processor.parameters.get("release")!;
    if (immediate) {
      amount.value = next.amount / 100;
      release.value = next.releaseMs / 1000;
    } else {
      amount.setTargetAtTime(next.amount / 100, context.currentTime, 0.005);
      release.setTargetAtTime(next.releaseMs / 1000, context.currentTime, 0.01);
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
      processor = Tone.getContext().createAudioWorkletNode("soundthing-sidechain-envelope", { outputChannelCount: [1] });
      processor.onprocessorerror = () => {
        disconnectProcessor();
        reportUnavailable(context);
        onParametersChanged?.();
      };
      update(settings, true);
      // The gain starts at unity. A silent or unavailable key produces zero modulation.
      key.connect(processor);
      processor.connect(gain.gain);
      onParametersChanged?.();
    } catch {
      disconnectProcessor();
      reportUnavailable(context);
    }
  }

  void start();
  return {
    gain, key, update,
    parameter: (id: "amount" | "release") => processor?.parameters.get(id),
    dispose: () => { disposed = true; disconnectProcessor(); },
  };
}
