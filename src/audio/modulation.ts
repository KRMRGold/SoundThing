import { maxReverbPreDelay } from "./reverb";
import { isCardColor, validBookmarks, type CardPresentation } from "./cardPresentation";

export type ParameterTarget = "sound" | "filter" | "delay" | "reverb" | "ducker" | "distortion" | "compressor" | "limiter" | "eq" | "resonator" | "tape" | "synth" | "shuffler" | "granulator" | "multitap" | "bitcrush" | "noisify" | "noteEcho" | "vocoder" | "noteFx" | "spectral" | "wavefolder" | "repeater" | "freqShift" | "granularDelay" | "crossSynth" | "physical" | "bus" | "liveInput" | "utilityFx" | "modulator" | "envelope" | "chain" | "morph" | "macroXy" | "device";

type ParameterSpec = {
  label: string;
  min: number;
  max: number;
  scale: "linear" | "log";
  unit: string;
  targets: readonly ParameterTarget[];
};

const effectTargets = ["filter", "delay", "reverb", "ducker", "distortion", "compressor", "limiter", "eq", "resonator", "tape", "synth", "shuffler", "granulator", "multitap", "bitcrush", "noisify", "noteEcho", "vocoder", "noteFx", "spectral", "wavefolder", "repeater", "freqShift", "granularDelay", "crossSynth", "physical", "bus", "liveInput", "utilityFx"] as const;
export const parameterRegistry = {
  level: { label: "Level", min: -60, max: 6, scale: "linear", unit: "dB", targets: ["sound"] },
  pan: { label: "Pan", min: -1, max: 1, scale: "linear", unit: "", targets: ["sound"] },
  width: { label: "Width", min: 0, max: 200, scale: "linear", unit: "%", targets: ["sound"] },
  // Start/End are computed against each card's own duration (0..duration
  // seconds); the registry range is the percent-of-sample fallback label.
  sampleStart: { label: "Start", min: 0, max: 100, scale: "linear", unit: "%", targets: ["sound"] },
  sampleEnd: { label: "End", min: 0, max: 100, scale: "linear", unit: "%", targets: ["sound"] },
  attack: { label: "Attack", min: 0, max: 2_000, scale: "linear", unit: "ms", targets: ["sound"] },
  decay: { label: "Decay", min: 0, max: 2_000, scale: "linear", unit: "ms", targets: ["sound"] },
  sustain: { label: "Sustain", min: 0, max: 100, scale: "linear", unit: "%", targets: ["sound"] },
  envRelease: { label: "Release", min: 0, max: 2_000, scale: "linear", unit: "ms", targets: ["sound"] },
  gateLength: { label: "Gate", min: 5, max: 100, scale: "linear", unit: "%", targets: ["sound"] },
  playheadStart: { label: "Playhead", min: 0, max: 100, scale: "linear", unit: "%", targets: ["sound"] },
  cardBpm: { label: "BPM", min: 20, max: 400, scale: "log", unit: "BPM", targets: ["sound"] },
  beatOffset: { label: "Beat Offset", min: -0.5, max: 0.5, scale: "linear", unit: "beat", targets: ["sound"] },
  head2Start: { label: "H2 start", min: 0, max: 99, scale: "linear", unit: "%", targets: ["sound"] },
  head2End: { label: "H2 end", min: 1, max: 100, scale: "linear", unit: "%", targets: ["sound"] },
  head2Phase: { label: "H2 playhead", min: 0, max: 99, scale: "linear", unit: "%", targets: ["sound"] },
  head2Speed: { label: "H2 speed", min: 25, max: 200, scale: "linear", unit: "%", targets: ["sound"] },
  head2Pan: { label: "H2 pan", min: -100, max: 100, scale: "linear", unit: "", targets: ["sound"] },
  head2Pitch: { label: "H2 pitch", min: -24, max: 24, scale: "linear", unit: "st", targets: ["sound"] },
  head2SpeedEnd: { label: "H2 speed end", min: 25, max: 200, scale: "linear", unit: "%", targets: ["sound"] },
  head3Start: { label: "H3 start", min: 0, max: 99, scale: "linear", unit: "%", targets: ["sound"] },
  head3End: { label: "H3 end", min: 1, max: 100, scale: "linear", unit: "%", targets: ["sound"] },
  head3Phase: { label: "H3 playhead", min: 0, max: 99, scale: "linear", unit: "%", targets: ["sound"] },
  head3Speed: { label: "H3 speed", min: 25, max: 200, scale: "linear", unit: "%", targets: ["sound"] },
  head3Pan: { label: "H3 pan", min: -100, max: 100, scale: "linear", unit: "", targets: ["sound"] },
  head3Pitch: { label: "H3 pitch", min: -24, max: 24, scale: "linear", unit: "st", targets: ["sound"] },
  head3SpeedEnd: { label: "H3 speed end", min: 25, max: 200, scale: "linear", unit: "%", targets: ["sound"] },
  head4Start: { label: "H4 start", min: 0, max: 99, scale: "linear", unit: "%", targets: ["sound"] },
  head4End: { label: "H4 end", min: 1, max: 100, scale: "linear", unit: "%", targets: ["sound"] },
  head4Phase: { label: "H4 playhead", min: 0, max: 99, scale: "linear", unit: "%", targets: ["sound"] },
  head4Speed: { label: "H4 speed", min: 25, max: 200, scale: "linear", unit: "%", targets: ["sound"] },
  head4Pan: { label: "H4 pan", min: -100, max: 100, scale: "linear", unit: "", targets: ["sound"] },
  head4Pitch: { label: "H4 pitch", min: -24, max: 24, scale: "linear", unit: "st", targets: ["sound"] },
  head4SpeedEnd: { label: "H4 speed end", min: 25, max: 200, scale: "linear", unit: "%", targets: ["sound"] },
  head5Start: { label: "H5 start", min: 0, max: 99, scale: "linear", unit: "%", targets: ["sound"] },
  head5End: { label: "H5 end", min: 1, max: 100, scale: "linear", unit: "%", targets: ["sound"] },
  head5Phase: { label: "H5 playhead", min: 0, max: 99, scale: "linear", unit: "%", targets: ["sound"] },
  head5Speed: { label: "H5 speed", min: 25, max: 200, scale: "linear", unit: "%", targets: ["sound"] },
  head5Pan: { label: "H5 pan", min: -100, max: 100, scale: "linear", unit: "", targets: ["sound"] },
  head5Pitch: { label: "H5 pitch", min: -24, max: 24, scale: "linear", unit: "st", targets: ["sound"] },
  head5SpeedEnd: { label: "H5 speed end", min: 25, max: 200, scale: "linear", unit: "%", targets: ["sound"] },
  cutoff: { label: "Cutoff", min: 20, max: 20_000, scale: "log", unit: "Hz", targets: ["filter"] },
  resonance: { label: "Resonance", min: 0.1, max: 20, scale: "linear", unit: "Q", targets: ["filter"] },
  filterGain: { label: "Shelf/Peak gain", min: -18, max: 18, scale: "linear", unit: "dB", targets: ["filter"] },
  combFrequency: { label: "Comb frequency", min: 20, max: 4_000, scale: "log", unit: "Hz", targets: ["filter"] },
  combFeedback: { label: "Comb feedback", min: 0, max: 96, scale: "linear", unit: "%", targets: ["filter"] },
  combDamping: { label: "Comb damping", min: 0, max: 100, scale: "linear", unit: "%", targets: ["filter"] },
  vowel: { label: "Vowel morph", min: 0, max: 4, scale: "linear", unit: "", targets: ["filter"] },
  formantShift: { label: "Formant shift", min: -12, max: 12, scale: "linear", unit: "st", targets: ["filter"] },
  formantFocus: { label: "Formant focus", min: 2, max: 20, scale: "linear", unit: "Q", targets: ["filter"] },
  drawMorph: { label: "Draw morph", min: 0, max: 100, scale: "linear", unit: "%", targets: ["filter"] },
  feedback: { label: "Feedback", min: 0, max: 85, scale: "linear", unit: "%", targets: ["delay", "multitap", "spectral", "freqShift", "granularDelay"] },
  delayTime: { label: "Delay time", min: 0.01, max: 2, scale: "log", unit: "s", targets: ["delay"] },
  mix: { label: "Mix", min: 0, max: 100, scale: "linear", unit: "%", targets: ["utilityFx", "delay", "reverb", "filter", "distortion", "resonator", "tape", "synth", "shuffler", "granulator", "multitap", "bitcrush", "noisify", "vocoder", "spectral", "wavefolder", "repeater", "freqShift", "granularDelay", "crossSynth", "physical"] },
  dry: { label: "Dry", min: 0, max: 100, scale: "linear", unit: "%", targets: ["reverb"] },
  preDelay: { label: "Pre-delay", min: 0, max: maxReverbPreDelay, scale: "linear", unit: "ms", targets: ["reverb"] },
  amount: { label: "Amount", min: 0, max: 100, scale: "linear", unit: "%", targets: ["ducker"] },
  release: { label: "Release", min: 30, max: 1_000, scale: "linear", unit: "ms", targets: ["ducker"] },
  drive: { label: "Drive", min: 0, max: 36, scale: "linear", unit: "dB", targets: ["distortion"] },
  tone: { label: "Tone", min: 300, max: 20_000, scale: "log", unit: "Hz", targets: ["distortion", "wavefolder"] },
  threshold: { label: "Threshold", min: -60, max: 0, scale: "linear", unit: "dB", targets: ["compressor"] },
  ratio: { label: "Ratio", min: 1, max: 20, scale: "linear", unit: ":1", targets: ["compressor"] },
  dynamicsAttack: { label: "Attack", min: 0, max: 200, scale: "linear", unit: "ms", targets: ["compressor"] },
  dynamicsRelease: { label: "Release", min: 10, max: 1_000, scale: "linear", unit: "ms", targets: ["compressor", "limiter"] },
  makeup: { label: "Makeup gain", min: 0, max: 24, scale: "linear", unit: "dB", targets: ["compressor"] },
  ottDepth: { label: "OTT Depth", min: 0, max: 100, scale: "linear", unit: "%", targets: ["compressor"] },
  ottTime: { label: "OTT Time", min: 10, max: 400, scale: "log", unit: "%", targets: ["compressor"] },
  ceiling: { label: "Ceiling", min: -12, max: 0, scale: "linear", unit: "dB", targets: ["limiter"] },
  eqBand1Frequency: { label: "Band 1 frequency", min: 20, max: 20_000, scale: "log", unit: "Hz", targets: ["eq"] },
  eqBand1Gain: { label: "Band 1 gain", min: -18, max: 18, scale: "linear", unit: "dB", targets: ["eq"] },
  eqBand2Frequency: { label: "Band 2 frequency", min: 20, max: 20_000, scale: "log", unit: "Hz", targets: ["eq"] },
  eqBand2Gain: { label: "Band 2 gain", min: -18, max: 18, scale: "linear", unit: "dB", targets: ["eq"] },
  eqBand3Frequency: { label: "Band 3 frequency", min: 20, max: 20_000, scale: "log", unit: "Hz", targets: ["eq"] },
  eqBand3Gain: { label: "Band 3 gain", min: -18, max: 18, scale: "linear", unit: "dB", targets: ["eq"] },
  eqBand4Frequency: { label: "Band 4 frequency", min: 20, max: 20_000, scale: "log", unit: "Hz", targets: ["eq"] },
  eqBand4Gain: { label: "Band 4 gain", min: -18, max: 18, scale: "linear", unit: "dB", targets: ["eq"] },
  resonatorDecay: { label: "Decay", min: 0.1, max: 8, scale: "log", unit: "s", targets: ["resonator"] },
  resonatorDamping: { label: "Damping", min: 0, max: 100, scale: "linear", unit: "%", targets: ["resonator"] },
  resonatorBrightness: { label: "Brightness", min: 0, max: 100, scale: "linear", unit: "%", targets: ["resonator"] },
  tapeSpeed: { label: "Speed", min: -200, max: 200, scale: "linear", unit: "%", targets: ["tape"] },
  tapeGlide: { label: "Glide", min: 0.05, max: 4, scale: "log", unit: "s", targets: ["tape"] },
  tapeWow: { label: "Wow", min: 0, max: 100, scale: "linear", unit: "%", targets: ["tape"] },
  tapeWarmth: { label: "Warmth", min: 0, max: 100, scale: "linear", unit: "%", targets: ["tape"] },
  synthAttack: { label: "Attack", min: 0.001, max: 2, scale: "log", unit: "s", targets: ["synth"] },
  synthDecay: { label: "Decay", min: 0.02, max: 4, scale: "log", unit: "s", targets: ["synth"] },
  synthSustain: { label: "Sustain", min: 0, max: 100, scale: "linear", unit: "%", targets: ["synth"] },
  synthRelease: { label: "Release", min: 0.02, max: 4, scale: "log", unit: "s", targets: ["synth"] },
  synthBrightness: { label: "Brightness", min: 0, max: 100, scale: "linear", unit: "%", targets: ["synth"] },
  synthNoise: { label: "Noise", min: 0, max: 100, scale: "linear", unit: "%", targets: ["synth"] },
  synthTransient: { label: "Transient", min: 0, max: 100, scale: "linear", unit: "%", targets: ["synth"] },
  shuffleChance: { label: "Chance", min: 0, max: 100, scale: "linear", unit: "%", targets: ["shuffler"] },
  shuffleReverse: { label: "Reverse", min: 0, max: 100, scale: "linear", unit: "%", targets: ["shuffler"] },
  grainSize: { label: "Size", min: 20, max: 500, scale: "log", unit: "ms", targets: ["granulator"] },
  grainDensity: { label: "Density", min: 1, max: 60, scale: "linear", unit: "/s", targets: ["granulator"] },
  grainPosition: { label: "Position", min: 50, max: 3000, scale: "log", unit: "ms", targets: ["granulator"] },
  grainPitch: { label: "Pitch", min: -12, max: 12, scale: "linear", unit: "st", targets: ["granulator"] },
  tapSpacing: { label: "Spacing", min: 0.125, max: 2, scale: "linear", unit: "beats", targets: ["multitap"] },
  tapDecay: { label: "Decay", min: 5, max: 100, scale: "linear", unit: "%", targets: ["multitap"] },
  crushRate: { label: "Rate", min: 500, max: 48000, scale: "log", unit: "Hz", targets: ["bitcrush"] },
  crushBits: { label: "Bits", min: 1, max: 16, scale: "linear", unit: "-bit", targets: ["bitcrush"] },
  noiseAmount: { label: "Amount", min: 0, max: 100, scale: "linear", unit: "%", targets: ["noisify"] },
  noiseColor: { label: "Color", min: 200, max: 16000, scale: "log", unit: "Hz", targets: ["noisify"] },
  echoRepeats: { label: "Repeats", min: 1, max: 8, scale: "linear", unit: "", targets: ["noteEcho"] },
  echoDecay: { label: "Decay", min: 10, max: 95, scale: "linear", unit: "%", targets: ["noteEcho"] },
  echoTranspose: { label: "Transpose", min: -12, max: 12, scale: "linear", unit: "st", targets: ["noteEcho"] },
  grainSwell: { label: "Swell", min: 0, max: 100, scale: "linear", unit: "%", targets: ["granulator"] },
  grainFeedback: { label: "Feedback", min: 0, max: 95, scale: "linear", unit: "%", targets: ["granulator"] },
  vocoderPitch: { label: "Pitch", min: 24, max: 84, scale: "linear", unit: "", targets: ["vocoder"] },
  vocoderFormant: { label: "Formant", min: -12, max: 12, scale: "linear", unit: "st", targets: ["vocoder"] },
  noteFxOctaves: { label: "Octaves", min: 1, max: 3, scale: "linear", unit: "", targets: ["noteFx"] },
  noteFxGate: { label: "Gate", min: 10, max: 100, scale: "linear", unit: "%", targets: ["noteFx"] },
  spectralTime: { label: "Time", min: 10, max: 1500, scale: "log", unit: "ms", targets: ["spectral"] },
  spectralSpread: { label: "Spread", min: -100, max: 100, scale: "linear", unit: "%", targets: ["spectral"] },
  foldDrive: { label: "Drive", min: 0, max: 100, scale: "linear", unit: "%", targets: ["wavefolder"] },
  foldSymmetry: { label: "Symmetry", min: -100, max: 100, scale: "linear", unit: "%", targets: ["wavefolder"] },
  repeatChance: { label: "Chance", min: 0, max: 100, scale: "linear", unit: "%", targets: ["repeater"] },
  repeatCount: { label: "Repeats", min: 1, max: 16, scale: "linear", unit: "", targets: ["repeater"] },
  shiftHz: { label: "Shift", min: -2000, max: 2000, scale: "linear", unit: "Hz", targets: ["freqShift"] },
  grainDelayTime: { label: "Time", min: 20, max: 4000, scale: "log", unit: "ms", targets: ["granularDelay"] },
  grainDelaySize: { label: "Size", min: 10, max: 1000, scale: "log", unit: "ms", targets: ["granularDelay"] },
  grainDelayPitch: { label: "Pitch", min: -24, max: 24, scale: "linear", unit: "st", targets: ["granularDelay"] },
  grainDelaySpray: { label: "Spray", min: 0, max: 100, scale: "linear", unit: "%", targets: ["granularDelay"] },
  crossAmount: { label: "Amount", min: 0, max: 100, scale: "linear", unit: "%", targets: ["crossSynth"] },
  physicalPitch: { label: "Pitch", min: 24, max: 84, scale: "linear", unit: "", targets: ["physical"] },
  physicalDecay: { label: "Decay", min: 0.1, max: 12, scale: "log", unit: "s", targets: ["physical"] },
  physicalBright: { label: "Brightness", min: 0, max: 100, scale: "linear", unit: "%", targets: ["physical"] },
  busLevel: { label: "Bus level", min: -60, max: 12, scale: "linear", unit: "dB", targets: ["bus"] },
  busPan: { label: "Bus pan", min: -100, max: 100, scale: "linear", unit: "", targets: ["bus"] },
  busWidth: { label: "Bus width", min: 0, max: 200, scale: "linear", unit: "%", targets: ["bus"] },
  liveGain: { label: "Live gain", min: -24, max: 24, scale: "linear", unit: "dB", targets: ["liveInput"] },
  liveGate: { label: "Live gate", min: -60, max: -6, scale: "linear", unit: "dB", targets: ["liveInput"] },
  liveMonitor: { label: "Live monitor", min: -24, max: 0, scale: "linear", unit: "dB", targets: ["liveInput"] },
  outputGain: { label: "Gain", min: -24, max: 24, scale: "linear", unit: "dB", targets: effectTargets },
  lfoRate: { label: "Rate", min: 0.05, max: 20, scale: "log", unit: "Hz", targets: ["modulator"] },
  lfoDepth: { label: "Depth", min: 0, max: 100, scale: "linear", unit: "%", targets: ["modulator"] },
  morphX: { label: "Morph X", min: 0, max: 100, scale: "linear", unit: "%", targets: ["morph"] },
  morphY: { label: "Morph Y", min: 0, max: 100, scale: "linear", unit: "%", targets: ["morph"] },
  macroX: { label: "Macro X", min: 0, max: 100, scale: "linear", unit: "%", targets: ["macroXy"] },
  macroY: { label: "Macro Y", min: 0, max: 100, scale: "linear", unit: "%", targets: ["macroXy"] },
  macro1: { label: "Macro 1", min: 0, max: 100, scale: "linear", unit: "%", targets: ["device", "macroXy"] },
  macro2: { label: "Macro 2", min: 0, max: 100, scale: "linear", unit: "%", targets: ["device", "macroXy"] },
  macro3: { label: "Macro 3", min: 0, max: 100, scale: "linear", unit: "%", targets: ["device", "macroXy"] },
  chainSpeed: { label: "Chain speed", min: 25, max: 200, scale: "linear", unit: "%", targets: ["chain"] },
  chainChance: { label: "Chain chance", min: 0, max: 100, scale: "linear", unit: "%", targets: ["chain"] },
  chainSwing: { label: "Chain swing", min: 0, max: 50, scale: "linear", unit: "%", targets: ["chain"] },
  chainGate: { label: "Chain gate", min: 5, max: 100, scale: "linear", unit: "%", targets: ["chain"] },
  samplePitch: { label: "Pitch", min: -12, max: 12, scale: "linear", unit: "st", targets: ["sound"] },
  tapCount: { label: "Taps", min: 1, max: 8, scale: "linear", unit: "", targets: ["multitap"] },
  tapSpread: { label: "Tap spread", min: 0, max: 100, scale: "linear", unit: "%", targets: ["multitap"] },
  grainVariation: { label: "Variation", min: 0, max: 100, scale: "linear", unit: "%", targets: ["granulator"] },
  grainSpread: { label: "Grain spread", min: 0, max: 100, scale: "linear", unit: "%", targets: ["granulator"] },
  vocoderDrive: { label: "Vocoder drive", min: 10, max: 300, scale: "linear", unit: "%", targets: ["vocoder"] },
  vocoderRelease: { label: "Vocoder release", min: 5, max: 400, scale: "linear", unit: "ms", targets: ["vocoder"] },
  repeatReverse: { label: "Reverse chance", min: 0, max: 100, scale: "linear", unit: "%", targets: ["repeater"] },
  grainDelayDensity: { label: "Density", min: 1, max: 100, scale: "linear", unit: "%", targets: ["granularDelay"] },
  crossRelease: { label: "Cross release", min: 5, max: 600, scale: "linear", unit: "ms", targets: ["crossSynth"] },
  physicalExcite: { label: "Excite", min: 0, max: 200, scale: "linear", unit: "%", targets: ["physical"] },
  noteFxStrum: { label: "Strum", min: 0, max: 250, scale: "linear", unit: "ms", targets: ["noteFx"] },
  noteFxVelocity: { label: "Velocity curve", min: -100, max: 100, scale: "linear", unit: "", targets: ["noteFx"] },
  eqBand1Q: { label: "Band 1 Q", min: 0.1, max: 10, scale: "log", unit: "Q", targets: ["eq"] },
  eqBand2Q: { label: "Band 2 Q", min: 0.1, max: 10, scale: "log", unit: "Q", targets: ["eq"] },
  eqBand3Q: { label: "Band 3 Q", min: 0.1, max: 10, scale: "log", unit: "Q", targets: ["eq"] },
  eqBand4Q: { label: "Band 4 Q", min: 0.1, max: 10, scale: "log", unit: "Q", targets: ["eq"] },
  lfoSmooth: { label: "Smooth", min: 0, max: 100, scale: "linear", unit: "%", targets: ["modulator"] },
  envFollowerAttack: { label: "Envelope attack", min: 0, max: 500, scale: "linear", unit: "ms", targets: ["envelope"] },
  envFollowerRelease: { label: "Envelope release", min: 10, max: 2000, scale: "log", unit: "ms", targets: ["envelope"] },
  envFollowerGain: { label: "Envelope gain", min: 0, max: 400, scale: "linear", unit: "%", targets: ["envelope"] },
  utilityRate: { label: "Rate", min: 0.05, max: 12, scale: "log", unit: "Hz", targets: ["utilityFx"] },
  utilityDepth: { label: "Depth", min: 0, max: 100, scale: "linear", unit: "%", targets: ["utilityFx"] },
  utilityFeedback: { label: "Feedback", min: 0, max: 85, scale: "linear", unit: "%", targets: ["utilityFx"] },
  pitchSemitones: { label: "Semitones", min: -12, max: 12, scale: "linear", unit: "st", targets: ["utilityFx"] },
  pitchFine: { label: "Fine", min: -100, max: 100, scale: "linear", unit: "ct", targets: ["utilityFx"] },
  transientAttack: { label: "Attack", min: -100, max: 100, scale: "linear", unit: "%", targets: ["utilityFx"] },
  transientSustain: { label: "Sustain", min: -100, max: 100, scale: "linear", unit: "%", targets: ["utilityFx"] },
  gateThreshold: { label: "Threshold", min: -72, max: 0, scale: "linear", unit: "dB", targets: ["utilityFx"] },
  gateRange: { label: "Range", min: 0, max: 80, scale: "linear", unit: "dB", targets: ["utilityFx"] },
  gateHold: { label: "Hold", min: 0, max: 500, scale: "linear", unit: "ms", targets: ["utilityFx"] },
  gateRelease: { label: "Release", min: 5, max: 2000, scale: "log", unit: "ms", targets: ["utilityFx"] },
  macro4: { label: "Macro 4", min: 0, max: 100, scale: "linear", unit: "%", targets: ["device", "macroXy"] },
} satisfies Record<string, ParameterSpec>;

