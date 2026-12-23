import { defaultComb, defaultDraw, defaultFormant } from "./creativeFilterSettings";
import { parameterRegistry, type ParameterId } from "./modulation";
import type { EffectSettings } from "./routing";

// Effects as Sequencer rows (idea 9): a row gates, toggles, or
// parameter-locks an effect card per step. Overrides are transient
// mixer state — the effect card's saved settings never change, so
// stopping the Sequencer (or muting/removing the row) restores the
// card exactly as it was, with no undo/autosave churn per step.

import type { EffectRowMode } from "./sequencer";
export type { EffectRowMode };
export const effectRowModeLabels: Record<EffectRowMode, string> = {
  gate: "Gate", toggle: "Toggle", lock: "Lock", send: "Send",
};

/** The parameter a Lock row drives first: Mix where the effect has one. */
export function defaultEffectParameter(settings: EffectSettings): ParameterId {
  switch (settings.type) {
    case "delay": case "reverb": case "resonator": case "tape": case "synth": case "shuffler": case "granulator": case "multitap": case "bitcrush": case "noisify": case "vocoder": case "spectral": case "wavefolder": case "repeater": case "freqShift": case "granularDelay": case "crossSynth": case "physical": return "mix";
    case "noteEcho": return "echoRepeats";
    case "noteFx": return "noteFxOctaves";
    case "ducker": return "amount";
    case "bus": return "busLevel";
    case "liveInput": return "liveGain";
    case "utilityFx": return settings.family === "pitch" ? "pitchSemitones" : settings.family === "transient" ? "transientAttack" : settings.family === "gate" ? "gateThreshold" : "utilityDepth";
    case "distortion": return "drive";
    case "compressor": return settings.mode === "ott" ? "ottDepth" : "threshold";
    case "limiter": return "ceiling";
    case "eq": return "eqBand2Gain";
    default: return "cutoff"; // standard/creative filters
  }
}

/** Normalized 0..100 lock position -> the parameter's own units. */
export function lockParameterValue(parameter: ParameterId, position: number): number {
  const { min, max, scale } = parameterRegistry[parameter];
  const at = Math.max(0, Math.min(100, position)) / 100;
  return scale === "log" && min > 0 ? min * (max / min) ** at : min + (max - min) * at;
}

/**
 * Effect settings with one parameter locked to a normalized position.
 * Locking also un-bypasses: a locked step must be audible even if the
 * card itself is bypassed. Unknown/irrelevant parameters return the
 * settings unchanged (apart from un-bypassing).
 */
export function applyEffectLock(settings: EffectSettings, parameter: ParameterId, position: number): EffectSettings {
  return applyEffectParameter(settings, parameter, position, true);
}

