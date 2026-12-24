import type { SoundThingData } from "./cardTypes";
import type { MacroParameter } from "./audio/device";
import { defaultStereoWidth } from "./audio/cardPresentation";
import { effectParameterTarget, filterUsesGain, filterUsesResonance } from "./audio/routing";
import { parameterRegistry, targetParameters, type ParameterId } from "./audio/modulation";
import { applyEffectParameter } from "./audio/effectSequencer";
import { parameterPosition } from "./audio/performanceControls";
import type { MorphCardState, MorphState } from "./audio/morph";
import { normalizeRackSequence, normalizeSequencerSettings, rackRollFromSteps } from "./audio/sequencer";

export function parameterTarget(data?: SoundThingData) {
  if (data?.morph) return "morph" as const;
  if (data?.macroXy) return "macroXy" as const;
  if (data?.device) return "device" as const;
  if (data?.effect) return effectParameterTarget(data.effect);
  if (data?.pattern) return "chain" as const;
  if (data?.modulator?.type === "lfo") return "modulator" as const;
  if (data?.modulator?.type === "envelope") return "envelope" as const;
  if (data?.sourceId) return "sound" as const;
}

export function availableTargetParameters(data?: SoundThingData) {
  const kind = parameterTarget(data);
  if (!kind) return [];
  const effect = data?.effect;
  if (effect && "cutoff" in effect) {
    if (effect.type === "comb") return ["combFrequency", "combFeedback", "combDamping", "mix", "outputGain"] as ParameterId[];
    if (effect.type === "formant") return ["vowel", "formantShift", "formantFocus", "mix", "outputGain"] as ParameterId[];
    return targetParameters(kind).filter(p =>
      (p !== "resonance" || filterUsesResonance(effect.type))
      && (p !== "filterGain" || filterUsesGain(effect.type))
      && !["combFrequency", "combFeedback", "combDamping", "vowel", "formantShift", "formantFocus", "mix"].includes(p));
  }
  if (kind === "sound") {
    // ADSR belongs to merged sound cards (drum pads keep per-pad envelopes);
    // Start/End apply to sample and instrument cards, not rack slices.
    return targetParameters(kind).filter(p =>
      (data?.instrument || !["attack", "decay", "sustain", "envRelease", "gateLength"].includes(p))
      && (!data?.rack || !["sampleStart", "sampleEnd"].includes(p)));
  }
  if (effect?.type === "utilityFx") {
    const byFamily = { modulation: ["utilityRate","utilityDepth","utilityFeedback","mix","outputGain"],
      pitch: ["pitchSemitones","pitchFine","mix","outputGain"],
      transient: ["transientAttack","transientSustain","mix","outputGain"],
      gate: ["gateThreshold","gateRange","gateHold","gateRelease","mix","outputGain"] } as const;
    return [...byFamily[effect.family]] as ParameterId[];
  }
  if (effect?.type === "reverb" && effect.dry === undefined) {
    return targetParameters(kind).filter(p => p !== "dry");
  }
  return targetParameters(kind);
}