export type ParameterId = keyof typeof parameterRegistry;

export function acceptsModulation(target: ParameterTarget | undefined, parameter: unknown): parameter is ParameterId {
  if (!target || typeof parameter !== "string" || !Object.hasOwn(parameterRegistry, parameter)) return false;
  const spec: ParameterSpec = parameterRegistry[parameter as ParameterId];
  return spec.targets.includes(target);
}

export function targetParameters(target: ParameterTarget) {
  return (Object.keys(parameterRegistry) as ParameterId[]).filter((parameter) => acceptsModulation(target, parameter));
}

export const lfoShapes = ["sine", "triangle", "square", "saw", "random", "sampleHold", "envelope"] as const;
export function lfoSeed(id: string) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return hash >>> 0;
}
// Keep this integer hash identical to modulation.worklet.js. All mappings from
// one source share the same signal; different source IDs get different streams.
export function randomLfoValue(cycle: number, seed: number) {
  let n = (cycle | 0) ^ seed;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 2147483647.5 - 1;
}
export function lfoWave(shape: typeof lfoShapes[number], cycles: number, seed: number) {
  const cycle = Math.floor(cycles), phase = cycles - cycle;
  if (shape === "sampleHold") return randomLfoValue(cycle, seed);
  if (shape === "random") {
    const from = randomLfoValue(cycle, seed), to = randomLfoValue(cycle + 1, seed);
    return from + (to - from) * phase * phase * (3 - 2 * phase);
  }
  if (shape === "envelope") {
    // Triggered envelope: fast attack, exponential decay, retriggered
    // every cycle — a one-shot control gesture per period.
    return phase < 0.05 ? -1 + 2 * (phase / 0.05) : 2 * Math.exp(-3.2 * (phase - 0.05)) - 1;
  }
  if (shape === "square") return phase < 0.5 ? 1 : -1;
  if (shape === "triangle") return 1 - 4 * Math.abs(phase - 0.5);
  if (shape === "saw") return 2 * phase - 1;
  return Math.sin(2 * Math.PI * phase);
}
export const lfoDivisions = [
  { beats: 0.25, name: "1/16 note" }, { beats: 0.5, name: "1/8 note" }, { beats: 1, name: "1 beat" },
  { beats: 2, name: "2 beats" }, { beats: 4, name: "1 bar" }, { beats: 8, name: "2 bars" }, { beats: 16, name: "4 bars" },
] as const;
export const maxLfoHz = 20;
export const minLfoHz = 0.05;
export const patternBars = [1, 2, 4] as const;
export const patternSteps = 8;
export const patternResolutions = [4, 8, 16, 32] as const;

