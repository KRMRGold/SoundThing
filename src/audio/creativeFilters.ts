import * as Tone from "tone";
import { combDampingPole, defaultComb, defaultDraw, defaultFormant, drawBandFrequencies, drawBandGains, formantFrequencies, formantWeights, type CombSettings, type DrawSettings, type FormantSettings } from "./creativeFilterSettings";
import type { FilterSettings } from "./routing";

const workletUrl = new URL("./comb.worklet.js?no-inline", import.meta.url);
const modules = new WeakMap<BaseAudioContext, Promise<void>>();
const unavailable = new WeakSet<BaseAudioContext>();
const listeners = new Set<() => void>();
export function subscribeCombAvailability(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function isCombAvailable() {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  return Boolean(context.audioWorklet) && !unavailable.has(context);
}
function reportUnavailable(context: BaseAudioContext) { unavailable.add(context); listeners.forEach(listener => listener()); }

export function createCreativeFilter(context: BaseAudioContext, initial: FilterSettings, onReady?: () => void) {
  const kind = initial.type;
  const input = context.createGain(), output = context.createGain(), dry = context.createGain(), wet = context.createGain();
  input.connect(dry).connect(output); wet.connect(output);
  dry.gain.value = 1; wet.gain.value = 0;
  let settings = initial, disposed = false, ready = false;
  let processor: AudioWorkletNode | undefined;
  let inputConnected = false;
  const drawBands = kind === "draw" ? drawBandFrequencies.map((frequency) => {
    const filter = context.createBiquadFilter();
    filter.type = "peaking"; filter.frequency.value = frequency; filter.Q.value = 1.1;
    return filter;
  }) : [];
  if (drawBands.length) {
    let head: AudioNode = input;
    for (const filter of drawBands) { head.connect(filter); head = filter; }
    head.connect(wet);
  }
  const bands = kind === "formant" ? formantWeights.map(weight => {
    const filter = context.createBiquadFilter(), level = context.createGain();
    filter.type = "bandpass"; level.gain.value = weight;
    input.connect(filter).connect(level).connect(wet);
    return { filter, level };
  }) : [];
  function apply(param: AudioParam, value: number, immediate: boolean) {
    if (immediate) param.value = value;
    else param.setTargetAtTime(value, context.currentTime, 0.012);
  }
  function mix(value: number, immediate: boolean) {
    const amount = ready ? value / 100 : 0;
    apply(dry.gain, 1 - amount, immediate); apply(wet.gain, amount, immediate);
  }
  function combUpdate(s: CombSettings, immediate: boolean) {
    if (processor) {
      const values = { frequency: s.frequency, feedback: s.feedback / 100, damping: combDampingPole(s.damping), polarity: s.polarity, mode: s.mode === "feedback" ? 1 : 0 };
      for (const [name, value] of Object.entries(values)) {
        const param = processor.parameters.get(name);
        if (param) apply(param, value, immediate || name === "mode" || name === "polarity");
      }
    }
    mix(s.mix, immediate);
  }
  function formantUpdate(s: FormantSettings, immediate: boolean) {
    formantFrequencies(s).forEach((frequency, i) => {
      apply(bands[i].filter.frequency, Math.min(frequency, context.sampleRate / 2 - 1), immediate);
      apply(bands[i].filter.Q, s.focus, immediate);
    });
    mix(s.mix, immediate);
  }
  function drawUpdate(s: DrawSettings, immediate: boolean, morph = s.morph) {
    drawBandGains(s, morph).forEach((gain, i) => apply(drawBands[i].gain, gain, immediate));
    mix(s.mix, immediate);
  }
  function update(next: FilterSettings, immediate = false) {
    settings = next;
    if (kind === "comb") combUpdate(next.comb ?? defaultComb, immediate);
    else if (kind === "draw") drawUpdate(next.draw ?? defaultDraw, immediate);
    else formantUpdate(next.formant ?? defaultFormant, immediate);
  }
  function disconnectProcessor() {
    if (!processor) return;
    if (inputConnected) input.disconnect(processor);
    inputConnected = false; processor.disconnect(); processor.onprocessorerror = null; processor.port.close(); processor = undefined;
  }
  function fail() { ready = false; mix(0, true); disconnectProcessor(); reportUnavailable(context); }
  async function startComb() {
    if (!context.audioWorklet || unavailable.has(context)) return;
    try {
      let loaded = modules.get(context);
      if (!loaded) { loaded = context.audioWorklet.addModule(workletUrl.href); modules.set(context, loaded); }
      await loaded;
      if (disposed) return;
      processor = Tone.getContext().createAudioWorkletNode("soundthing-resonant-comb", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: "explicit", outputChannelCount: [2] });
      processor.onprocessorerror = fail;
      combUpdate(settings.comb ?? defaultComb, true);
      input.connect(processor); inputConnected = true; processor.connect(wet);
      ready = true; update(settings); onReady?.();
    } catch { if (!disposed) fail(); }
  }
  if (kind === "comb") { update(initial, true); void startComb(); }
  else { ready = true; update(initial, true); }
  return { kind, input, output, update,
    // AudioParams a modulator can drive directly. Formant vowel/shift are
    // applied from JS instead (see cardMixer) because band frequencies
    // move nonlinearly with them.
    parameter(id: string) {
      if (kind === "comb") {
        if (id === "mix") return { outputs: [{ param: dry.gain, factor: -0.01 }, { param: wet.gain, factor: 0.01 }] };
        const name = id === "combFrequency" ? "frequency" : id === "combFeedback" ? "feedback" : id === "combDamping" ? "damping" : undefined;
        const param = name ? processor?.parameters.get(name) : undefined;
        if (!param) return undefined;
        return { outputs: [{ param, factor: id === "combFrequency" ? 1 : id === "combFeedback" ? 0.01 : 0.0095 }] };
      }
      if (id === "mix") return { outputs: [{ param: dry.gain, factor: -0.01 }, { param: wet.gain, factor: 0.01 }] };
      if (kind === "draw") return undefined;
      if (id === "formantFocus") return { outputs: bands.map(({ filter }) => ({ param: filter.Q, factor: 1 })) };
      return undefined;
    },
    applyDrawMorph(morph: number) {
      if (kind !== "draw") return;
      drawUpdate(settings.draw ?? defaultDraw, false, morph);
    },
    applyFormant(vowel: number, shift: number) {
      if (kind !== "formant") return;
      const base = settings.formant ?? defaultFormant;
      formantUpdate({ ...base, vowel, shift }, false);
    },
    dispose() {
    disposed = true; disconnectProcessor(); input.disconnect(); dry.disconnect(); wet.disconnect(); output.disconnect();
    for (const { filter, level } of bands) { filter.disconnect(); level.disconnect(); }
    for (const filter of drawBands) filter.disconnect();
  } };
}