// --- Dream Synth device helpers ---
export function applyParameterPositionToData(data: SoundThingData, parameter: ParameterId, position: number): SoundThingData {
  const at = Math.max(0, Math.min(100, position));
  const value = (param: ParameterId) => {
    const spec = parameterRegistry[param];
    return spec.scale === "log" && spec.min > 0
      ? spec.min * (spec.max / spec.min) ** (at / 100)
      : spec.min + (spec.max - spec.min) * at / 100;
  };
  if (data.morph && (parameter === "morphX" || parameter === "morphY")) {
    return { ...data, morph: { ...data.morph, [parameter === "morphX" ? "x" : "y"]: at } };
  }
  if (data.macroXy && (parameter === "macroX" || parameter === "macroY")) {
    return { ...data, macroXy: { ...data.macroXy, [parameter === "macroX" ? "x" : "y"]: at } };
  }
  if (data.macroXy?.knobs && /^macro[1-4]$/.test(parameter)) {
    const index = Number(parameter.slice(5)) - 1;
    return { ...data, macroXy: { ...data.macroXy,
      knobs: data.macroXy.knobs.map((knob, i) => i === index ? { ...knob, value: at } : knob) } };
  }
  if (data.device && /^macro[1-4]$/.test(parameter)) {
    const index = Number(parameter.slice(5)) - 1;
    return { ...data, device: { ...data.device,
      macros: data.device.macros.map((macro, i) => i === index ? { ...macro, value: at } : macro) } };
  }
  if (data.pattern && parameter.startsWith("chain")) {
    const pattern = { ...data.pattern };
    if (parameter === "chainSpeed") pattern.speed = Math.round(value("chainSpeed")) === 100 ? undefined : Math.round(value("chainSpeed"));
    else if (parameter === "chainChance") pattern.chance = Math.round(at) >= 100 ? undefined : Math.round(at);
    else if (parameter === "chainSwing") pattern.swing = Math.round(at / 2) || undefined;
    else if (parameter === "chainGate") pattern.gate = Math.round(value("chainGate")) >= 100 ? undefined : Math.round(value("chainGate"));
    return { ...data, pattern };
  }
  if (data.effect) return { ...data, effect: applyEffectParameter(data.effect, parameter, at) };
  if (data.modulator?.type === "lfo") {
    return { ...data, modulator: parameter === "lfoRate"
      ? { ...data.modulator, rateMode: "hz" as const, hz: value("lfoRate") }
      : parameter === "lfoSmooth" ? { ...data.modulator, smooth: Math.round(at) || undefined }
      : { ...data.modulator, depth: at } };
  }
  if (data.modulator?.type === "envelope") {
    return { ...data, modulator: parameter === "envFollowerAttack"
      ? { ...data.modulator, attackMs: Math.round(value("envFollowerAttack")) }
      : parameter === "envFollowerRelease" ? { ...data.modulator, releaseMs: Math.round(value("envFollowerRelease")) }
      : { ...data.modulator, gain: Math.round(value("envFollowerGain")) } };
  }
  if (!data.sourceId) return data;
  switch (parameter) {
    case "level": return { ...data, volumeDb: Math.round(value("level")) };
    case "samplePitch": return { ...data, samplePitch: Math.round(value("samplePitch")) || undefined };
    case "pan": return { ...data, pan: value("pan") };
    case "width": return { ...data, width: Math.round(at * 2) };
    case "sampleStart": return { ...data,
      sampleStart: Math.min(at / 100 * data.duration, Math.max(0, data.sampleEnd - 0.01)) };
    case "sampleEnd": return { ...data,
      sampleEnd: Math.max(at / 100 * data.duration, Math.min(data.duration, data.sampleStart + 0.01)) };
    case "attack": case "decay": case "sustain": case "envRelease": case "gateLength": {
      if (!data.instrument) return data;
      const instrument = { ...data.instrument };
      if (parameter === "attack") instrument.attack = value("attack") / 1000;
      else if (parameter === "decay") instrument.decay = value("decay") / 1000;
      else if (parameter === "sustain") instrument.sustain = at / 100;
      else if (parameter === "envRelease") instrument.release = value("envRelease") / 1000;
      else instrument.gateLength = Math.max(5, Math.round(at));
      return { ...data, instrument };
    }
    default: return data;
  }
}

