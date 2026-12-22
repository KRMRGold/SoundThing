import * as Tone from "tone";
import { captureCardOutputs } from "./cardMixer";
import { delaySeconds, type EffectSettings } from "./routing";
import { reverbPresets, isReverbPreset } from "./reverb";
import { encodeWave } from "./sampleEditing";
import { multitapLengthSeconds } from "./bespokeEffects";

export type PrintRouteNode = {
  id: string;
  outputEffectIds?: readonly string[];
  masterOutput?: boolean;
};

/** Terminal sends for a card: follow audio wires downstream; a card
 * that also sends to Master contributes its own send too (parallel dry).
 * Feedback cycles terminate at the visited set; a pure cycle with no
 * terminal taps the starting card. */
export function printTerminalIds(nodes: readonly PrintRouteNode[], startId: string): string[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  if (!byId.has(startId)) return [];
  const terminals: string[] = [];
  const visited = new Set<string>();
  const walk = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    const node = byId.get(id);
    if (!node) return;
    const outputs = (node.outputEffectIds ?? []).filter((output) => byId.has(output));
    if (node.masterOutput || !outputs.length) terminals.push(id);
    for (const output of outputs) walk(output);
  };
  walk(startId);
  return terminals.length ? terminals : [startId];
}

/** Every card downstream of (and including) the start, for tail sizing. */
export function printChainIds(nodes: readonly PrintRouteNode[], startId: string): string[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id) || !byId.has(id)) return;
    seen.add(id);
    for (const output of byId.get(id)!.outputEffectIds ?? []) walk(output);
  };
  walk(startId);
  return [...seen];
}

/** Seconds of effect tail worth keeping after the printed cycle. */
export function printTailSeconds(effects: readonly EffectSettings[], bpm: number): number {
  let tail = 0;
  for (const effect of effects) {
    if (effect.bypass) continue;
    if (effect.type === "delay") {
      const feedback = Math.min(0.95, Math.max(0, effect.feedback / 100));
      const repeats = feedback > 0.01 ? Math.min(12, Math.log(0.01) / Math.log(feedback)) : 1;
      tail = Math.max(tail, delaySeconds(effect.beats, bpm) * repeats);
    } else if (effect.type === "reverb") {
      const seconds = isReverbPreset(effect.impulse)
        ? reverbPresets[effect.impulse].seconds
        : Math.max(0, effect.impulse.end - effect.impulse.start);
      tail = Math.max(tail, seconds * (effect.decay / 100) + effect.preDelayMs / 1000);
    } else if (effect.type === "multitap") {
      const feedback = Math.min(0.95, Math.max(0, effect.feedback / 100));
      const repeats = feedback > 0.01 ? Math.min(8, Math.log(0.01) / Math.log(feedback)) : 1;
      tail = Math.max(tail, multitapLengthSeconds(effect, bpm) * repeats);
    } else if (effect.type === "resonator" || effect.type === "physical") {
      tail = Math.max(tail, effect.decay);
    } else if (effect.type === "tape" || effect.type === "shuffler" || effect.type === "granulator" || effect.type === "bitcrush" || effect.type === "noisify" || effect.type === "vocoder" || effect.type === "spectral" || effect.type === "wavefolder" || effect.type === "repeater" || effect.type === "freqShift" || effect.type === "granularDelay" || effect.type === "crossSynth") {
      tail = Math.max(tail, 1);
    }
  }
  return Math.min(8, tail);
}

const captureUrl = new URL("./loopCapture.worklet.js?no-inline", import.meta.url);
const modules = new WeakMap<AudioContext, Promise<void>>();

/** Capture the summed terminal sends for `seconds`, starting after
 * `warmupSeconds` (so effect tails reach steady state first). */
export async function capturePrintedOutput(terminalIds: readonly string[] | "master",
  warmupSeconds: number, seconds: number, peakCap?: number):
  Promise<{ blob: Blob; peak: number; channels: Float32Array[]; sampleRate: number }> {
  const tone = Tone.getContext();
  const context = tone.rawContext as AudioContext;
  if (!context.audioWorklet) throw new Error("Print to Sound needs a browser with AudioWorklet support.");
  await Tone.start();
  let module = modules.get(context);
  if (!module) {
    module = context.audioWorklet.addModule(captureUrl.href).catch((error: unknown) => {
      modules.delete(context);
      throw error;
    });
    modules.set(context, module);
  }
  await module;
  const tap = terminalIds === "master"
    ? (() => { const input = context.createGain();
        Tone.connect(Tone.getDestination(), input as never);
        return { input, dispose: () => { Tone.disconnect(Tone.getDestination(), input as never); input.disconnect(); } }; })()
    : captureCardOutputs(terminalIds);
  const start = Math.ceil((context.currentTime + 0.05 + warmupSeconds) * context.sampleRate);
  const end = start + Math.round(seconds * context.sampleRate);
  const recorder = tone.createAudioWorkletNode("soundthing-loop-capture", {
    channelCount: 2, channelCountMode: "explicit", outputChannelCount: [1],
    processorOptions: { start, end },
  });
  try {
    return await new Promise((resolve, reject) => {
      const chunks: Float32Array[][] = [];
      let frames = 0;
      recorder.onprocessorerror = () => reject(new Error("The browser could not finish printing this card."));
      recorder.port.onmessage = ({ data }: MessageEvent<{ type: string; channels?: Float32Array[] }>) => {
        if (data.type === "samples" && data.channels) {
          chunks.push(data.channels);
          frames += data.channels[0].length;
        }
        if (data.type !== "finished") return;
        const audio = [new Float32Array(frames), new Float32Array(frames)];
        let offset = 0;
        let peak = 0;
        for (const channels of chunks) {
          audio[0].set(channels[0], offset);
          audio[1].set(channels[1], offset);
          for (const channel of channels) {
            for (const sample of channel) peak = Math.max(peak, Math.abs(sample));
          }
          offset += channels[0].length;
        }
        // Recursive rewriting feeds the capture back into itself, so cap
        // the peak to keep generations from growing without bound.
        if (peakCap && peak > peakCap) {
          const scale = peakCap / peak;
          for (const channel of audio) for (let i = 0; i < channel.length; i++) channel[i] *= scale;
          peak = peakCap;
        }
        resolve({ blob: encodeWave(audio, context.sampleRate, true), peak, channels: audio, sampleRate: context.sampleRate });
      };
      tap.input.connect(recorder);
      recorder.connect(context.destination);
    });
  } finally {
    tap.dispose();
    recorder.disconnect();
    recorder.port.close();
  }
}
