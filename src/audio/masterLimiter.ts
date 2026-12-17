import * as Tone from "tone";
import { createLimiter, defaultMasterLimiter, type MasterLimiterSettings } from "./dynamics";

// Master limiter inserted after Tone's destination via Destination.chain,
// so everything routed to Master passes through it. Default on, -1 dB
// ceiling: a safety net against clipping, not a loudness maximizer.
// Native DynamicsCompressor has no lookahead, so fast transients can
// overshoot the ceiling slightly; the ceiling is a target, not a guarantee.
let node: ReturnType<typeof createLimiter> | undefined;
let volume: GainNode | undefined;
let chainedContext: BaseAudioContext | undefined;

export function setMasterLimiter(settings: MasterLimiterSettings = defaultMasterLimiter) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  if (!node || !volume || chainedContext !== context) {
    node = createLimiter(context);
    volume = context.createGain();
    chainedContext = context;
    // Master volume feeds the limiter, so turning up still hits the ceiling.
    Tone.getDestination().chain(volume, node.input, node.output);
  }
  volume.gain.setTargetAtTime(10 ** ((settings.volumeDb ?? 0) / 20), context.currentTime, 0.01);
  const apply = (param: AudioParam, value: number) => param.setTargetAtTime(value, context.currentTime, 0.01);
  if (settings.enabled) {
    apply(node.input.ratio, 20);
    node.update({ type: "limiter", ceiling: settings.ceiling, release: 100, bypass: false }, apply);
  } else {
    // Unity: ratio 1, no makeup to cancel.
    apply(node.input.ratio, 1);
    apply(node.input.threshold, 0);
    apply(node.output.gain, 1);
  }
  return node;
}

export function masterLimiterNode() {
  return node?.output;
}

export function masterLimiterReduction() {
  return node?.reduction ?? 0;
}
