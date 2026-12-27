import { validEffectGainDb } from "./effectGain";
import { createWorkletNode } from "./workletNode";
import { createSamplePitch } from "./samplePitch";

export const utilityFamilies = ["modulation", "pitch", "transient", "gate"] as const;
export type UtilityFamily = typeof utilityFamilies[number];
export const modulationModes = ["chorus", "flanger", "phaser", "tremolo", "autopan"] as const;
export type UtilityFxSettings = {
  type: "utilityFx"; family: UtilityFamily; mode: typeof modulationModes[number];
  rate: number; depth: number; feedback: number; mix: number;
  semitones: number; fine: number; attack: number; sustain: number;
  threshold: number; range: number; hold: number; release: number;
  outputGainDb?: number; bypass: boolean;
};
const base = { type: "utilityFx" as const, mode: "chorus" as const, rate: 0.8, depth: 45,
  feedback: 15, mix: 50, semitones: 7, fine: 0, attack: 35, sustain: 0,
  threshold: -36, range: 60, hold: 40, release: 120, bypass: false };
export const defaultModulationFx: UtilityFxSettings = { ...base, family: "modulation" };
export const defaultPitchShift: UtilityFxSettings = { ...base, family: "pitch", mix: 50 };
export const defaultTransient: UtilityFxSettings = { ...base, family: "transient", mix: 100 };
export const defaultGate: UtilityFxSettings = { ...base, family: "gate", mix: 100 };
export const utilityDefault = (family: UtilityFamily) => family === "pitch" ? defaultPitchShift
  : family === "transient" ? defaultTransient : family === "gate" ? defaultGate : defaultModulationFx;
/** Modulation/Sequencer parameter id -> settings field, shared by the
 * live mixer binding and Sequencer lock application so they cannot drift. */
export const utilityFxParameterFields = { utilityRate: "rate", utilityDepth: "depth", utilityFeedback: "feedback",
  pitchSemitones: "semitones", pitchFine: "fine", transientAttack: "attack",
  transientSustain: "sustain", gateThreshold: "threshold", gateRange: "range",
  gateHold: "hold", gateRelease: "release" } as const;
const bounded = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
export function isUtilityFxSettings(value: unknown): value is UtilityFxSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<UtilityFxSettings>;
  return s.type === "utilityFx" && utilityFamilies.includes(s.family as UtilityFamily)
    && modulationModes.includes(s.mode as typeof modulationModes[number])
    && bounded(s.rate, 0.05, 12) && bounded(s.depth, 0, 100) && bounded(s.feedback, 0, 85)
    && bounded(s.mix, 0, 100) && bounded(s.semitones, -12, 12) && bounded(s.fine, -100, 100)
    && bounded(s.attack, -100, 100) && bounded(s.sustain, -100, 100)
    && bounded(s.threshold, -72, 0) && bounded(s.range, 0, 80) && bounded(s.hold, 0, 500)
    && bounded(s.release, 5, 2000) && validEffectGainDb(s.outputGainDb) && typeof s.bypass === "boolean";
}
export const utilityLabel = (family: UtilityFamily) => family === "modulation" ? "Modulation FX"
  : family === "pitch" ? "Pitch shifter" : family === "transient" ? "Transient shaper" : "Gate";

const workletUrl = new URL("./utilityFx.worklet.js?no-inline", import.meta.url);
const modules = new WeakMap<BaseAudioContext, Promise<void>>();