// Sample the existing cyclic curve on the new grid. Step patterns retain
// held values, while ramp patterns retain interpolated values.
export function resizePattern(settings: PatternSettings, count: typeof patternResolutions[number]): PatternSettings {
  if (settings.steps.length === count) return settings;
  const steps = Array.from({ length: count }, (_, index) => {
    const position = index * settings.steps.length / count;
    const slot = Math.floor(position);
    const from = settings.steps[slot];
    const to = settings.steps[(slot + 1) % settings.steps.length];
    return settings.curve === "step" ? from : Math.round(from + (to - from) * (position - slot));
  });
  return { ...settings, steps };
}

export type LfoSettings = {
  type: "lfo";
  shape: typeof lfoShapes[number];
  rateMode: "hz" | "sync";
  hz: number;
  beats: typeof lfoDivisions[number]["beats"];
  depth: number;
  /** Smoothing (slew) 0..100: rounds steps/jumps. Format 103. */
  smooth?: number;
  bypass: boolean;
};
export type PatternSettings = {
  type: "pattern";
  bars: typeof patternBars[number];
  curve: "step" | "ramp";
  steps: number[];
  bypass: boolean;
};
// A sound card's playhead is also a modulation source: phase 0 at Start,
// 1 at End, sweeping the target like an automation pattern. It is never
// stored as a modulator card; links name the sound card as sourceId.
export type PlayheadSettings = { type: "playhead"; bypass: boolean };
// Envelope follower: a modulator card whose audio (sidechain) input's
// loudness becomes the modulation value, 0 silent -> 1 loud, smoothed by
// Attack/Release and scaled by Gain (sensitivity).
export type EnvelopeSettings = {
  type: "envelope";
  attackMs: number;
  releaseMs: number;
  gain: number;
  bypass: boolean;
};
export type ModulatorSettings = LfoSettings | PatternSettings | EnvelopeSettings;
export type ModulationSourceSettings = ModulatorSettings | PlayheadSettings;
export type StoredModulator = CardPresentation & { id: string; name: string; position: { x: number; y: number }; settings: ModulatorSettings };
export type ModulationTarget = { targetId: string; parameter: ParameterId; strength?: number; inverted?: boolean };