/** Current normalized 0..100 position of a parameter, for macro defaults. */
export function currentParameterPosition(data: SoundThingData, parameter: MacroParameter): number {
  if (/^macro[1-4]$/.test(parameter)) {
    const index = Number(parameter.slice(5)) - 1;
    return data.device?.macros[index]?.value ?? data.macroXy?.knobs?.[index]?.value ?? 50;
  }
  if (parameter === "morphX") return data.morph?.x ?? 50;
  if (parameter === "morphY") return data.morph?.y ?? 50;
  if (parameter === "macroX") return data.macroXy?.x ?? 50;
  if (parameter === "macroY") return data.macroXy?.y ?? 50;
  const param = parameter as ParameterId;
  const pos = (value: number | undefined) => value === undefined || !Number.isFinite(value)
    ? 50 : parameterPosition(param, value) * 100;
  const effect = data.effect as unknown as Record<string, unknown> | undefined;
  if (effect) {
    if (param === "outputGain") return pos((effect.outputGainDb as number) ?? 0);
    if (param === "mix") {
      const comb = effect.comb as { mix?: number } | undefined;
      const formant = effect.formant as { mix?: number } | undefined;
      return pos((effect.mix as number) ?? comb?.mix ?? formant?.mix);
    }
    const field: Partial<Record<ParameterId, string>> = {
      cutoff: "cutoff", resonance: "resonance", filterGain: "gainDb", feedback: "feedback",
      dry: "dry", preDelay: "preDelayMs", amount: "amount", release: "releaseMs", drive: "drive",
      tone: "tone", threshold: "threshold", ratio: "ratio", dynamicsAttack: "attack",
      dynamicsRelease: "release", makeup: "makeup", ceiling: "ceiling", ottDepth: "ottDepth", ottTime: "ottTime",
      resonatorDecay: "decay", resonatorDamping: "damping", resonatorBrightness: "brightness",
      tapeSpeed: "speed", tapeGlide: "glide", tapeWow: "wow", tapeWarmth: "warmth",
      synthAttack: "attack", synthDecay: "decay", synthSustain: "sustain", synthRelease: "release",
      synthBrightness: "brightness", synthNoise: "noise", synthTransient: "transient", shuffleChance: "chance", shuffleReverse: "reverse",
      grainSize: "size", grainDensity: "density", grainPosition: "position", grainPitch: "pitch",
      tapSpacing: "spacing", tapDecay: "decay", crushRate: "rate", crushBits: "bits",
      noiseAmount: "amount", noiseColor: "color", echoRepeats: "repeats", echoDecay: "decay",
      echoTranspose: "transpose", grainSwell: "swell", grainFeedback: "feedback",
      vocoderPitch: "pitch", vocoderFormant: "formant", noteFxOctaves: "octaves", noteFxGate: "gate",
      spectralTime: "time", spectralSpread: "spread", foldDrive: "drive", foldSymmetry: "symmetry",
      repeatChance: "chance", repeatCount: "repeats",
      shiftHz: "shiftHz", grainDelayTime: "time", grainDelaySize: "size",
      grainDelayPitch: "pitch", grainDelaySpray: "spray", crossAmount: "amount",
      physicalPitch: "pitch", physicalDecay: "decay", physicalBright: "brightness",
      busLevel: "levelDb", busPan: "pan", busWidth: "width",
      liveGain: "gainDb", liveGate: "gateDb", liveMonitor: "monitorDb",
      tapCount: "taps", tapSpread: "spread", grainVariation: "variation", grainSpread: "spread",
      vocoderDrive: "drive", vocoderRelease: "release", repeatReverse: "reverse",
      grainDelayDensity: "density", crossRelease: "release", physicalExcite: "excite",
      noteFxStrum: "strumMs", noteFxVelocity: "velocityCurve",
      utilityRate: "rate", utilityDepth: "depth", utilityFeedback: "feedback",
      pitchSemitones: "semitones", pitchFine: "fine", transientAttack: "attack",
      transientSustain: "sustain", gateThreshold: "threshold", gateRange: "range",
      gateHold: "hold", gateRelease: "release",
    };
    const eq = /^eqBand([1-4])(Frequency|Gain|Q)$/.exec(param);
    if (eq && Array.isArray(effect.bands)) {
      const band = effect.bands[Number(eq[1]) - 1] as { frequency: number; gainDb: number; q: number };
      return pos(eq[2] === "Frequency" ? band?.frequency : eq[2] === "Q" ? band?.q : band?.gainDb);
    }
    if (param === "combFrequency" || param === "combFeedback" || param === "combDamping") {
      const comb = effect.comb as Record<string, number> | undefined;
      return pos(comb?.[{ combFrequency: "frequency", combFeedback: "feedback", combDamping: "damping" }[param]]);
    }
    if (param === "vowel" || param === "formantShift" || param === "formantFocus") {
      const formant = effect.formant as Record<string, number> | undefined;
      return pos(formant?.[{ vowel: "vowel", formantShift: "shift", formantFocus: "focus" }[param]]);
    }
    const key = field[param];
    return key ? pos(effect[key] as number) : 50;
  }
  if (data.pattern && param.startsWith("chain")) {
    if (param === "chainSpeed") return pos(data.pattern.speed ?? 100);
    if (param === "chainChance") return data.pattern.chance ?? 100;
    if (param === "chainSwing") return (data.pattern.swing ?? 0) * 2;
    return pos(data.pattern.gate ?? 100);
  }
  if (data.modulator?.type === "lfo") {
    return param === "lfoRate" ? pos(data.modulator.hz)
      : param === "lfoSmooth" ? data.modulator.smooth ?? 0 : data.modulator.depth;
  }
  if (data.modulator?.type === "envelope") {
    return param === "envFollowerAttack" ? pos(data.modulator.attackMs)
      : param === "envFollowerRelease" ? pos(data.modulator.releaseMs) : pos(data.modulator.gain);
  }
  switch (param) {
    case "level": return pos(data.volumeDb);
    case "samplePitch": return pos(data.samplePitch ?? 0);
    case "pan": return pos(data.pan ?? 0);
    case "width": return (data.width ?? defaultStereoWidth) / 2;
    case "sampleStart": return data.duration ? data.sampleStart / data.duration * 100 : 0;
    case "sampleEnd": return data.duration ? data.sampleEnd / data.duration * 100 : 100;
    case "attack": return pos((data.instrument?.attack ?? 0) * 1000);
    case "decay": return pos((data.instrument?.decay ?? 0) * 1000);
    case "sustain": return (data.instrument?.sustain ?? 0) * 100;
    case "envRelease": return pos((data.instrument?.release ?? 0) * 1000);
    case "gateLength": return data.instrument?.gateLength ?? 100;
    default: return 50;
  }
}

