import * as Tone from "tone";
import { createLimiter, defaultMasterLimiter, type MasterLimiterSettings } from "./dynamics";
import { createEq, defaultMasterEq, type EqSettings } from "./eq";
import { RunawayDetector, silentSafetyStats, type MasterSafetyStats, type SafetyTrip } from "./audioSafety";

// Master chain inserted after Tone's destination via Destination.chain:
// volume -> master EQ -> master limiter -> safety stage, so everything
// routed to Master is EQ'd first and limiting catches peaks last. The
// safety stage (masterSafety.worklet.js) adds true-peak limiting with
// lookahead at the same ceiling, non-finite sample sanitizing, runaway
// feedback detection, and the emergency mute gain. Monitor-only paths
// (metronome, tempo audition) feed the safety input directly so the
// mute and ceiling cover them without entering the mix recording.
// Limiter default on, -1 dBTP ceiling: a safety net against clipping,
// not a loudness maximizer, and not a hearing-safety guarantee.
const safetyWorkletUrl = new URL("./masterSafety.worklet.js?no-inline", import.meta.url);

let node: ReturnType<typeof createLimiter> | undefined;
let eqNode: ReturnType<typeof createEq> | undefined;
let volume: GainNode | undefined;
let safetyInput: GainNode | undefined;
let safetyOutput: GainNode | undefined;
let safetyProcessor: AudioWorkletNode | undefined;
let chainedContext: BaseAudioContext | undefined;
let lastSettings = defaultMasterLimiter;
let lastEq = defaultMasterEq;

export type EmergencyMuteState = {
  muted: boolean;
  /** Why the safety stage muted itself; undefined for a manual mute. */
  trip?: SafetyTrip;
  /** Input still pinned: unmuting is refused until it calms down. */
  hot: boolean;
};

let muteState: EmergencyMuteState = { muted: false, hot: false };
const muteListeners = new Set<(state: EmergencyMuteState) => void>();
const statsListeners = new Set<(stats: MasterSafetyStats) => void>();
let latestStats: MasterSafetyStats = silentSafetyStats;
let statsLive = false;
const detector = new RunawayDetector();

function publishMute() {
  for (const listener of muteListeners) listener(muteState);
}

function applyMuteGain() {
  if (!safetyOutput || !chainedContext) return;
  const now = chainedContext.currentTime;
  // Fast out (click-free but immediate), deliberate fade back in so a
  // recovery never slams straight back to full level.
  safetyOutput.gain.setTargetAtTime(muteState.muted ? 0 : 1, now, muteState.muted ? 0.003 : 0.08);
}

/** Emergency mute: silences the final output regardless of card state. */
export function setEmergencyMute(muted: boolean): boolean {
  if (!muted && muteState.trip && !detector.calm) {
    // Recovery must not immediately restore runaway output.
    muteState = { ...muteState, hot: true };
    publishMute();
    return false;
  }
  muteState = { muted, trip: muted ? muteState.trip : undefined, hot: false };
  if (!muted) detector.reset();
  applyMuteGain();
  publishMute();
  return true;
}

export function emergencyMuteState() {
  return muteState;
}

export function subscribeEmergencyMute(listener: (state: EmergencyMuteState) => void) {
  muteListeners.add(listener);
  listener(muteState);
  return () => { muteListeners.delete(listener); };
}

export function subscribeMasterSafetyStats(listener: (stats: MasterSafetyStats) => void) {
  statsListeners.add(listener);
  if (statsLive) listener(latestStats);
  return () => { statsListeners.delete(listener); };
}

export function masterSafetyStatsLive() {
  return statsLive;
}

function onSafetyStats(stats: MasterSafetyStats) {
  latestStats = stats;
  statsLive = true;
  const trip = detector.observe(stats);
  if (trip && !muteState.muted) {
    muteState = { muted: true, trip, hot: true };
    applyMuteGain();
    publishMute();
  } else if (muteState.trip && muteState.hot && detector.calm) {
    muteState = { ...muteState, hot: false };
    publishMute();
  }
  for (const listener of statsListeners) listener(stats);
}

const safetyModules = new WeakMap<BaseAudioContext, Promise<void>>();

function insertSafetyProcessor(context: BaseAudioContext) {
  if (!context.audioWorklet || safetyProcessor) return;
  let ready = safetyModules.get(context);
  if (!ready) {
    ready = context.audioWorklet.addModule(safetyWorkletUrl.href);
    safetyModules.set(context, ready);
  }
  void ready.then(() => {
    if (chainedContext !== context || safetyProcessor || !safetyInput || !safetyOutput) return;
    const processor = Tone.getContext().createAudioWorkletNode("soundthing-master-safety", {
      numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2,
      channelCountMode: "explicit", outputChannelCount: [2],
    }) as AudioWorkletNode;
    processor.port.onmessage = ({ data }) => onSafetyStats(data as MasterSafetyStats);
    safetyInput.disconnect(safetyOutput);
    safetyInput.connect(processor);
    processor.connect(safetyOutput);
    safetyProcessor = processor;
    updateSafetyCeiling(context);
  }).catch(() => { /* placeholder gain keeps mute working without the worklet */ });
}

function updateSafetyCeiling(context: BaseAudioContext) {
  const param = safetyProcessor?.parameters.get("ceilingDb");
  if (!param) return;
  // Limiter off means no ceiling enforcement; sanitizing, detection
  // and the emergency mute stay active either way.
  param.setTargetAtTime(lastSettings.enabled ? lastSettings.ceiling : 12, context.currentTime, 0.01);
}

export function setMasterLimiter(settings: MasterLimiterSettings = lastSettings, eq: EqSettings = lastEq) {
  lastSettings = settings;
  lastEq = eq;
  const context = Tone.getContext().rawContext as BaseAudioContext;
  if (!node || !eqNode || !volume || !safetyInput || !safetyOutput || chainedContext !== context) {
    node = createLimiter(context);
    eqNode = createEq(context);
    volume = context.createGain();
    safetyInput = context.createGain();
    safetyOutput = context.createGain();
    safetyProcessor = undefined;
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
    node.output.connect(safetyInput);
    safetyInput.connect(safetyOutput);
    Tone.connect(safetyOutput, destination.output);
    applyMuteGain();
    insertSafetyProcessor(context);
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
  updateSafetyCeiling(context);
  return node;
}

/** Final audible output, after limiting, true-peak safety and mute. */
export function masterLimiterNode() {
  return safetyOutput;
}

/**
 * Feed for monitor-only audible paths (metronome, tempo audition):
 * covered by the true-peak ceiling and emergency mute, but not by
 * master volume/EQ and not captured in the mix recording.
 */
export function masterSafetyInput() {
  setMasterLimiter();
  return safetyInput!;
}

export function masterLimiterReduction() {
  return (node?.reduction ?? 0) + latestStats.reductionDb;
}