/** Like applyEffectLock, but preserves bypass (MIDI CC / gesture writes). */
export function applyEffectParameter(settings: EffectSettings, parameter: ParameterId, position: number, unbypass = false): EffectSettings {
  const value = lockParameterValue(parameter, position);
  const base = unbypass ? { ...settings, bypass: false } : { ...settings };
  if (parameter === "outputGain") return { ...base, outputGainDb: value };
  if (parameter === "mix") {
    if ("mix" in base) return { ...base, mix: value };
    if ("cutoff" in base && base.type === "comb") return { ...base, comb: { ...defaultComb, ...base.comb, mix: value } };
    if ("cutoff" in base && base.type === "formant") return { ...base, formant: { ...defaultFormant, ...base.formant, mix: value } };
    if ("cutoff" in base && base.type === "draw") return { ...base, draw: { ...defaultDraw, ...base.draw, mix: value } };
    return base;
  }
  if ("cutoff" in base) {
    if (parameter === "cutoff") return { ...base, cutoff: value };
    if (parameter === "resonance") return { ...base, resonance: value };
    if (parameter === "filterGain") return { ...base, gainDb: value };
    if (base.type === "comb") {
      const comb = { ...defaultComb, ...base.comb };
      if (parameter === "combFrequency") return { ...base, comb: { ...comb, frequency: value } };
      if (parameter === "combFeedback") return { ...base, comb: { ...comb, feedback: value } };
      if (parameter === "combDamping") return { ...base, comb: { ...comb, damping: value } };
    }
    if (base.type === "draw") {
      if (parameter === "drawMorph") return { ...base, draw: { ...defaultDraw, ...base.draw, morph: value } };
    }
    if (base.type === "formant") {
      const formant = { ...defaultFormant, ...base.formant };
      if (parameter === "vowel") return { ...base, formant: { ...formant, vowel: value } };
      if (parameter === "formantShift") return { ...base, formant: { ...formant, shift: value } };
      if (parameter === "formantFocus") return { ...base, formant: { ...formant, focus: value } };
    }
    return base;
  }
  switch (base.type) {
    case "delay":
      if (parameter === "feedback") return { ...base, feedback: value };
      return base; // delayTime is not lockable: beats stay musical divisions
    case "reverb":
      if (parameter === "dry") return { ...base, dry: value };
      if (parameter === "preDelay") return { ...base, preDelayMs: value };
      return base;
    case "ducker":
      if (parameter === "amount") return { ...base, amount: value };
      if (parameter === "release") return { ...base, releaseMs: value };
      return base;
    case "distortion":
      if (parameter === "drive") return { ...base, drive: value };
      if (parameter === "tone") return { ...base, tone: value };
      return base;
    case "compressor":
      if (parameter === "threshold") return { ...base, threshold: value };
      if (parameter === "ratio") return { ...base, ratio: value };
      if (parameter === "dynamicsAttack") return { ...base, attack: value };
      if (parameter === "dynamicsRelease") return { ...base, release: value };
      if (parameter === "makeup") return { ...base, makeup: value };
      if (parameter === "ottDepth") return { ...base, ottDepth: value };
      if (parameter === "ottTime") return { ...base, ottTime: value };
      return base;
    case "limiter":
      if (parameter === "ceiling") return { ...base, ceiling: value };
      if (parameter === "dynamicsRelease") return { ...base, release: value };
      return base;
    case "resonator":
      if (parameter === "resonatorDecay") return { ...base, decay: value };
      if (parameter === "resonatorDamping") return { ...base, damping: value };
      if (parameter === "resonatorBrightness") return { ...base, brightness: value };
      return base;
    case "tape":
      if (parameter === "tapeSpeed") return { ...base, speed: value, stopped: false };
      if (parameter === "tapeGlide") return { ...base, glide: value };
      if (parameter === "tapeWow") return { ...base, wow: value };
      if (parameter === "tapeWarmth") return { ...base, warmth: value };
      return base;
    case "synth":
      if (parameter === "synthAttack") return { ...base, attack: value };
      if (parameter === "synthDecay") return { ...base, decay: value };
      if (parameter === "synthSustain") return { ...base, sustain: value };
      if (parameter === "synthRelease") return { ...base, release: value };
      if (parameter === "synthBrightness") return { ...base, brightness: value };
      if (parameter === "synthNoise") return { ...base, noise: value || undefined };
      if (parameter === "synthTransient") return { ...base, transient: value };
      return base;
    case "shuffler":
      if (parameter === "shuffleChance") return { ...base, chance: Math.round(value) };
      if (parameter === "shuffleReverse") return { ...base, reverse: Math.round(value) };
      return base;
    case "multitap":
      if (parameter === "feedback") return { ...base, feedback: value };
      if (parameter === "tapSpacing") return { ...base, spacing: value };
      if (parameter === "tapDecay") return { ...base, decay: value };
      if (parameter === "tapCount") return { ...base, taps: Math.round(value) };
      if (parameter === "tapSpread") return { ...base, spread: Math.round(value) };
      return base;
    case "bitcrush":
      if (parameter === "crushRate") return { ...base, rate: Math.round(value) };
      if (parameter === "crushBits") return { ...base, bits: Math.round(value) };
      return base;
    case "noisify":
      if (parameter === "noiseAmount") return { ...base, amount: value };
      if (parameter === "noiseColor") return { ...base, color: value };
      return base;
    case "noteEcho":
      if (parameter === "echoRepeats") return { ...base, repeats: Math.round(value) };
      if (parameter === "echoDecay") return { ...base, decay: Math.round(value) };
      if (parameter === "echoTranspose") return { ...base, transpose: Math.round(value) };
      return base;
    case "vocoder":
      if (parameter === "vocoderPitch") return { ...base, pitch: Math.round(value) };
      if (parameter === "vocoderFormant") return { ...base, formant: Math.round(value) };
      if (parameter === "vocoderDrive") return { ...base, drive: Math.round(value) };
      if (parameter === "vocoderRelease") return { ...base, release: Math.round(value) };
      return base;
    case "spectral":
      if (parameter === "spectralTime") return { ...base, time: Math.round(value) };
      if (parameter === "spectralSpread") return { ...base, spread: Math.round(value) };
      if (parameter === "feedback") return { ...base, feedback: value };
      return base;
    case "wavefolder":
      if (parameter === "foldDrive") return { ...base, drive: Math.round(value) };
      if (parameter === "foldSymmetry") return { ...base, symmetry: Math.round(value) };
      if (parameter === "tone") return { ...base, tone: Math.round(value) };
      return base;
    case "repeater":
      if (parameter === "repeatChance") return { ...base, chance: Math.round(value) };
      if (parameter === "repeatCount") return { ...base, repeats: Math.round(value) };
      if (parameter === "repeatReverse") return { ...base, reverse: Math.round(value) };
      return base;
    case "freqShift":
      if (parameter === "shiftHz") return { ...base, shiftHz: Math.round(value) };
      if (parameter === "feedback") return { ...base, feedback: value };
      return base;
    case "granularDelay":
      if (parameter === "grainDelayTime") return { ...base, time: Math.round(value) };
      if (parameter === "grainDelaySize") return { ...base, size: Math.round(value) };
      if (parameter === "grainDelayPitch") return { ...base, pitch: Math.round(value) };
      if (parameter === "grainDelaySpray") return { ...base, spray: Math.round(value) };
      if (parameter === "grainDelayDensity") return { ...base, density: Math.round(value) };
      if (parameter === "feedback") return { ...base, feedback: value };
      return base;
    case "crossSynth":
      if (parameter === "crossAmount") return { ...base, amount: Math.round(value) };
      if (parameter === "crossRelease") return { ...base, release: Math.round(value) };
      return base;
    case "physical":
      if (parameter === "physicalPitch") return { ...base, pitch: Math.round(value) };
      if (parameter === "physicalDecay") return { ...base, decay: value };
      if (parameter === "physicalBright") return { ...base, brightness: Math.round(value) };
      if (parameter === "physicalExcite") return { ...base, excite: Math.round(value) };
      return base;
    case "liveInput":
      if (parameter === "liveGain") return { ...base, gainDb: Math.round(value) };
      if (parameter === "liveGate") return { ...base, gateDb: Math.round(value) };
      if (parameter === "liveMonitor") return { ...base, monitorDb: Math.round(value) };
      return base;
    case "utilityFx": {
      const fields = { utilityRate: "rate", utilityDepth: "depth", utilityFeedback: "feedback",
        pitchSemitones: "semitones", pitchFine: "fine", transientAttack: "attack",
        transientSustain: "sustain", gateThreshold: "threshold", gateRange: "range",
        gateHold: "hold", gateRelease: "release" } as const;
      const field = fields[parameter as keyof typeof fields];
      return field ? { ...base, [field]: value } : base;
    }
    case "bus":
      if (parameter === "busLevel") return { ...base, levelDb: Math.round(value) };
      if (parameter === "busPan") return { ...base, pan: Math.round(value) };
      if (parameter === "busWidth") return { ...base, width: Math.round(value) };
      return base;
    case "noteFx":
      if (parameter === "noteFxOctaves") return { ...base, octaves: Math.round(value) };
      if (parameter === "noteFxGate") return { ...base, gate: Math.round(value) };
      if (parameter === "noteFxStrum") return { ...base, strumMs: Math.round(value) };
      if (parameter === "noteFxVelocity") return { ...base, velocityCurve: Math.round(value) || undefined };
      return base;
    case "granulator":
      if (parameter === "grainSwell") return { ...base, swell: Math.round(value) };
      if (parameter === "grainFeedback") return { ...base, feedback: Math.round(value) };
      if (parameter === "grainSize") return { ...base, size: Math.round(value) };
      if (parameter === "grainDensity") return { ...base, density: Math.round(value) };
      if (parameter === "grainPosition") return { ...base, position: Math.round(value) };
      if (parameter === "grainPitch") return { ...base, pitch: Math.round(value) };
      if (parameter === "grainVariation") return { ...base, variation: Math.round(value) };
      if (parameter === "grainSpread") return { ...base, spread: Math.round(value) };
      return base;
    case "eq": {
      const match = /^eqBand([1-4])(Frequency|Gain|Q)$/.exec(parameter);
      if (!match) return base;
      const index = Number(match[1]) - 1;
      const bands = base.bands.map((band, at) => at !== index ? band
        : match[2] === "Frequency" ? { ...band, frequency: value }
        : match[2] === "Q" ? { ...band, q: value } : { ...band, gainDb: value });
      return { ...base, bands: bands as typeof base.bands };
    }
    default:
      return base;
  }
}
