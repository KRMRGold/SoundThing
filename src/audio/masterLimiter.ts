import * as Tone from "tone";
import { createLimiter, defaultMasterLimiter, type MasterLimiterSettings } from "./dynamics";
import { createEq, defaultMasterEq, type EqSettings } from "./eq";

// Master chain inserted after Tone's destination via Destination.chain:
// volume -> master EQ -> master limiter, so everything routed to Master
// is EQ'd first and the limiter still catches peaks last. Limiter default
// on, -1 dB ceiling: a safety net against clipping, not a loudness
// maximizer. Native DynamicsCompressor has no lookahead, so fast
// transients can overshoot the ceiling slightly.
let node: ReturnType<typeof createLimiter> | undefined;
let eqNode: ReturnType<typeof createEq> | undefined;
let volume: GainNode | undefined;
let chainedContext: BaseAudioContext | undefined;
let lastSettings = defaultMasterLimiter;
let lastEq = defaultMasterEq;

export function setMasterLimiter(settings: MasterLimiterSettings = lastSettings, eq: EqSettings = lastEq) {
  lastSettings = settings;
  lastEq = eq;
  const context = Tone.getContext().rawContext as BaseAudioContext;
  if (!node || !eqNode || !volume || chainedContext !== context) {
    node = createLimiter(context);
    eqNode = createEq(context);
    volume = context.createGain();
    chainedContext = context;
    // Master volume feeds the EQ, which feeds the limiter, so turning
    // up (or boosting a band) still hits the ceiling. Wired manually:
    // Destination.chain(...) would connect eq.input -> eq.output (and
    // limiter input -> output) directly, bypassing the bands/compressor
    // in parallel.
    const destination = Tone.getDestination();
    destination.input.disconnect();
    Tone.connect(destination.input, volume);
    volume.connect(eqNode.input);
    eqNode.output.connect(node.input);
    Tone.connect(node.output, destination.output);
  }
  volume.gain.setTargetAtTime(10 ** ((settings.volumeDb ?? 0) / 20), context.currentTime, 0.01);
  const apply = (param: AudioParam, value: number) => param.setTargetAtTime(value, context.currentTime, 0.01);
  // Bypass flattens every band and the output gain: unity, like effect bypass.
  const effective = eq.bypass
    ? { ...eq, bands: eq.bands.map(band => ({ ...band, gainDb: 0 })) as EqSettings["bands"] }
    : eq;
  eqNode.update(effective, (param, value, glide) => param.setTargetAtTime(value, context.currentTime, glide));
  apply(eqNode.output.gain, eq.bypass ? 1 : 10 ** ((eq.outputGainDb ?? 0) / 20));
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