/** Range so a macro at `value` currently drives a target at `current`. */
export function macroRangeFor(current: number, value: number): { min: number; max: number } {
  const p = Math.max(0, Math.min(100, current));
  const v = Math.max(0, Math.min(100, value));
  if (v <= 0) return { min: p, max: 100 };
  if (v >= 100) return { min: 0, max: p };
  const width = Math.min(100, p * 100 / v, (100 - p) * 100 / (100 - v));
  const min = p - width * v / 100;
  // Round so float dust (max 100.0000001) never fails range validation.
  const round2 = (value: number) => Math.round(value * 100) / 100;
  return { min: round2(Math.max(0, min)), max: round2(Math.min(100, min + width)) };
}

// --- Preset morph capture / apply ---

/** A card can join a morph capture when it exposes continuous knob
 * positions, Device macros, or mutable steps. Morph/Crossfader/Chain and
 * pattern/envelope modulators have neither and are skipped. */
export function morphCaptureCard(data: SoundThingData): MorphCardState | undefined {
  if (data.morph || data.macroXy || data.crossfader || data.pattern) return undefined;
  const params: MorphCardState["params"] = {};
  for (const parameter of availableTargetParameters(data)) {
    params[parameter] = Math.round(currentParameterPosition(data, parameter) * 100) / 100;
  }
  const steps = data.sequencer?.rows.map((row) => [...row.steps]);
  const rackSteps = data.rack?.sequence?.steps.map((pads) => [...pads]);
  if (!Object.keys(params).length && !steps?.length && !rackSteps?.length) return undefined;
  return { params, ...(steps?.length && { steps }), ...(rackSteps?.length && { rackSteps }) };
}