export function validModulationAmount(target: ModulationTarget) {
  return (target.strength === undefined || (typeof target.strength === "number" && Number.isFinite(target.strength) && target.strength >= 0 && target.strength <= 100))
    && (target.inverted === undefined || typeof target.inverted === "boolean");
}
export type ModulationRoute = ModulationTarget & { sourceId: string };
export type ModulationClock = { time: number; beat: number; bpm: number };

export const defaultLfo: LfoSettings = { type: "lfo", shape: "sine", rateMode: "sync", hz: 1, beats: 4, depth: 30, bypass: false };
export const defaultPattern: PatternSettings = { type: "pattern", bars: 1, curve: "step", steps: [82, 82, 66, 82, 82, 82, 66, 82], bypass: false };
export const defaultEnvelope: EnvelopeSettings = { type: "envelope", attackMs: 5, releaseMs: 180, gain: 100, bypass: false };

export function modulationTargetKey({ targetId, parameter }: ModulationTarget) {
  return JSON.stringify([targetId, parameter]);
}

function isBounded(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && value >= min && value <= max;
}

export function isStoredModulator(value: unknown): value is StoredModulator {
  if (!value || typeof value !== "object") return false;
  const { id, name, position, settings, color, bookmarks, deviceParentId } = value as Partial<StoredModulator>;
  if (typeof id !== "string" || !id.length || typeof name !== "string" || !name.trim()
    || (color !== undefined && !isCardColor(color)) || (bookmarks !== undefined && !validBookmarks(bookmarks))
    || (deviceParentId !== undefined && (typeof deviceParentId !== "string" || !deviceParentId.length))
    || !position || !Number.isFinite(position.x) || !Number.isFinite(position.y)
    || !settings || typeof settings.bypass !== "boolean") return false;
  if (settings.type === "lfo") {
    return lfoShapes.includes(settings.shape) && (settings.rateMode === "hz" || settings.rateMode === "sync")
      && isBounded(settings.hz, minLfoHz, maxLfoHz) && lfoDivisions.some(({ beats }) => beats === settings.beats)
      && isBounded(settings.depth, 0, 100)
      && (settings.smooth === undefined || isBounded(settings.smooth, 0, 100));
  }
  if (settings.type === "envelope") {
    return isBounded(settings.attackMs, 0, 500) && isBounded(settings.releaseMs, 10, 2_000)
      && isBounded(settings.gain, 0, 400);
  }
  return settings.type === "pattern" && patternBars.includes(settings.bars) && (settings.curve === "step" || settings.curve === "ramp")
    && Array.isArray(settings.steps) && patternResolutions.some((count) => count === settings.steps.length)
    && Array.from(settings.steps).every((value) => isBounded(value, 0, 100));
}