export function createUtilityFx(context: BaseAudioContext, initial: UtilityFxSettings, onReady?: () => void) {
  const input = context.createGain(), output = context.createGain(), key = context.createGain();
  let settings = initial, disposed = false;
  let nodes: AudioNode[] = [], oscs: OscillatorNode[] = [], pitch: ReturnType<typeof createSamplePitch> | undefined;
  let processor: AudioWorkletNode | undefined;
  let ready: Promise<void> = Promise.resolve();
  const clear = () => {
    pitch?.dispose(); pitch = undefined;
    for (const osc of oscs) { try { osc.stop(); } catch {} osc.disconnect(); }
    oscs = [];
    for (const node of nodes) node.disconnect();
    nodes = [];
    if (processor) { processor.disconnect(); processor.port.close(); processor = undefined; }
    input.disconnect(); key.disconnect();
  };
  const lfo = (rate: number, amount: number, target: AudioParam, offset?: number) => {
    const osc = context.createOscillator(), gain = context.createGain();
    osc.frequency.value = rate; gain.gain.value = amount;
    osc.connect(gain).connect(target); osc.start(); oscs.push(osc); nodes.push(gain);
    if (offset !== undefined) target.value = offset;
  };
  async function buildWorklet() {
    if (!context.audioWorklet) { input.connect(output); return; }
    try {
      let ready = modules.get(context);
      if (!ready) { ready = context.audioWorklet.addModule(workletUrl.href); modules.set(context, ready); }
      await ready; if (disposed) return;
      processor = createWorkletNode(context, "soundthing-utility-fx", {
        numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [2],
      });
      input.connect(processor, 0, 0); key.connect(processor, 0, 1); processor.connect(output);
      syncParams(); onReady?.();
    } catch { input.connect(output); }
  }
  const syncParams = () => {
    if (!processor) return;
    const p = processor.parameters;
    p.get("mode")!.value = settings.family === "gate" ? 1 : 0;
    p.get("attack")!.setTargetAtTime(settings.attack / 100, context.currentTime, .01);
    p.get("sustain")!.setTargetAtTime(settings.sustain / 100, context.currentTime, .01);
    p.get("threshold")!.setTargetAtTime(10 ** (settings.threshold / 20), context.currentTime, .01);
    p.get("range")!.setTargetAtTime(settings.range, context.currentTime, .01);
    p.get("hold")!.setTargetAtTime(settings.hold / 1000, context.currentTime, .01);
    p.get("release")!.setTargetAtTime(settings.release / 1000, context.currentTime, .01);
  };
  function build() {
    clear();
    if (settings.family === "pitch") {
      pitch = createSamplePitch(context, input, output, settings.semitones + settings.fine / 100);
      return;
    }
    if (settings.family === "transient" || settings.family === "gate") { ready = buildWorklet(); return; }
    const depth = settings.depth / 100;
    if (settings.mode === "tremolo") {
      const gain = context.createGain(); input.connect(gain).connect(output); nodes.push(gain);
      lfo(settings.rate, depth * .45, gain.gain, 1 - depth * .45); return;
    }
    if (settings.mode === "autopan") {
      const pan = context.createStereoPanner(); input.connect(pan).connect(output); nodes.push(pan);
      lfo(settings.rate, depth, pan.pan, 0); return;
    }
    if (settings.mode === "phaser") {
      let node: AudioNode = input;
      const stages: BiquadFilterNode[] = [];
      for (let i = 0; i < 4; i++) {
        const f = context.createBiquadFilter(); f.type = "allpass"; f.Q.value = .7;
        node.connect(f); node = f; stages.push(f); nodes.push(f);
      }
      const fb = context.createGain(); fb.gain.value = settings.feedback / 100 * .7;
      node.connect(fb).connect(stages[0]); node.connect(output); nodes.push(fb);
      for (const f of stages) lfo(settings.rate, depth * 650, f.frequency, 850);
      return;
    }
    const delay = context.createDelay(.08), fb = context.createGain();
    const baseDelay = settings.mode === "chorus" ? .018 : .0035;
    const swing = (settings.mode === "chorus" ? .007 : .0025) * depth;
    delay.delayTime.value = baseDelay; fb.gain.value = settings.feedback / 100 * .75;
    input.connect(delay); delay.connect(fb).connect(delay); delay.connect(output);
    nodes.push(delay, fb); lfo(settings.rate, swing, delay.delayTime, baseDelay);
  }
  build();
  return { input, output, key, get ready() { return ready; },
    update(next: UtilityFxSettings) {
      const rebuild = next.family !== settings.family || next.mode !== settings.mode
        || (next.family === "modulation" && (next.rate !== settings.rate || next.depth !== settings.depth || next.feedback !== settings.feedback));
      settings = next;
      if (rebuild) build();
      else if (next.family === "pitch") pitch?.tune(next.semitones + next.fine / 100);
      else syncParams();
    },
    flush() { /* native tails are short; card wet mute covers mute */ },
    dispose() { disposed = true; clear(); output.disconnect(); },
  };
}