export function captureMorphState(
  cards: readonly { id: string; data: SoundThingData }[],
): MorphState {
  const state: MorphState = {};
  for (const card of cards) {
    const captured = morphCaptureCard(card.data);
    if (captured) state[card.id] = captured;
  }
  return state;
}

/** Apply one captured/blended/mutated card state. Start+End move
 * together (applying either alone clamps against the other's old
 * position); steps only apply when `withSteps` (mutation / return),
 * never while XY-blending. */
export function applyMorphCardState(
  data: SoundThingData, card: MorphCardState, withSteps = false,
): SoundThingData {
  let next = data;
  const { sampleStart, sampleEnd, ...rest } = card.params;
  if (sampleStart !== undefined && sampleEnd !== undefined && next.sourceId && next.duration > 0) {
    const start = Math.max(0, Math.min(sampleStart, sampleEnd - 0.1)) / 100 * next.duration;
    const end = Math.max(sampleEnd, sampleStart + 0.1) / 100 * next.duration;
    const fullLoop = next.loopStart === next.sampleStart && next.loopEnd === next.sampleEnd;
    next = { ...next, sampleStart: start, sampleEnd: Math.min(next.duration, end),
      ...(fullLoop && { loopStart: start, loopEnd: Math.min(next.duration, end) }) };
  } else {
    if (sampleStart !== undefined) next = applyParameterPositionToData(next, "sampleStart", sampleStart);
    if (sampleEnd !== undefined) next = applyParameterPositionToData(next, "sampleEnd", sampleEnd);
  }
  for (const [parameter, position] of Object.entries(rest) as [ParameterId, number][]) {
    next = applyParameterPositionToData(next, parameter, position);
  }
  if (withSteps && card.steps?.length && next.sequencer) {
    // Per-row lengths: polymeter rows keep their own cycle, metadata
    // arrays resize with them, lock values follow on/off steps, and
    // a piano roll clears so the mutated steps are what sounds.
    const rows = next.sequencer.rows.map((row, index) => {
      const captured = card.steps![index];
      if (!captured) return row;
      const length = Math.max(1, Math.min(256, captured.length));
      const steps = Array.from({ length }, (_, step) => captured[step] ?? false);
      const resize = <T,>(values: T[] | undefined) => values
        ? Array.from({ length }, (_, step) => values[step] ?? null) as T[] : undefined;
      return { ...row, length, steps, roll: undefined,
        velocities: resize(row.velocities), offsets: resize(row.offsets),
        durations: resize(row.durations), gates: resize(row.gates),
        ...(row.effect?.mode === "lock" && { effect: { ...row.effect,
          locks: steps.map((on, step) => on
            ? row.effect!.locks?.[step] ?? row.effect!.lockValue ?? 75 : null) } }) };
    });
    next = { ...next, sequencer: normalizeSequencerSettings({ ...next.sequencer,
      length: Math.max(...rows.map((row) => row.length ?? next.sequencer!.length)), rows }) };
  }
  if (withSteps && card.rackSteps?.length && next.rack?.sequence) {
    const rackSteps = card.rackSteps.map((pads) => [...pads]);
    next = { ...next, rack: { ...next.rack, sequence: normalizeRackSequence({
      ...next.rack.sequence, steps: rackSteps,
      // Steps and roll are one pattern per pad: mutated steps
      // rebuild only the roll-owning pads' notes.
      roll: next.rack.sequence.rollPads?.length
        ? rackRollFromSteps(rackSteps).filter((note) =>
            next.rack!.sequence!.rollPads!.includes(note.pad ?? -1))
        : undefined }) } };
  }
  return next;
}