export function modulationRouteKey(route: ModulationRoute) {
  return JSON.stringify([route.sourceId, route.targetId, route.parameter]);
}

export function lfoBaseRate(settings: ModulatorSettings, bpm: number) {
  return settings.type === "lfo" ? settings.rateMode === "hz" ? settings.hz : bpm / (60 * settings.beats) : 0;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

// JS mirror of the worklet's normalizedValue, for targets that are not
// AudioParams (ADSR, sample start/end, an LFO's own rate/depth, formant
// vowel/shift). Returns the modulated value in the parameter's units,
// clamped to [min, max] (registry range unless overridden, e.g. a card's
// own duration for Start/End). Bypassed sources return the base value.
/** LFO wave with optional smoothing: a deterministic one-pole slew
 * integrated over the last cycle of phase, mirroring the worklet. */
export function smoothedLfoWave(settings: LfoSettings, cycles: number, seed: number): number {
  const smooth = Math.max(0, Math.min(100, settings.smooth ?? 0));
  if (!smooth) return lfoWave(settings.shape, cycles, seed);
  const tau = 0.002 + (smooth / 100) ** 2 * 0.45; // cycles
  const steps = 48;
  const span = Math.min(2, tau * 6);
  let value = lfoWave(settings.shape, cycles - span, seed);
  for (let i = 1; i <= steps; i++) {
    const at = cycles - span + span * i / steps;
    const blend = 1 - Math.exp(-(span / steps) / tau);
    value += (lfoWave(settings.shape, at, seed) - value) * blend;
  }
  return value;
}

export function modulationValueAt(route: ModulationRoute, settings: ModulationSourceSettings, base: number,
  clock: ModulationClock, time: number, range?: { min: number; max: number }): number {
  const spec = parameterRegistry[route.parameter];
  const min = range?.min ?? spec.min;
  const max = range?.max ?? spec.max;
  if (settings.bypass || settings.type === "playhead" || settings.type === "envelope" || !Number.isFinite(base) || !(max > min)) return base;
  const basePosition = spec.scale === "log" && min > 0
    ? clamp01(Math.log(Math.max(min, base) / min) / Math.log(max / min))
    : clamp01((base - min) / (max - min));
  const amount = (route.strength ?? 100) / 100;
  const beat = Math.max(0, clock.beat + (time - clock.time) * clock.bpm / 60);
  let position: number;
  if (settings.type === "lfo") {
    const cycles = settings.rateMode === "sync" ? beat / settings.beats : time * settings.hz;
    position = clamp01(basePosition
      + smoothedLfoWave(settings, cycles, lfoSeed(route.sourceId)) * settings.depth / 200 * amount * (route.inverted ? -1 : 1));
  } else {
    const slot = (beat % (settings.bars * 4)) / (settings.bars * 4) * settings.steps.length;
    const index = Math.min(settings.steps.length - 1, Math.floor(slot));
    const from = settings.steps[index];
    const to = settings.steps[(index + 1) % settings.steps.length];
    const value = (settings.curve === "step" ? from : from + (to - from) * (slot - index)) / 100;
    const target = route.inverted ? 1 - value : value;
    position = clamp01(basePosition + (target - basePosition) * amount);
  }
  const value = spec.scale === "log" && min > 0 ? min * (max / min) ** position : min + (max - min) * position;
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : base;
}

// One envelope-follower step: RMS loudness scaled by Gain, rising with
// the Attack time constant and falling with Release. Pure so the mixer
// tick and unit tests share the exact curve.
export function envelopeStep(previous: number, rms: number, settings: EnvelopeSettings, elapsedMs: number): number {
  const target = clamp01((Number.isFinite(rms) ? Math.max(0, rms) : 0) * 2 * settings.gain / 100);
  const tau = target > previous ? settings.attackMs : settings.releaseMs;
  const blend = tau <= 0 ? 1 : 1 - Math.exp(-Math.max(0, elapsedMs) / tau);
  const value = previous + (target - previous) * blend;
  return Number.isFinite(value) ? clamp01(value) : 0;
}

// Playhead phase (0..1 through Start..End) mapped absolutely across the
// target range, like a pattern value: strength blends from the base
// position toward the phase position, inverted runs End->Start.
export function phaseModulationValue(route: ModulationRoute, phase: number, base: number,
  range?: { min: number; max: number }): number {
  const spec = parameterRegistry[route.parameter];
  const min = range?.min ?? spec.min;
  const max = range?.max ?? spec.max;
  if (!Number.isFinite(base) || !(max > min)) return base;
  const basePosition = spec.scale === "log" && min > 0
    ? clamp01(Math.log(Math.max(min, base) / min) / Math.log(max / min))
    : clamp01((base - min) / (max - min));
  const amount = (route.strength ?? 100) / 100;
  const target = route.inverted ? 1 - clamp01(phase) : clamp01(phase);
  const position = clamp01(basePosition + (target - basePosition) * amount);
  const value = spec.scale === "log" && min > 0 ? min * (max / min) ** position : min + (max - min) * position;
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : base;
}

// Effective LFO settings after routes that target modulators themselves
// (self-modulation included). Bounded fixed-point iteration: rate is
// clamped to minLfoHz..maxLfoHz and depth to 0..100 on every pass, so a
// feedback loop between modulators cannot run away or produce NaN.
export function effectiveModulators(sources: ReadonlyMap<string, ModulationSourceSettings>,
  links: readonly ModulationRoute[], clock: ModulationClock, time: number,
  envelopeValues?: ReadonlyMap<string, number>): Map<string, ModulationSourceSettings> {
  const effective = new Map(sources);
  const modulatorLinks = links.filter(({ parameter }) => parameter === "lfoRate" || parameter === "lfoDepth" || parameter === "lfoSmooth");
  if (!modulatorLinks.length) return effective;
  for (let pass = 0; pass < 4; pass++) {
    for (const [id, base] of sources) {
      if (base.type !== "lfo") continue;
      let rate = lfoBaseRate(base, clock.bpm);
      let depth = base.depth;
      let smooth = base.smooth ?? 0;
      let rateTouched = false;
      for (const route of modulatorLinks) {
        if (route.targetId !== id) continue;
        const source = effective.get(route.sourceId);
        if (!source) continue;
        // Envelope followers drive Rate/Depth from live loudness, mapped
        // absolutely across the range like their other targets.
        const valueAt = (baseValue: number) => source.type === "envelope"
          ? source.bypass ? baseValue
            : phaseModulationValue(route, envelopeValues?.get(route.sourceId) ?? 0, baseValue)
          : modulationValueAt(route, source, baseValue, clock, time);
        if (route.parameter === "lfoRate") {
          rateTouched = true;
          rate += valueAt(lfoBaseRate(base, clock.bpm)) - lfoBaseRate(base, clock.bpm);
        } else if (route.parameter === "lfoSmooth") {
          smooth += valueAt(base.smooth ?? 0) - (base.smooth ?? 0);
        } else {
          depth += valueAt(base.depth) - base.depth;
        }
      }
      const hz = Math.max(minLfoHz, Math.min(maxLfoHz, Number.isFinite(rate) ? rate : base.hz));
      const clampedDepth = Math.max(0, Math.min(100, Number.isFinite(depth) ? depth : base.depth));
      const clampedSmooth = Math.max(0, Math.min(100, Number.isFinite(smooth) ? smooth : base.smooth ?? 0));
      effective.set(id, { ...base, ...(rateTouched && { rateMode: "hz" as const, hz }),
        depth: clampedDepth, smooth: clampedSmooth || undefined });
    }
  }
  return effective;
}
