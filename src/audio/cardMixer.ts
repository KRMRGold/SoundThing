import * as Tone from "tone";
import { delaySeconds, feedbackRouteGain, feedbackRoutes, filterUsesGain, filterUsesResonance, isCreativeFilter, maxDelaySeconds, routeKey, type AudioRoute, type ControlRoute, type EffectSettings, type StoredEffect } from "./routing";
import { createCreativeFilter } from "./creativeFilters";
import { createDucker } from "./ducker";
import { createCompressor, createDistortion, createLimiter } from "./dynamics";
import { createEq } from "./eq";
import { createResonator } from "./resonator";
import { createTape, type TapeSettings } from "./tape";
import { createSynth, type SynthSettings } from "./synth";
import { createShuffler, type ShufflerSettings } from "./shuffler";
import { createGranulator, type GranulatorSettings } from "./granulator";
import { createBitcrush, createMultitap, createNoisify, type BitcrushSettings, type MultitapSettings, type NoisifySettings } from "./bespokeEffects";
import { createVocoder, type VocoderSettings } from "./vocoder";
import { createCrossSynth, createPhysical, type CrossSynthSettings, type PhysicalSettings } from "./crossPhysical";
import type { BusSettings } from "./bus";
import { syncLiveInputChannel } from "./liveInput";
import { createUtilityFx, utilityFxParameterFields, type UtilityFxSettings } from "./utilityFx";
import { createFreqShift, createGranularDelay, createRepeater, createSpectral, createWavefolder, type FreqShiftSettings, type GranularDelaySettings, type RepeaterSettings, type SpectralSettings, type WavefolderSettings } from "./experimentalEffects";
import { effectGainLinear } from "./effectGain";
import { envelopeStep, lfoBaseRate, modulationTargetKey, type EnvelopeSettings, type ModulationClock, type ModulationRoute, type ModulationSourceSettings, type ParameterId } from "./modulation";
import { ModulationEngine, readModulationFeedback, type ParameterBinding } from "./modulationEngine";
import { createReverbBuffer, maxReverbPreDelay } from "./reverb";
import { defaultBpm } from "./tempo";
import { blendGains, deckFilter, deckForCard, type Crossfader } from "./crossfader";
import { createSamplePitch } from "./samplePitch";
import { defaultStereoWidth, type CardMix } from "./cardPresentation";

type RouteConnection = { nodes: AudioNode[]; feedback: boolean; gate?: GainNode };
type MixerOutput = { send: GainNode; connections: Map<string, RouteConnection> };
export type LiveMix = CardMix & { stretchSemitones?: number };
type SoundChannel = MixerOutput & {
  playback?: GainNode; correction?: ReturnType<typeof createSamplePitch>; interval?: number; input: GainNode; level: GainNode; pan: StereoPannerNode; gate: GainNode;
  deckLow: BiquadFilterNode; deckMid: BiquadFilterNode; deckHigh: BiquadFilterNode; deckFilterNode: BiquadFilterNode;
  pitch?: ReturnType<typeof createSamplePitch>; semitones?: number; width?: ReturnType<typeof connectStereoWidth> };
type ReadSource = (sourceId: string) => AudioBuffer | undefined;
type ModulationPlan = {
  sources: readonly { id: string; settings: ModulationSourceSettings }[];
  links: readonly ModulationRoute[];
  levels: ReadonlyMap<string, number>;
  // Base values for JS-computed sound targets (ADSR in ms/%, Start/End in
  // seconds against the card duration).
  values?: ReadonlyMap<string, ReadonlyMap<ParameterId, { base: number; min?: number; max?: number }>>;
  // Live loop phase (0..1) readers for playhead modulation sources.
  phases?: ReadonlyMap<string, () => number>;
  clock: ModulationClock;
};

function bindParameter(base: number, param: AudioParam, factor = 1): ParameterBinding {
  return { base, outputs: [{ param, factor }] };
}

function connectStereoWidth(context: BaseAudioContext, input: AudioNode, output: AudioNode, width: number) {
  const stereo = context.createGain();
  stereo.channelCount = 2;
  stereo.channelCountMode = "explicit";
  const split = context.createChannelSplitter(2);
  const merge = context.createChannelMerger(2);
  const paths = [0, 1].flatMap(from => [0, 1].map(to => {
    const gain = context.createGain();
    split.connect(gain, from).connect(merge, 0, to);
    return { gain, sameChannel: from === to };
  }));
  function adjust(percent: number, initialize = false) {
    // Mid stays at unity. Side is scaled by width, so mono sources keep their level.
    const side = percent / 100;
    for (const { gain, sameChannel } of paths) {
      const weight = (1 + (sameChannel ? side : -side)) / 2;
      if (initialize) gain.gain.value = weight;
      else gain.gain.setTargetAtTime(weight, context.currentTime, 0.01);
    }
  }
  adjust(width, true);
  input.disconnect(output);
  input.connect(stereo).connect(split);
  merge.connect(output);
  return { adjust, outputs: paths.map(({ gain, sameChannel }) => ({ param: gain.gain, factor: sameChannel ? 0.005 : -0.005 })), dispose() {
    stereo.disconnect();
    split.disconnect();
    for (const { gain } of paths) gain.disconnect();
    merge.disconnect();
  } };
}

class EffectChannel implements MixerOutput {
  readonly input: GainNode;
  readonly send: GainNode;
  readonly connections = new Map<string, RouteConnection>();
  private processor: BiquadFilterNode | DelayNode | ConvolverNode | GainNode | DynamicsCompressorNode;
  private readonly distortion?: ReturnType<typeof createDistortion>;
  private readonly compressor?: ReturnType<typeof createCompressor>;
  private compressorOttLive?: { depth: number; time: number };
  private readonly limiter?: ReturnType<typeof createLimiter>;
  private readonly eq?: ReturnType<typeof createEq>;
  private readonly resonator?: ReturnType<typeof createResonator>;
  private resonatorLive?: { decay: number; damping: number; brightness: number };
  private readonly tape?: ReturnType<typeof createTape>;
  private tapeLive?: Pick<TapeSettings, "speed" | "glide" | "wow" | "warmth">;
  private readonly synth?: ReturnType<typeof createSynth>;
  private readonly shuffler?: ReturnType<typeof createShuffler>;
  private shufflerLive?: Pick<ShufflerSettings, "chance" | "reverse">;
  private readonly granulator?: ReturnType<typeof createGranulator>;
  private granulatorLive?: Pick<GranulatorSettings, "size" | "density" | "position" | "pitch" | "swell" | "feedback" | "variation" | "spread">;
  private readonly vocoder?: ReturnType<typeof createVocoder>;
  private vocoderLive?: Pick<VocoderSettings, "pitch" | "formant" | "drive" | "release">;
  private readonly spectral?: ReturnType<typeof createSpectral>;
  private spectralLive?: Pick<SpectralSettings, "time" | "spread" | "feedback">;
  private readonly wavefolder?: ReturnType<typeof createWavefolder>;
  private wavefolderLive?: Pick<WavefolderSettings, "drive" | "symmetry" | "tone">;
  private readonly repeater?: ReturnType<typeof createRepeater>;
  private repeaterLive?: Pick<RepeaterSettings, "chance" | "repeats" | "reverse">;
  private readonly freqShift?: ReturnType<typeof createFreqShift>;
  private freqShiftLive?: Pick<FreqShiftSettings, "shiftHz" | "feedback">;
  private readonly granularDelay?: ReturnType<typeof createGranularDelay>;
  private readonly crossSynth?: ReturnType<typeof createCrossSynth>;
  private crossSynthLive?: Pick<CrossSynthSettings, "amount" | "release">;
  private readonly physical?: ReturnType<typeof createPhysical>;
  private readonly utilityFx?: ReturnType<typeof createUtilityFx>;
  private utilityLive?: Partial<UtilityFxSettings>;
  private readonly busPan?: StereoPannerNode;
  private readonly busWidth?: ReturnType<typeof connectStereoWidth>;
  private busLive?: Pick<BusSettings, "levelDb" | "pan" | "width">;
  private physicalLive?: Pick<PhysicalSettings, "pitch" | "decay" | "brightness" | "excite">;
  private granularDelayLive?: Pick<GranularDelaySettings, "time" | "size" | "pitch" | "spray" | "feedback" | "density">;
  private readonly multitap?: ReturnType<typeof createMultitap>;
  private multitapLive?: Pick<MultitapSettings, "spacing" | "decay" | "feedback" | "taps" | "spread">;
  private readonly bitcrush?: ReturnType<typeof createBitcrush>;
  private bitcrushLive?: Pick<BitcrushSettings, "rate" | "bits">;
  private readonly noisify?: ReturnType<typeof createNoisify>;
  private noisifyLive?: Pick<NoisifySettings, "amount" | "color">;
  private synthLive?: Pick<SynthSettings, "attack" | "decay" | "sustain" | "release" | "brightness" | "noise" | "transient">;
  private readonly feedback?: GainNode;
  private readonly preDelay?: DelayNode;
  private readonly wetLimiter?: DynamicsCompressorNode;
  private readonly ducker?: ReturnType<typeof createDucker>;
  private readonly standardFilterWet?: GainNode;
  private creative?: ReturnType<typeof createCreativeFilter>;
  private readonly dry: GainNode;
  private readonly wet: GainNode;
  get limiterReduction() { return this.limiter?.reduction ?? 0; }
  get effectType() { return this.settings?.type; }
  private settings?: EffectSettings;
  private formantLive = { vowel: 0, shift: 0 };
  private bpm?: number;

  constructor(private readonly context: BaseAudioContext, settings: EffectSettings, bpm: number, readSource?: ReadSource,
    private readonly onParametersChanged?: () => void) {
    this.input = context.createGain();
    this.send = context.createGain();
    this.dry = context.createGain();
    this.wet = context.createGain();
    if (settings.type === "delay") {
      this.processor = context.createDelay(maxDelaySeconds);
      this.feedback = context.createGain();
      this.processor.connect(this.feedback).connect(this.processor);
    } else if (settings.type === "reverb") {
      this.processor = context.createConvolver();
      this.preDelay = context.createDelay(maxReverbPreDelay / 1000);
      // A tonal or sustained custom impulse can build substantial resonant gain.
      this.wetLimiter = context.createDynamicsCompressor();
      this.wetLimiter.threshold.value = -12;
      this.wetLimiter.knee.value = 0;
      this.wetLimiter.ratio.value = 20;
      this.wetLimiter.attack.value = 0;
      this.wetLimiter.release.value = 0.12;
    } else if (settings.type === "ducker") {
      this.ducker = createDucker(context, settings, onParametersChanged, bpm);
      this.processor = this.ducker.gain;
    } else if (settings.type === "distortion") {
      this.distortion = createDistortion(context);
      this.processor = this.distortion.input;
    } else if (settings.type === "compressor") {
      this.compressor = createCompressor(context);
      this.processor = this.compressor.input;
    } else if (settings.type === "limiter") {
      this.limiter = createLimiter(context);
      this.processor = this.limiter.input;
    } else if (settings.type === "eq") {
      this.eq = createEq(context);
      this.processor = this.eq.input;
    } else if (settings.type === "tape") {
      this.tape = createTape(context, settings, onParametersChanged);
      this.processor = this.tape.input;
    } else if (settings.type === "shuffler") {
      this.shuffler = createShuffler(context, settings, onParametersChanged, bpm);
      this.processor = this.shuffler.input;
    } else if (settings.type === "granulator") {
      this.granulator = createGranulator(context, settings, onParametersChanged);
      this.processor = this.granulator.input;
    } else if (settings.type === "multitap") {
      this.multitap = createMultitap(context, settings, bpm);
      this.processor = this.multitap.input;
    } else if (settings.type === "bitcrush") {
      this.bitcrush = createBitcrush(context, settings, onParametersChanged);
      this.processor = this.bitcrush.input;
    } else if (settings.type === "noisify") {
      this.noisify = createNoisify(context, settings);
      this.processor = this.noisify.input;
    } else if (settings.type === "vocoder") {
      this.vocoder = createVocoder(context, settings);
      this.processor = this.vocoder.input;
    } else if (settings.type === "spectral") {
      this.spectral = createSpectral(context, settings);
      this.processor = this.spectral.input;
    } else if (settings.type === "wavefolder") {
      this.wavefolder = createWavefolder(context, settings);
      this.processor = this.wavefolder.input;
    } else if (settings.type === "repeater") {
      this.repeater = createRepeater(context, settings, bpm, onParametersChanged);
      this.processor = this.repeater.input;
    } else if (settings.type === "freqShift") {
      this.freqShift = createFreqShift(context, settings, onParametersChanged);
      this.processor = this.freqShift.input;
    } else if (settings.type === "granularDelay") {
      this.granularDelay = createGranularDelay(context, settings, onParametersChanged);
      this.processor = this.granularDelay.input;
    } else if (settings.type === "crossSynth") {
      this.crossSynth = createCrossSynth(context, settings);
      this.processor = this.crossSynth.input;
    } else if (settings.type === "physical") {
      this.physical = createPhysical(context, settings);
      this.processor = this.physical.input;
    } else if (settings.type === "bus") {
      this.processor = context.createGain();
      this.busPan = context.createStereoPanner();
      this.processor.connect(this.busPan);
      this.busWidth = connectStereoWidth(context, this.processor, this.busPan, settings.width);
    } else if (settings.type === "utilityFx") {
      this.utilityFx = createUtilityFx(context, settings, onParametersChanged);
      this.processor = this.utilityFx.input;
    } else if (settings.type === "liveInput") {
      // The live stream feeds this card's input from the engine;
      // the processor is a plain gain in the wet path.
      this.processor = context.createGain();
    } else if (settings.type === "noteEcho" || settings.type === "noteFx") {
      // Note processor: no audio DSP. A gain keeps the (unused) audio
      // path harmless if a legacy route ever points at it.
      this.processor = context.createGain();
    } else if (settings.type === "synth") {
      this.synth = createSynth(context);
      this.processor = this.synth.input;
    } else if (settings.type === "resonator") {
      this.resonator = createResonator(context);
      this.processor = this.resonator.input;
      // Sustained input at a tuned note can build large resonant gain.
      this.wetLimiter = context.createDynamicsCompressor();
      this.wetLimiter.threshold.value = -12;
      this.wetLimiter.knee.value = 0;
      this.wetLimiter.ratio.value = 20;
      this.wetLimiter.attack.value = 0;
      this.wetLimiter.release.value = 0.12;
    } else {
      this.processor = context.createBiquadFilter();
      this.standardFilterWet = context.createGain();
    }
    this.update(settings, bpm, readSource);
    this.input.connect(this.dry);
    if (this.preDelay) this.input.connect(this.preDelay).connect(this.processor);
    else this.input.connect(this.processor);
    if (this.wetLimiter) (this.resonator?.output ?? this.processor).connect(this.wetLimiter).connect(this.wet);
    else if (this.standardFilterWet) this.processor.connect(this.standardFilterWet).connect(this.wet);
    else (this.distortion?.output ?? this.compressor?.output ?? this.limiter?.output ?? this.eq?.output ?? this.resonator?.output ?? this.tape?.output ?? this.synth?.output ?? this.shuffler?.output ?? this.granulator?.output ?? this.multitap?.output ?? this.bitcrush?.output ?? this.noisify?.output ?? this.vocoder?.output ?? this.spectral?.output ?? this.wavefolder?.output ?? this.repeater?.output ?? this.freqShift?.output ?? this.granularDelay?.output ?? this.crossSynth?.output ?? this.physical?.output ?? this.utilityFx?.output ?? this.busPan ?? this.processor).connect(this.wet);
    this.dry.connect(this.send);
    this.wet.connect(this.send);
  }

  update(settings: EffectSettings, bpm: number, readSource?: ReadSource) {
    const previous = this.settings;
    if (previous === settings && ((settings.type !== "delay" && settings.type !== "ducker" && settings.type !== "shuffler" && settings.type !== "multitap" && settings.type !== "repeater") || this.bpm === bpm)) return;
    const previousBpm = this.bpm;
    const wasReady = !("buffer" in this.processor) || this.processor.buffer !== null;
    this.settings = settings;
    this.bpm = bpm;
    if ("cutoff" in settings && settings.formant) {
      this.formantLive = { vowel: settings.formant.vowel, shift: settings.formant.shift };
    }
    const time = this.context.currentTime;
    const apply = (param: AudioParam, value: number, glide: number) => {
      if (previous) param.setTargetAtTime(value, time, glide);
      else param.value = value;
    };
    if (settings.type === "delay" && "delayTime" in this.processor && this.feedback) {
      if (previous?.type !== "delay" || previous.beats !== settings.beats || previousBpm !== bpm) {
        apply(this.processor.delayTime, delaySeconds(settings.beats, bpm), 0.012);
      }
      if (previous?.type !== "delay" || previous.feedback !== settings.feedback) {
        apply(this.feedback.gain, settings.feedback / 100, 0.008);
      }
    } else if (settings.type === "reverb" && "buffer" in this.processor && this.preDelay) {
      if (previous?.type !== "reverb" || previous.impulse !== settings.impulse || previous.decay !== settings.decay) {
        const source = typeof settings.impulse === "string" ? undefined : readSource?.(settings.impulse.sourceId);
        this.processor.buffer = createReverbBuffer(this.context, settings, source);
      }
      if (previous?.type !== "reverb" || previous.preDelayMs !== settings.preDelayMs) {
        apply(this.preDelay.delayTime, settings.preDelayMs / 1000, 0.012);
      }
    } else if (settings.type === "ducker" && this.ducker) {
      this.ducker.update(settings, bpm);
    } else if (settings.type === "distortion" && this.distortion) {
      this.distortion.update(settings, apply);
    } else if (settings.type === "compressor" && this.compressor) {
      this.compressor.update(settings, apply);
    } else if (settings.type === "limiter" && this.limiter) {
      this.limiter.update(settings, apply);
    } else if (settings.type === "eq" && this.eq) {
      this.eq.update(settings, apply);
    } else if (settings.type === "tape" && this.tape) {
      this.tapeLive = { speed: settings.speed, glide: settings.glide, wow: settings.wow, warmth: settings.warmth };
      this.tape.update(settings);
    } else if (settings.type === "shuffler" && this.shuffler) {
      this.shufflerLive = { chance: settings.chance, reverse: settings.reverse };
      this.shuffler.update(settings, bpm);
    } else if (settings.type === "vocoder" && this.vocoder) {
      this.vocoderLive = { pitch: settings.pitch, formant: settings.formant, drive: settings.drive, release: settings.release };
      this.vocoder.update(settings);
    } else if (settings.type === "spectral" && this.spectral) {
      this.spectralLive = { time: settings.time, spread: settings.spread, feedback: settings.feedback };
      this.spectral.update(settings);
    } else if (settings.type === "wavefolder" && this.wavefolder) {
      this.wavefolderLive = { drive: settings.drive, symmetry: settings.symmetry, tone: settings.tone };
      this.wavefolder.update(settings);
    } else if (settings.type === "repeater" && this.repeater) {
      this.repeaterLive = { chance: settings.chance, repeats: settings.repeats, reverse: settings.reverse };
      this.repeater.update(settings, bpm);
    } else if (settings.type === "freqShift" && this.freqShift) {
      this.freqShiftLive = { shiftHz: settings.shiftHz, feedback: settings.feedback };
      this.freqShift.update(settings);
    } else if (settings.type === "granularDelay" && this.granularDelay) {
      this.granularDelayLive = { time: settings.time, size: settings.size, pitch: settings.pitch, spray: settings.spray, feedback: settings.feedback, density: settings.density };
      this.granularDelay.update(settings);
    } else if (settings.type === "crossSynth" && this.crossSynth) {
      this.crossSynthLive = { amount: settings.amount, release: settings.release };
      this.crossSynth.update(settings);
    } else if (settings.type === "physical" && this.physical) {
      this.physicalLive = { pitch: settings.pitch, decay: settings.decay, brightness: settings.brightness, excite: settings.excite };
      this.physical.update(settings);
    } else if (settings.type === "utilityFx" && this.utilityFx) {
      this.utilityFx.update(settings);
    } else if (settings.type === "bus" && this.busPan && "gain" in this.processor) {
      this.busLive = { levelDb: settings.levelDb, pan: settings.pan, width: settings.width };
      apply(this.processor.gain, 10 ** (settings.levelDb / 20), 0.01);
      apply(this.busPan.pan, settings.pan / 100, 0.01);
      this.busWidth?.adjust(settings.width, !previous);
    } else if (settings.type === "granulator" && this.granulator) {
      this.granulatorLive = { size: settings.size, density: settings.density, position: settings.position, pitch: settings.pitch, swell: settings.swell, feedback: settings.feedback, variation: settings.variation, spread: settings.spread };
      this.granulator.update(settings);
    } else if (settings.type === "multitap" && this.multitap) {
      this.multitapLive = { spacing: settings.spacing, decay: settings.decay, feedback: settings.feedback, taps: settings.taps, spread: settings.spread };
      this.multitap.update(settings, bpm);
    } else if (settings.type === "bitcrush" && this.bitcrush) {
      this.bitcrushLive = { rate: settings.rate, bits: settings.bits };
      this.bitcrush.update(settings);
    } else if (settings.type === "noisify" && this.noisify) {
      this.noisifyLive = { amount: settings.amount, color: settings.color };
      this.noisify.update(settings);
    } else if (settings.type === "synth" && this.synth) {
      this.synthLive = { attack: settings.attack, decay: settings.decay, sustain: settings.sustain,
        release: settings.release, brightness: settings.brightness };
      this.synth.update(settings);
    } else if (settings.type === "resonator" && this.resonator) {
      this.resonatorLive = { decay: settings.decay, damping: settings.damping, brightness: settings.brightness };
      this.resonator.update(settings, apply);
    } else if ("cutoff" in settings && "frequency" in this.processor) {
      if (isCreativeFilter(settings.type)) {
        if (this.creative?.kind !== settings.type) {
          this.disposeCreative();
          this.creative = createCreativeFilter(this.context, settings, () => this.onParametersChanged?.());
          this.input.connect(this.creative.input);
          this.creative.output.connect(this.wet);
        } else this.creative.update(settings);
        if (this.standardFilterWet) this.standardFilterWet.gain.value = 0;
      } else {
        this.disposeCreative();
        if (this.standardFilterWet) this.standardFilterWet.gain.value = 1;
        if (settings.type !== previous?.type) this.processor.type = settings.type as BiquadFilterType;
      if (previous?.type !== settings.type || settings.cutoff !== previous.cutoff) {
        apply(this.processor.frequency, Math.min(settings.cutoff, this.context.sampleRate / 2), 0.008);
      }
      if (previous?.type !== settings.type || settings.resonance !== previous.resonance) {
        apply(this.processor.Q, settings.resonance, 0.008);
      }
      if (previous?.type !== settings.type || settings.gainDb !== previous.gainDb) {
        apply(this.processor.gain, filterUsesGain(settings.type) ? settings.gainDb ?? 0 : 0, 0.008);
      }
      }
    }
    const previousMix = previous && "mix" in previous ? previous.mix : 100;
    const mix = "mix" in settings ? settings.mix : 100;
    const ready = !("buffer" in this.processor) || this.processor.buffer !== null;
    // Live Input is a source, not a thru effect: bypass silences it
    // (no dry path), and its gain/gate/monitor live in the engine.
    if (settings.type === "liveInput") syncLiveInputChannel(this.input, settings);
    const wet = settings.bypass || !ready ? 0 : mix / 100;
    const dry = settings.type === "liveInput" ? 0
      : settings.bypass || !ready ? 1
      : settings.type === "reverb" && settings.dry !== undefined ? settings.dry / 100 : 1 - wet;
    const previousDry = previous?.type === "reverb" ? previous.dry : undefined;
    const nextDry = settings.type === "reverb" ? settings.dry : undefined;
    if (settings.bypass !== previous?.bypass || mix !== previousMix || ready !== wasReady || previousDry !== nextDry) {
      apply(this.dry.gain, dry, 0.005);
      apply(this.wet.gain, wet, 0.005);
    }
    // Shared output Gain on every effect card. Bypass is unity, gain
    // included. Distortion's own Output level stacks with it.
    const outputDb = settings.type === "distortion" ? settings.output : 0;
    const previousOutputDb = previous?.type === "distortion" ? previous.output : 0;
    if (settings.bypass !== previous?.bypass || settings.outputGainDb !== previous?.outputGainDb || outputDb !== previousOutputDb) {
      apply(this.send.gain, effectGainLinear((settings.outputGainDb ?? 0) + outputDb, settings.bypass), 0.01);
    }
  }

  setResonatorNotes(notes: readonly number[]) { this.resonator?.setHeldNotes(notes); }
  synthNote(note: number, velocity: number, on: boolean) {
    if (on) this.synth?.noteOn(note, velocity); else this.synth?.noteOff(note);
  }
  /** Playable effects: Physical retunes + excites, Cross-synthesis
   * sounds its carrier at the note pitch through the shape. */
  effectNote(note: number, velocity: number, on: boolean) {
    this.physical?.playNote(note, velocity, on);
    this.crossSynth?.playNote(note, velocity, on);
  }

  get controlInput() {
    return this.ducker?.key ?? this.vocoder?.carrierInput ?? this.crossSynth?.shapeInput ?? (this.settings?.type === "utilityFx" && this.settings.family === "gate" ? this.utilityFx?.key : undefined);
  }

  setCarrierConnected(active: boolean) {
    this.vocoder?.setExternalCarrier(active);
  }

  // Mute: kill tails still ringing inside this effect. Delay feedback
  // is cut and restored, the reverb impulse is swapped for silence and
  // restored, and the wet path is briefly muted so comb/formant and
  // other resonant tails die instead of ringing on.
  flushTail() {
    const time = this.context.currentTime;
    const settings = this.settings;
    if (this.feedback && settings?.type === "delay" && "delayTime" in this.processor) {
      // Replace the delay line outright: collapsing delayTime and
      // restoring it sweeps the read pointer back through stored
      // audio, so echoes restarted after Mute with nothing playing.
      const old = this.processor;
      try { this.input.disconnect(old); } catch { /* gone */ }
      old.disconnect();
      const fresh = this.context.createDelay(maxDelaySeconds);
      fresh.delayTime.value = delaySeconds(settings.beats, this.bpm ?? defaultBpm);
      this.feedback.gain.cancelScheduledValues(time);
      this.feedback.gain.setValueAtTime(settings.feedback / 100, time);
      this.input.connect(fresh);
      fresh.connect(this.feedback).connect(fresh);
      fresh.connect(this.wet);
      this.processor = fresh;
    }
    if (settings?.type === "tape") this.tape?.flush();
    if (settings?.type === "synth") this.synth?.allNotesOff();
    if (settings?.type === "shuffler") this.shuffler?.flush();
    if (settings?.type === "granulator") this.granulator?.flush();
    if (settings?.type === "vocoder") this.vocoder?.flush();
    if (settings?.type === "spectral") this.spectral?.flush();
    if (settings?.type === "repeater") this.repeater?.flush();
    if (settings?.type === "freqShift") this.freqShift?.flush();
    if (settings?.type === "granularDelay") this.granularDelay?.flush();
    if (settings?.type === "crossSynth") this.crossSynth?.flush();
    if (settings?.type === "physical") this.physical?.flush();
    if (settings?.type === "multitap") this.multitap?.flush();
    if (settings?.type === "resonator") this.resonator?.flush();
    const wet = this.wet.gain;
    const mix = settings && "mix" in settings ? settings.mix : 100;
    const ready = !("buffer" in this.processor) || this.processor.buffer !== null;
    const level = !settings || settings.bypass || !ready ? 0 : mix / 100;
    if ("buffer" in this.processor && settings?.type === "reverb" && this.processor.buffer) {
      const convolver = this.processor;
      const buffer = convolver.buffer;
      convolver.buffer = null;
      window.setTimeout(() => {
        if (this.settings?.type === "reverb" && !convolver.buffer) convolver.buffer = buffer;
      }, 150);
    }
    // Ramp (not step) both paths to silence: an instant cut clicks,
    // and muting only wet left the dry path carrying feedback cycles
    // that re-excited the effect when wet restored. Restore after
    // stored tails (multitap heads, resonator ring) have flushed.
    const dryLevel = !settings || settings.bypass || !ready ? 1
      : settings.type === "reverb" && settings.dry !== undefined ? settings.dry / 100 : 1 - level;
    for (const [param, restore] of [[wet, level], [this.dry.gain, dryLevel]] as const) {
      param.cancelScheduledValues(time);
      param.setTargetAtTime(0, time, 0.004);
      param.setTargetAtTime(restore, time + 0.35, 0.02);
    }
  }

  modulationParameter(id: ParameterId): ParameterBinding | undefined {
    const { settings, processor } = this;
    if (!settings) return;
    if (id === "outputGain") {
      const total = (settings.outputGainDb ?? 0) + (settings.type === "distortion" ? settings.output : 0);
      return { base: settings.outputGainDb ?? 0, gain: true, enabled: !settings.bypass,
        outputs: [{ param: this.send.gain, factor: effectGainLinear(total, settings.bypass) }] };
    }
    if (id === "mix" && "cutoff" in settings) {
      const creative = this.creative?.parameter("mix");
      return creative ? { base: settings.comb?.mix ?? settings.formant?.mix ?? settings.draw?.mix ?? 100, enabled: !settings.bypass, outputs: creative.outputs } : undefined;
    }
    if (id === "mix" && "mix" in settings) {
      return { base: settings.mix, enabled: !settings.bypass && (!("buffer" in processor) || processor.buffer !== null),
        outputs: settings.type === "reverb" && settings.dry !== undefined
          ? [{ param: this.wet.gain, factor: 0.01 }]
          : [{ param: this.dry.gain, factor: -0.01 }, { param: this.wet.gain, factor: 0.01 }] };
    }
    if (settings.type === "delay" && id === "feedback" && this.feedback) {
      return bindParameter(settings.feedback, this.feedback.gain, 0.01);
    }
    if (settings.type === "delay" && id === "delayTime" && "delayTime" in processor) {
      return bindParameter(delaySeconds(settings.beats, this.bpm ?? defaultBpm), processor.delayTime);
    }
    if (settings.type === "reverb" && id === "preDelay" && this.preDelay) {
      return bindParameter(settings.preDelayMs, this.preDelay.delayTime, 0.001);
    }
    if (settings.type === "reverb" && id === "dry") {
      return { base: settings.dry ?? 100 - settings.mix, enabled: !settings.bypass && settings.dry !== undefined,
        outputs: [{ param: this.dry.gain, factor: 0.01 }] };
    }
    if (settings.type === "ducker" && (id === "amount" || id === "release")) {
      const param = this.ducker?.parameter(id);
      if (param) return id === "amount" ? bindParameter(settings.amount, param, 0.01) : bindParameter(settings.releaseMs, param, 0.001);
    }
    if (settings.type === "distortion" && this.distortion) {
      if (id === "drive") return { base: settings.drive, gain: true, enabled: !settings.bypass,
        outputs: [{ param: this.distortion.input.gain, factor: 10 ** (settings.drive / 20) }] };
      if (id === "tone") return { ...bindParameter(settings.tone, this.distortion.tone.frequency),
        ceiling: this.context.sampleRate / 2, enabled: !settings.bypass };
    }
    if (settings.type === "compressor" && this.compressor) {
      const node = this.compressor.node;
      if (id === "ottDepth" || id === "ottTime") {
        const depth = settings.ottDepth ?? 100, time = settings.ottTime ?? 100;
        return { base: id === "ottDepth" ? depth : time, outputs: [], enabled: !settings.bypass && settings.mode === "ott",
          apply: (value) => {
            this.compressorOttLive = { ...(this.compressorOttLive ?? { depth, time }),
              ...(id === "ottDepth" ? { depth: value } : { time: value }) };
            this.compressor?.setOtt(this.compressorOttLive.depth, this.compressorOttLive.time);
          } };
      }
      if (id === "threshold") return { ...bindParameter(settings.threshold, node.threshold), enabled: !settings.bypass };
      if (id === "ratio") return { ...bindParameter(settings.ratio, node.ratio), enabled: !settings.bypass };
      if (id === "dynamicsAttack") return { ...bindParameter(settings.attack, node.attack, 0.001), enabled: !settings.bypass };
      if (id === "dynamicsRelease") return { ...bindParameter(settings.release, node.release, 0.001), enabled: !settings.bypass };
      if (id === "makeup") {
        const nativeMakeup = settings.mode === "ott" ? 0
          : -settings.threshold * (1 - 1 / settings.ratio) * 0.6;
        return { base: settings.makeup, gain: true, enabled: !settings.bypass,
          outputs: [{ param: this.compressor.output.gain, factor: 10 ** ((settings.makeup - nativeMakeup) / 20) }] };
      }
    }
    if (settings.type === "limiter" && this.limiter) {
      if (id === "ceiling") return { ...bindParameter(settings.ceiling, this.limiter.input.threshold), enabled: !settings.bypass };
      if (id === "dynamicsRelease") return { ...bindParameter(settings.release, this.limiter.input.release, 0.001), enabled: !settings.bypass };
    }
    if (settings.type === "resonator" && this.resonator
      && (id === "resonatorDecay" || id === "resonatorDamping" || id === "resonatorBrightness")) {
      const key = id === "resonatorDecay" ? "decay" : id === "resonatorDamping" ? "damping" : "brightness";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.resonatorLive = { ...(this.resonatorLive ?? settings), [key]: value };
          this.resonator?.update({ ...settings, ...this.resonatorLive },
            (param, next, glide) => param.setTargetAtTime(next, this.context.currentTime, glide));
        } };
    }
    if (settings.type === "tape" && this.tape
      && (id === "tapeSpeed" || id === "tapeGlide" || id === "tapeWow" || id === "tapeWarmth")) {
      const key = id === "tapeSpeed" ? "speed" : id === "tapeGlide" ? "glide" : id === "tapeWow" ? "wow" : "warmth";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.tapeLive = { ...(this.tapeLive ?? settings), [key]: value };
          this.tape?.update({ ...settings, ...this.tapeLive });
        } };
    }
    if (settings.type === "shuffler" && this.shuffler
      && (id === "shuffleChance" || id === "shuffleReverse")) {
      const key = id === "shuffleChance" ? "chance" : "reverse";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.shufflerLive = { ...(this.shufflerLive ?? settings), [key]: Math.round(value) };
          this.shuffler?.update({ ...settings, ...this.shufflerLive }, this.bpm ?? defaultBpm);
        } };
    }
    if (settings.type === "vocoder" && this.vocoder
      && (id === "vocoderPitch" || id === "vocoderFormant" || id === "vocoderDrive" || id === "vocoderRelease")) {
      const key = id === "vocoderPitch" ? "pitch" : id === "vocoderFormant" ? "formant"
        : id === "vocoderDrive" ? "drive" : "release";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.vocoderLive = { ...(this.vocoderLive ?? settings), [key]: Math.round(value) };
          this.vocoder?.update({ ...settings, ...this.vocoderLive });
        } };
    }
    if (settings.type === "spectral" && this.spectral
      && (id === "spectralTime" || id === "spectralSpread" || id === "feedback")) {
      const key = id === "spectralTime" ? "time" : id === "spectralSpread" ? "spread" : "feedback";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.spectralLive = { ...(this.spectralLive ?? settings), [key]: value };
          this.spectral?.update({ ...settings, ...this.spectralLive });
        } };
    }
    if (settings.type === "wavefolder" && this.wavefolder
      && (id === "foldDrive" || id === "foldSymmetry" || id === "tone")) {
      const key = id === "foldDrive" ? "drive" : id === "tone" ? "tone" : "symmetry";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.wavefolderLive = { ...(this.wavefolderLive ?? settings), [key]: value };
          this.wavefolder?.update({ ...settings, ...this.wavefolderLive });
        } };
    }
    if (settings.type === "repeater" && this.repeater
      && (id === "repeatChance" || id === "repeatCount" || id === "repeatReverse")) {
      const key = id === "repeatChance" ? "chance" : id === "repeatReverse" ? "reverse" : "repeats";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.repeaterLive = { ...(this.repeaterLive ?? settings), [key]: Math.round(value) };
          this.repeater?.update({ ...settings, ...this.repeaterLive }, this.bpm ?? defaultBpm);
        } };
    }
    if (settings.type === "freqShift" && this.freqShift
      && (id === "shiftHz" || id === "feedback")) {
      const key = id === "shiftHz" ? "shiftHz" : "feedback";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.freqShiftLive = { ...(this.freqShiftLive ?? settings), [key]: value };
          this.freqShift?.update({ ...settings, ...this.freqShiftLive });
        } };
    }
    if (settings.type === "granularDelay" && this.granularDelay
      && (id === "grainDelayTime" || id === "grainDelaySize" || id === "grainDelayPitch" || id === "grainDelaySpray" || id === "grainDelayDensity" || id === "feedback")) {
      const key = id === "grainDelayTime" ? "time" : id === "grainDelaySize" ? "size"
        : id === "grainDelayPitch" ? "pitch" : id === "grainDelaySpray" ? "spray"
        : id === "grainDelayDensity" ? "density" : "feedback";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.granularDelayLive = { ...(this.granularDelayLive ?? settings), [key]: value };
          this.granularDelay?.update({ ...settings, ...this.granularDelayLive });
        } };
    }
    if (settings.type === "crossSynth" && this.crossSynth && (id === "crossAmount" || id === "crossRelease")) {
      const key = id === "crossAmount" ? "amount" : "release";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.crossSynthLive = { ...(this.crossSynthLive ?? settings), [key]: Math.round(value) };
          this.crossSynth?.update({ ...settings, ...this.crossSynthLive });
        } };
    }
    if (settings.type === "physical" && this.physical
      && (id === "physicalPitch" || id === "physicalDecay" || id === "physicalBright" || id === "physicalExcite")) {
      const key = id === "physicalPitch" ? "pitch" : id === "physicalDecay" ? "decay"
        : id === "physicalExcite" ? "excite" : "brightness";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.physicalLive = { ...(this.physicalLive ?? settings),
            [key]: key === "decay" ? value : Math.round(value) };
          this.physical?.update({ ...settings, ...this.physicalLive });
        } };
    }
    if (settings.type === "utilityFx" && this.utilityFx) {
      const fields = utilityFxParameterFields;
      const field = fields[id as keyof typeof fields];
      if (field) return { base: settings[field], outputs: [], enabled: !settings.bypass,
        apply: (value) => { this.utilityLive = { ...this.utilityLive, [field]: value };
          this.utilityFx?.update({ ...settings, ...this.utilityLive }); } };
    }
    if (settings.type === "liveInput"
      && (id === "liveGain" || id === "liveGate" || id === "liveMonitor")) {
      const key = id === "liveGain" ? "gainDb" : id === "liveGate" ? "gateDb" : "monitorDb";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => syncLiveInputChannel(this.input,
          { ...settings, [key]: Math.round(value) }) };
    }
    if (settings.type === "bus" && this.busPan && "gain" in this.processor
      && (id === "busLevel" || id === "busPan" || id === "busWidth")) {
      const key = id === "busLevel" ? "levelDb" : id === "busPan" ? "pan" : "width";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.busLive = { ...(this.busLive ?? settings), [key]: value };
          const live = { ...settings, ...this.busLive };
          if ("gain" in this.processor) this.processor.gain.setTargetAtTime(10 ** (live.levelDb / 20), this.context.currentTime, 0.01);
          this.busPan?.pan.setTargetAtTime(live.pan / 100, this.context.currentTime, 0.01);
          this.busWidth?.adjust(live.width);
        } };
    }
    if (settings.type === "granulator" && this.granulator
      && (id === "grainSize" || id === "grainDensity" || id === "grainPosition" || id === "grainPitch" || id === "grainSwell" || id === "grainFeedback" || id === "grainVariation" || id === "grainSpread")) {
      const key = id === "grainSize" ? "size" : id === "grainDensity" ? "density"
        : id === "grainPosition" ? "position" : id === "grainSwell" ? "swell"
        : id === "grainFeedback" ? "feedback" : id === "grainVariation" ? "variation"
        : id === "grainSpread" ? "spread" : "pitch";
      return { base: settings[key] ?? (key === "feedback" ? 70 : 60), outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.granulatorLive = { ...(this.granulatorLive ?? settings), [key]: Math.round(value) };
          this.granulator?.update({ ...settings, ...this.granulatorLive });
        } };
    }
    if (settings.type === "multitap" && this.multitap
      && (id === "feedback" || id === "tapSpacing" || id === "tapDecay" || id === "tapCount" || id === "tapSpread")) {
      const key = id === "feedback" ? "feedback" : id === "tapSpacing" ? "spacing"
        : id === "tapCount" ? "taps" : id === "tapSpread" ? "spread" : "decay";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.multitapLive = { ...(this.multitapLive ?? settings), [key]: value };
          this.multitap?.update({ ...settings, ...this.multitapLive }, this.bpm ?? defaultBpm);
        } };
    }
    if (settings.type === "bitcrush" && this.bitcrush && (id === "crushRate" || id === "crushBits")) {
      const key = id === "crushRate" ? "rate" : "bits";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.bitcrushLive = { ...(this.bitcrushLive ?? settings), [key]: Math.round(value) };
          this.bitcrush?.update({ ...settings, ...this.bitcrushLive });
        } };
    }
    if (settings.type === "noisify" && this.noisify && (id === "noiseAmount" || id === "noiseColor")) {
      const key = id === "noiseAmount" ? "amount" : "color";
      return { base: settings[key], outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.noisifyLive = { ...(this.noisifyLive ?? settings), [key]: value };
          this.noisify?.update({ ...settings, ...this.noisifyLive });
        } };
    }
    if (settings.type === "synth" && this.synth
      && (id === "synthAttack" || id === "synthDecay" || id === "synthSustain" || id === "synthRelease" || id === "synthBrightness" || id === "synthNoise" || id === "synthTransient")) {
      const key = id === "synthAttack" ? "attack" : id === "synthDecay" ? "decay"
        : id === "synthSustain" ? "sustain" : id === "synthRelease" ? "release"
        : id === "synthNoise" ? "noise" : id === "synthTransient" ? "transient" : "brightness";
      return { base: settings[key] ?? 0, outputs: [], enabled: !settings.bypass,
        apply: (value) => {
          this.synthLive = { ...(this.synthLive ?? settings), [key]: value };
          this.synth?.update({ ...settings, ...this.synthLive });
        } };
    }
    if (settings.type === "eq" && this.eq) {
      const match = /^eqBand([1-4])(Frequency|Gain|Q)$/.exec(id);
      if (match) {
        const index = Number(match[1]) - 1;
        const band = settings.bands[index];
        return match[2] === "Frequency"
          ? { ...bindParameter(band.frequency, this.eq.bands[index].frequency), ceiling: this.context.sampleRate / 2, enabled: !settings.bypass }
          : match[2] === "Q" ? { ...bindParameter(band.q, this.eq.bands[index].Q), enabled: !settings.bypass }
          : { ...bindParameter(band.gainDb, this.eq.bands[index].gain), enabled: !settings.bypass };
      }
    }
    if ("cutoff" in settings && isCreativeFilter(settings.type)) {
      if (id === "drawMorph") {
        if (settings.type !== "draw") return undefined;
        return { base: settings.draw?.morph ?? 0, outputs: [], enabled: !settings.bypass,
          apply: (value) => this.creative?.applyDrawMorph(value) };
      }
      if (id === "vowel" || id === "formantShift") {
        const formant = settings.formant;
        if (!formant || settings.type !== "formant") return undefined;
        // JS-applied: both values are read together from live feedback
        // in the engine tick via this binding's apply sink.
        return { base: id === "vowel" ? formant.vowel : formant.shift, outputs: [], enabled: !settings.bypass,
          apply: (value) => {
            if (id === "vowel") this.formantLive.vowel = value;
            else this.formantLive.shift = value;
            this.creative?.applyFormant(this.formantLive.vowel, this.formantLive.shift);
          } };
      }
      const creative = this.creative?.parameter(id);
      if (!creative) return undefined;
      const base = settings.type === "comb"
        ? id === "combFrequency" ? settings.comb?.frequency ?? 220
          : id === "combFeedback" ? settings.comb?.feedback ?? 85
          : id === "combDamping" ? settings.comb?.damping ?? 20 : undefined
        : id === "formantFocus" ? settings.formant?.focus ?? 8 : undefined;
      return base === undefined ? undefined : { base, enabled: !settings.bypass, outputs: creative.outputs };
    }
    if ("frequency" in processor && "cutoff" in settings && !isCreativeFilter(settings.type)) {
      if (id === "cutoff") return { ...bindParameter(settings.cutoff, processor.frequency), ceiling: this.context.sampleRate / 2 };
      if (id === "resonance") return { ...bindParameter(settings.resonance, processor.Q), enabled: filterUsesResonance(settings.type) };
      if (id === "filterGain") return { ...bindParameter(settings.gainDb ?? 0, processor.gain), enabled: filterUsesGain(settings.type) };
    }
  }

  private disposeCreative() {
    if (!this.creative) return;
    this.input.disconnect(this.creative.input);
    this.creative.dispose(); this.creative = undefined;
  }

  dispose() {
    this.disposeCreative();
    this.input.disconnect();
    // Tape owns its input and detach specific worklet connections on disposal.
    if (!this.tape && !this.shuffler && !this.granulator && !this.bitcrush && !this.repeater && !this.granularDelay && !this.freqShift) this.processor.disconnect();
    this.standardFilterWet?.disconnect();
    this.feedback?.disconnect();
    this.preDelay?.disconnect();
    this.wetLimiter?.disconnect();
    this.ducker?.dispose();
    this.distortion?.dispose();
    this.compressor?.dispose();
    this.limiter?.dispose();
    this.eq?.dispose();
    this.resonator?.dispose();
    this.tape?.dispose();
    this.synth?.dispose();
    this.shuffler?.dispose();
    this.granulator?.dispose();
    this.multitap?.dispose();
    this.bitcrush?.dispose();
    this.noisify?.dispose();
    this.vocoder?.dispose();
    this.spectral?.dispose();
    this.wavefolder?.dispose();
    this.repeater?.dispose();
    this.freqShift?.dispose();
    this.granularDelay?.dispose();
    this.crossSynth?.dispose();
    this.physical?.dispose();
    this.utilityFx?.dispose();
    this.wet.disconnect();
    this.dry.disconnect();
  }
}

class CardMixer {
  counts() {
    return { effects: this.effects.size, channels: this.channels.size, taps: this.captures.size,
      controls: this.controlConnections.size, destinations: this.destinations.size };
  }

  private readonly channels = new Map<string, SoundChannel>();
  private mix: ReadonlyMap<string, LiveMix> = new Map();
  private soloActive = false;
  private faders: ReadonlyMap<string, Crossfader> = new Map();
  private readonly previews = new Map<string, number>();
  private gains = new Map<string, number>();
  // Send-gate owners: route key -> owner -> open(1)/closed(0). The
  // route is open only when every owner leaves it open.
  private readonly routeGates = new Map<string, Map<string, number>>();
  // Chain p-locks: cardId -> owner -> offsets. Latest owner wins;
  // clearing an owner restores the card's own pitch/pan/level.
  private readonly parameterLocks = new Map<string, Map<string, { pitch?: number; level?: number; pan?: number }>>();
  private readonly levelTaps = new Map<string, { analyser: AnalyserNode; samples: Float32Array }>();

  private routeGateLevel(sourceId: string, destination: string) {
    const owners = this.routeGates.get(routeKey(sourceId, destination));
    if (!owners?.size) return 1;
    return Math.min(...owners.values());
  }

  /** Open/close one input into an effect (Send rows). value null
   * releases this owner's claim, restoring the route. */
  setRouteGate(owner: string, sourceId: string, destination: string, value: number | null) {
    const key = routeKey(sourceId, destination);
    let owners = this.routeGates.get(key);
    if (value === null) {
      owners?.delete(owner);
      if (owners && !owners.size) this.routeGates.delete(key);
    } else {
      owners ??= new Map();
      owners.set(owner, Math.max(0, Math.min(1, value)));
      this.routeGates.set(key, owners);
    }
    const channel = this.channels.get(sourceId) ?? this.effects.get(sourceId);
    const gate = channel?.connections.get(destination)?.gate;
    gate?.gain.setTargetAtTime(this.routeGateLevel(sourceId, destination),
      this.context.currentTime, 0.004);
  }

  clearRouteGates(owner: string) {
    for (const [key, owners] of [...this.routeGates]) {
      if (!owners.has(owner)) continue;
      const [sourceId, destination] = JSON.parse(key) as [string, string];
      this.setRouteGate(owner, sourceId, destination, null);
    }
  }

  /** Apply/release one Chain step's p-lock offsets on a card. */
  setParameterLock(owner: string, cardId: string,
    lock: { pitch?: number; level?: number; pan?: number } | null) {
    let owners = this.parameterLocks.get(cardId);
    if (lock === null) {
      owners?.delete(owner);
      if (owners && !owners.size) this.parameterLocks.delete(cardId);
    } else {
      owners ??= new Map();
      owners.delete(owner);
      owners.set(owner, lock);
      this.parameterLocks.set(cardId, owners);
    }
    this.applyParameterLock(cardId);
  }

  clearParameterLocks(ownerPrefix: string) {
    for (const [cardId, owners] of [...this.parameterLocks]) {
      let changed = false;
      for (const owner of [...owners.keys()]) {
        if (owner.startsWith(ownerPrefix)) { owners.delete(owner); changed = true; }
      }
      if (!owners.size) this.parameterLocks.delete(cardId);
      if (changed) this.applyParameterLock(cardId);
    }
  }

  private activeLock(cardId: string) {
    const owners = this.parameterLocks.get(cardId);
    return owners?.size ? [...owners.values()][owners.size - 1] : undefined;
  }

  private applyParameterLock(cardId: string) {
    const channel = this.channels.get(cardId);
    if (!channel) return;
    const mix = this.mix.get(cardId);
    const lock = this.activeLock(cardId);
    this.setSamplePitch(channel, (mix?.samplePitch ?? 0) + (lock?.pitch ?? 0));
    channel.pan.pan.setTargetAtTime(
      Math.max(-1, Math.min(1, (mix?.pan ?? 0) + (lock?.pan ?? 0) / 100)),
      this.context.currentTime, 0.01);
    channel.level.gain.setTargetAtTime(10 ** ((lock?.level ?? 0) / 20),
      this.context.currentTime, 0.01);
  }

  /** Live RMS level of a sound card's send (event level triggers). */
  readSourceLevel(id: string) {
    if (!this.soundIds.has(id)) return 0;
    let tap = this.levelTaps.get(id);
    if (!tap) {
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 512;
      this.channel(id).send.connect(analyser);
      tap = { analyser, samples: new Float32Array(analyser.fftSize) };
      this.levelTaps.set(id, tap);
    }
    tap.analyser.getFloatTimeDomainData(tap.samples as Float32Array<ArrayBuffer>);
    let sum = 0;
    for (const sample of tap.samples) sum += sample * sample;
    return Math.sqrt(sum / tap.samples.length);
  }

  /** DJ deck EQ/filter for the deck this card belongs to (first
   * crossfader containing it). Flat/open when in no deck. */
  private applyDeck(id: string, channel: SoundChannel, instant = false) {
    const deck = deckForCard(this.faders.values(), id);
    const now = this.context.currentTime;
    const set = (param: AudioParam, value: number) =>
      instant ? param.value = value : param.setTargetAtTime(value, now, 0.01);
    set(channel.deckLow.gain, deck?.lowDb ?? 0);
    set(channel.deckMid.gain, deck?.midDb ?? 0);
    set(channel.deckHigh.gain, deck?.highDb ?? 0);
    const filter = deck ? deckFilter(deck) : { type: "lowpass" as BiquadFilterType, frequency: 20000 };
    if (channel.deckFilterNode.type !== filter.type) channel.deckFilterNode.type = filter.type;
    set(channel.deckFilterNode.frequency, filter.frequency);
  }

  private blend() {
    return blendGains(Array.from(this.faders, ([id, fader]) => {
      const position = this.previews.get(id);
      return position === undefined ? fader : { ...fader, position };
    }), this.soundIds);
  }

  private gateLevel(id: string) {
    const mix = this.mix.get(id);
    return mix?.muted || (this.soloActive && !mix?.solo) ? 0 : this.gains.get(id) ?? 1;
  }

  // While dragging, only the affected audio gates move. New voices and
  // unrelated transport updates must also respect the live position.
  previewFader(id: string, position?: number) {
    const fader = this.faders.get(id);
    if (!fader || this.previews.get(id) === position) return;
    if (position === undefined) this.previews.delete(id);
    else this.previews.set(id, position);
    this.gains = this.blend();
    const now = this.context.currentTime;
    for (const source of [...fader.a, ...fader.b]) {
      this.channels.get(source)?.gate.gain.setTargetAtTime(this.gateLevel(source), now, 0.005);
    }
  }
  private readonly effects = new Map<string, EffectChannel>();
  private readonly captures = new Map<GainNode, (id: string) => boolean>();
  private readonly controlConnections = new Map<string, { sourceId: string; output: GainNode; input: GainNode }>();
  // Envelope followers listen through an analyser tap; the control wire
  // feeds it like a ducker sidechain, nothing reaches the output.
  private readonly envelopes = new Map<string, {
    input: GainNode; analyser: AnalyserNode; samples: Float32Array;
    settings: EnvelopeSettings; value: number; readAt: number;
  }>();
  private soundIds = new Set<string>();
  private readonly destinations = new Map<string, Map<string, boolean>>();
  private masterSends = new Set<string>();
  // Cards whose routes are all bypassed: routed but silent, no master fallback.
  private silentRouted = new Set<string>();
  // Temporary Master-send holds (silent Live Input capture): the send
  // still feeds capture taps and downstream wires, just not Master.
  private readonly silentMaster = new Map<string, number>();
  private readonly modulation: ModulationEngine;
  private modulationPlan?: ModulationPlan;

  constructor(private readonly context: BaseAudioContext) {
    this.modulation = new ModulationEngine(context);
  }

  // One connection per destination ("master" or an effect id). Feedback
  // routes (self/cycle) pass through capped gain, a DC-blocking highpass,
  // a tanh soft clip and a 1 ms delay: WebAudio cycles need a DelayNode,
  // and the bounded loop cannot run away or latch at DC. The master
  // limiter remains the final ceiling.
  private connectRoute(sourceId: string, channel: MixerOutput, destination: string, feedback: boolean) {
    if (destination === "master") {
      Tone.connect(channel.send, Tone.getDestination());
      channel.connections.set(destination, { nodes: [], feedback: false });
      return;
    }
    const target = this.effects.get(destination);
    if (!target) return;
    // Per-route send gate: Sequencer Send rows close one input into an
    // effect without bypassing it, so tails already inside ring on.
    const gate = this.context.createGain();
    gate.gain.value = this.routeGateLevel(sourceId, destination);
    channel.send.connect(gate);
    if (!feedback) {
      gate.connect(target.input);
      channel.connections.set(destination, { nodes: [gate], feedback: false, gate });
      return;
    }
    const gain = this.context.createGain();
    gain.gain.value = feedbackRouteGain;
    const dcBlock = this.context.createBiquadFilter();
    dcBlock.type = "highpass";
    dcBlock.frequency.value = 15;
    // High-pass Q is in dB. The default +1 dB resonates near cutoff and
    // can sustain a subsonic tone through a 20 Hz low-pass return.
    dcBlock.Q.value = -3.0103; // Butterworth, no resonant peak
    const clip = this.context.createWaveShaper();
    const curve = new Float32Array(257);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(i / 128 - 1);
    clip.curve = curve;
    const delay = this.context.createDelay(0.01);
    delay.delayTime.value = 0.001;
    // Clip first, then the capped gain: loop gain stays below 1 at any
    // level, so feedback always decays instead of latching.
    gate.connect(clip).connect(dcBlock).connect(gain).connect(delay).connect(target.input);
    channel.connections.set(destination, { nodes: [gate, clip, dcBlock, gain, delay], feedback: true, gate });
  }

  private disconnectRoute(channel: MixerOutput, destination: string) {
    const connection = channel.connections.get(destination);
    if (!connection) return;
    if (destination === "master") Tone.disconnect(channel.send, Tone.getDestination());
    else if (connection.nodes.length) {
      channel.send.disconnect(connection.nodes[0]);
      for (const node of connection.nodes) node.disconnect();
    } else {
      const target = this.effects.get(destination);
      if (target) channel.send.disconnect(target.input);
    }
    channel.connections.delete(destination);
  }

  private disconnectAll(channel: MixerOutput) {
    for (const destination of [...channel.connections.keys()]) this.disconnectRoute(channel, destination);
  }

  private desiredDestinations(id: string): Map<string, boolean> {
    const desired = new Map(this.destinations.get(id));
    if ((!desired.size && !this.silentRouted.has(id)) || this.masterSends.has(id)) desired.set("master", false);
    if (this.silentMaster.has(id)) desired.delete("master");
    return desired;
  }

  /** Hold these cards' Master sends silent until the returned restore
   * runs. Capture taps and downstream wires keep carrying the signal;
   * only the audible Master route disconnects. Graph updates during
   * the hold respect it (desiredDestinations). */
  muteMasterSends(ids: readonly string[]) {
    const held = [...new Set(ids)];
    for (const id of held) {
      this.silentMaster.set(id, (this.silentMaster.get(id) ?? 0) + 1);
      const channel = this.effects.get(id) ?? this.channels.get(id);
      if (channel) this.syncConnections(id, channel);
    }
    let restored = false;
    return () => {
      if (restored) return;
      restored = true;
      for (const id of held) {
        const count = (this.silentMaster.get(id) ?? 1) - 1;
        if (count > 0) this.silentMaster.set(id, count);
        else this.silentMaster.delete(id);
        const channel = this.effects.get(id) ?? this.channels.get(id);
        if (channel) this.syncConnections(id, channel);
      }
    };
  }

  private syncConnections(id: string, channel: MixerOutput) {
    const desired = this.desiredDestinations(id);
    for (const [destination, connection] of [...channel.connections]) {
      if (desired.get(destination) !== connection.feedback) this.disconnectRoute(channel, destination);
    }
    for (const [destination, feedback] of desired) {
      if (!channel.connections.has(destination)) this.connectRoute(id, channel, destination, feedback);
    }
  }

  private channel(id: string) {
    const existing = this.channels.get(id);
    if (existing) return existing;
    const deckNode = (type: BiquadFilterType, frequency: number) => {
      const node = this.context.createBiquadFilter();
      node.type = type; node.frequency.value = frequency; node.Q.value = type === "peaking" ? 0.8 : 0.707;
      return node;
    };
    const channel: SoundChannel = { input: this.context.createGain(), level: this.context.createGain(), pan: this.context.createStereoPanner(),
      gate: this.context.createGain(), send: this.context.createGain(), connections: new Map(),
      deckLow: deckNode("lowshelf", 200), deckMid: deckNode("peaking", 1000),
      deckHigh: deckNode("highshelf", 4000), deckFilterNode: deckNode("lowpass", 20000) };
    // Explicit stereo upmix preserves the old unity center gain for mono sources.
    channel.pan.channelCount = 2;
    channel.pan.channelCountMode = "explicit";
    channel.input.connect(channel.level).connect(channel.pan).connect(channel.gate)
      .connect(channel.deckLow).connect(channel.deckMid).connect(channel.deckHigh)
      .connect(channel.deckFilterNode).connect(channel.send);
    const mix = this.mix.get(id);
    this.setSamplePitch(channel, (mix?.samplePitch ?? 0) + (this.activeLock(id)?.pitch ?? 0));
    if (mix?.width !== undefined && mix.width !== defaultStereoWidth) {
      channel.width = connectStereoWidth(this.context, channel.level, channel.pan, mix.width);
    }
    channel.pan.pan.value = Math.max(-1, Math.min(1, (mix?.pan ?? 0) + (this.activeLock(id)?.pan ?? 0) / 100));
    channel.level.gain.value = 10 ** ((this.activeLock(id)?.level ?? 0) / 20);
    channel.gate.gain.value = this.gateLevel(id);
    this.applyDeck(id, channel, true);
    for (const [capture, includes] of this.captures) {
      if (includes(id)) channel.level.connect(capture);
    }
    this.channels.set(id, channel);
    this.syncConnections(id, channel);
    return channel;
  }

  // Lazily insert pitch processing upstream of the level/capture tap.
  // Cards at their default pitch incur no processor cost; resetting bypasses the wet signal.
  private setSamplePitch(channel: SoundChannel, semitones: number) {
    if (semitones === (channel.semitones ?? 0)) return;
    if (!channel.pitch) {
      channel.input.disconnect(channel.level);
      channel.pitch = createSamplePitch(this.context, channel.input, channel.level, semitones);
    } else {
      channel.pitch.tune(semitones);
    }
    channel.semitones = semitones;
  }

  private correctRate(channel: SoundChannel, interval: number) {
    if (!channel.playback || (channel.interval ?? 0) === interval) return;
    if (!channel.correction) {
      channel.playback.disconnect(channel.input);
      channel.correction = createSamplePitch(this.context, channel.playback, channel.input, interval);
    } else channel.correction.tune(interval);
    channel.interval = interval;
  }

  input(id: string, playback = false) {
    const channel = this.channel(id);
    if (!playback) return channel.input;
    if (!channel.playback) {
      channel.playback = this.context.createGain();
      channel.playback.connect(channel.input);
      this.correctRate(channel, this.mix.get(id)?.stretchSemitones ?? 0);
    }
    return channel.playback;
  }

  output(id: string) {
    return this.effects.get(id)?.send ?? (this.soundIds.has(id) ? this.channel(id).send : undefined);
  }

  effectInput(id: string) {
    return this.effects.get(id)?.input;
  }

  soundInput(id: string) {
    return this.soundIds.has(id) ? this.channel(id).input : undefined;
  }

  limiterReduction(id: string) {
    return this.effects.get(id)?.limiterReduction ?? 0;
  }

  setResonatorNotes(id: string, notes: readonly number[]) {
    this.effects.get(id)?.setResonatorNotes(notes);
  }

  synthNote(id: string, note: number, velocity: number, on: boolean) {
    this.effects.get(id)?.synthNote(note, velocity, on);
  }

  effectNote(id: string, note: number, velocity: number, on: boolean) {
    this.effects.get(id)?.effectNote(note, velocity, on);
  }

  flushTails() {
    for (const effect of this.effects.values()) effect.flushTail();
  }

  readEnvelope(id: string) {
    const envelope = this.envelopes.get(id);
    if (!envelope) return 0;
    const now = performance.now();
    const elapsed = Math.min(250, Math.max(0, now - envelope.readAt));
    envelope.readAt = now;
    envelope.analyser.getFloatTimeDomainData(envelope.samples as Float32Array<ArrayBuffer>);
    let sum = 0;
    for (const sample of envelope.samples) sum += sample * sample;
    const rms = Math.sqrt(sum / envelope.samples.length);
    // Attack/Release/Gain can themselves be automated: live feedback
    // overrides the saved settings without rewriting them.
    const live = (parameter: ParameterId, fallback: number) =>
      readModulationFeedback(modulationTargetKey({ targetId: id, parameter })) ?? fallback;
    envelope.value = envelope.settings.bypass ? 0
      : envelopeStep(envelope.value, rms, { ...envelope.settings,
        attackMs: live("envFollowerAttack", envelope.settings.attackMs),
        releaseMs: live("envFollowerRelease", envelope.settings.releaseMs),
        gain: live("envFollowerGain", envelope.settings.gain) }, elapsed);
    return envelope.value;
  }

  private refreshModulation() {
    const plan = this.modulationPlan;
    if (!plan) {
      this.modulation.update([]);
      return;
    }
    const sources = new Map(plan.sources.map(({ id, settings }) => [id, settings]));
    this.modulation.update(plan.links.flatMap((route) => {
      const settings = sources.get(route.sourceId);
      if (!settings) return [];
      const { targetId, parameter } = route;
      const level = plan.levels.get(targetId);
      let binding: ParameterBinding | undefined;
      if (level !== undefined && parameter === "level") {
        binding = { ...bindParameter(level, this.channel(targetId).level.gain), gain: true };
      } else if (level !== undefined && parameter === "pan") {
        binding = bindParameter(this.mix.get(targetId)?.pan ?? 0, this.channel(targetId).pan.pan);
      } else if (level !== undefined && parameter === "width") {
        const channel = this.channel(targetId);
        const base = this.mix.get(targetId)?.width ?? defaultStereoWidth;
        channel.width ??= connectStereoWidth(this.context, channel.level, channel.pan, base);
        binding = { base, outputs: channel.width.outputs };
      } else if (parameter === "lfoRate" || parameter === "lfoDepth" || parameter === "lfoSmooth") {
        const target = sources.get(targetId);
        if (target?.type === "lfo") {
          binding = { base: parameter === "lfoRate" ? lfoBaseRate(target, plan.clock.bpm)
            : parameter === "lfoSmooth" ? target.smooth ?? 0 : target.depth, outputs: [] };
        }
      } else if (parameter === "samplePitch" && plan.values?.get(targetId)?.has(parameter)) {
        const channel = this.channel(targetId);
        binding = { base: plan.values.get(targetId)!.get(parameter)!.base, outputs: [],
          apply: (value) => this.setSamplePitch(channel,
            Math.round(value) + (this.activeLock(targetId)?.pitch ?? 0)) };
      } else if (plan.values?.get(targetId)?.has(parameter)) {
        const value = plan.values.get(targetId)!.get(parameter)!;
        binding = { base: value.base, min: value.min, max: value.max, outputs: [] };
      } else binding = this.effects.get(targetId)?.modulationParameter(parameter);
      return binding ? [{ route, settings, binding, clock: plan.clock,
        phase: plan.phases?.get(route.sourceId)
          ?? (settings.type === "envelope" ? () => this.readEnvelope(route.sourceId) : undefined) }] : [];
    }), sources);
  }

  captureCards(excludedId: string, sourceId?: string) {
    const input = this.context.createGain();
    const includes = (id: string) => id !== excludedId && (sourceId === undefined || id === sourceId);
    this.captures.set(input, includes);
    for (const [id, channel] of this.channels) {
      if (includes(id)) channel.level.connect(input);
    }
    return {
      input,
      dispose: () => {
        if (!this.captures.delete(input)) return;
        for (const [id, channel] of this.channels) {
          if (includes(id)) channel.level.disconnect(input);
        }
        input.disconnect();
      },
    };
  }

  // Print to Sound tap: sum the given cards' sends (post level/pan/gate
  // for sounds, post-processor for effects) into one capture input.
  captureOutputs(ids: readonly string[]) {
    const input = this.context.createGain();
    const sends: GainNode[] = [];
    for (const id of ids) {
      const send = this.output(id);
      if (send && !sends.includes(send)) { send.connect(input); sends.push(send); }
    }
    return {
      input,
      dispose: () => {
        for (const send of sends) send.disconnect(input);
        input.disconnect();
      },
    };
  }

  update(soundIds: Set<string>, effects: readonly StoredEffect[], routes: readonly AudioRoute[], bpm: number, readSource?: ReadSource,
    controls: readonly ControlRoute[] = [], modulation?: ModulationPlan, mix: ReadonlyMap<string, LiveMix> = new Map(), masterSends: readonly string[] = [], faders: ReadonlyMap<string, Crossfader> = new Map(),
    envelopeCards: readonly { id: string; settings: EnvelopeSettings }[] = [], silentRouted: readonly string[] = []) {
    const previousMix = this.mix;
    this.soundIds = soundIds;
    this.faders = faders;
    for (const id of this.previews.keys()) if (!faders.has(id)) this.previews.delete(id);
    this.gains = this.blend();
    this.mix = mix;
    this.soloActive = [...mix.values()].some(value => value.solo);
    for (const id of soundIds) {
      const channel = this.channels.get(id);
      if (!channel) continue;
      const value = mix.get(id);
      this.correctRate(channel, value?.stretchSemitones ?? 0);
      const lock = this.activeLock(id);
      this.setSamplePitch(channel, (value?.samplePitch ?? 0) + (lock?.pitch ?? 0));
      const width = value?.width ?? defaultStereoWidth;
      if (width !== (previousMix.get(id)?.width ?? defaultStereoWidth)) {
        if (channel.width) channel.width.adjust(width);
        else if (width !== defaultStereoWidth) channel.width = connectStereoWidth(this.context, channel.level, channel.pan, width);
      }
      channel.pan.pan.setTargetAtTime(
        Math.max(-1, Math.min(1, (value?.pan ?? 0) + (lock?.pan ?? 0) / 100)),
        this.context.currentTime, 0.01);
      channel.level.gain.setTargetAtTime(10 ** ((lock?.level ?? 0) / 20),
        this.context.currentTime, 0.01);
      channel.gate.gain.setTargetAtTime(this.gateLevel(id), this.context.currentTime, 0.01);
      this.applyDeck(id, channel);
    }
    this.masterSends = new Set(masterSends);
    this.silentRouted = new Set(silentRouted);
    const activeEffects = new Set(effects.map(({ id }) => id));
    // Compute cycle membership once per graph update, including for voices
    // first played after this update.
    const feedback = feedbackRoutes(routes);
    this.destinations.clear();
    for (const { soundId, filterId } of routes) {
      if (!activeEffects.has(filterId)) continue;
      const outputs = this.destinations.get(soundId) ?? new Map<string, boolean>();
      outputs.set(filterId, feedback.has(routeKey(soundId, filterId)));
      this.destinations.set(soundId, outputs);
    }
    for (const { id, settings } of effects) {
      let effect = this.effects.get(id);
      // Consolidated-card mode switch (Slicer Shuffle/Stutter, Delay
      // taps, Drive Clip/Fold) changes the settings type: rebuild the
      // channel with the sibling engine and let syncConnections below
      // rewire both directions.
      if (effect && effect.effectType !== settings.type) {
        for (const channel of [...this.channels.values(), ...this.effects.values()]) {
          if (channel !== effect) this.disconnectRoute(channel, id);
        }
        this.disconnectAll(effect);
        effect.dispose();
        this.effects.delete(id);
        effect = undefined;
      }
      if (effect) effect.update(settings, bpm, readSource);
      else this.effects.set(id, new EffectChannel(this.context, settings, bpm, readSource, () => this.refreshModulation()));
    }
    const controlSources = new Map(controls.map(({ sourceId, targetId }) => [targetId, sourceId]));
    for (const [id, { sourceId, output, input }] of this.controlConnections) {
      if (sourceId === controlSources.get(id)) continue;
      output.disconnect(input);
      this.controlConnections.delete(id);
      this.effects.get(id)?.setCarrierConnected(false);
    }
    for (const [id, channel] of this.channels) {
      if (!soundIds.has(id)) {
        channel.input.disconnect();
        channel.correction?.dispose();
        channel.playback?.disconnect();
        channel.pitch?.dispose();
        channel.level.disconnect();
        channel.width?.dispose();
        channel.pan.disconnect();
        channel.gate.disconnect();
        channel.deckLow.disconnect(); channel.deckMid.disconnect();
        channel.deckHigh.disconnect(); channel.deckFilterNode.disconnect();
        this.disconnectAll(channel);
        this.channels.delete(id);
      }
    }
    for (const [id, effect] of this.effects) {
      if (!activeEffects.has(id)) {
        // Drop wires into the removed effect before disposing it.
        for (const channel of [...this.channels.values(), ...this.effects.values()]) this.disconnectRoute(channel, id);
        this.disconnectAll(effect);
        effect.dispose();
        this.effects.delete(id);
      }
    }
    // Sync every source's destination set (fan-out, fan-in, feedback).
    // Analyser taps on send stay connected.
    for (const [id, channel] of this.channels) this.syncConnections(id, channel);
    for (const [id, effect] of this.effects) if (activeEffects.has(id)) this.syncConnections(id, effect);
    const liveEnvelopes = new Set(envelopeCards.map(({ id }) => id));
    for (const [id, envelope] of this.envelopes) {
      if (liveEnvelopes.has(id)) continue;
      envelope.input.disconnect();
      envelope.analyser.disconnect();
      this.envelopes.delete(id);
    }
    for (const { id, settings } of envelopeCards) {
      const existing = this.envelopes.get(id);
      if (existing) existing.settings = settings;
      else {
        const input = this.context.createGain();
        const analyser = this.context.createAnalyser();
        analyser.fftSize = 1024;
        input.connect(analyser);
        this.envelopes.set(id, { input, analyser, samples: new Float32Array(analyser.fftSize),
          settings, value: 0, readAt: performance.now() });
      }
    }
    for (const { sourceId, targetId } of controls) {
      if (this.controlConnections.has(targetId)) continue;
      const output = this.output(sourceId);
      const input = this.effects.get(targetId)?.controlInput ?? this.envelopes.get(targetId)?.input;
      if (!output || !input) continue;
      output.connect(input);
      this.controlConnections.set(targetId, { sourceId, output, input });
      this.effects.get(targetId)?.setCarrierConnected(true);
    }
    this.modulationPlan = modulation;
    this.refreshModulation();
  }
}

const mixers = new WeakMap<BaseAudioContext, CardMixer>();

export function configureCardMixer(soundIds: Set<string>, effects: readonly StoredEffect[], routes: readonly AudioRoute[], bpm: number,
  readSource?: ReadSource, controls?: readonly ControlRoute[], modulation?: ModulationPlan, mix?: ReadonlyMap<string, LiveMix>, masterSends?: readonly string[], faders?: ReadonlyMap<string, Crossfader>,
  envelopeCards?: readonly { id: string; settings: EnvelopeSettings }[], silentRouted?: readonly string[]) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  let mixer = mixers.get(context);
  if (!mixer) {
    mixer = new CardMixer(context);
    mixers.set(context, mixer);
  }
  mixer.update(soundIds, effects, routes, bpm, readSource, controls, modulation, mix, masterSends, faders, envelopeCards, silentRouted);
}

export function previewCrossfade(id: string, position?: number) {
  mixers.get(Tone.getContext().rawContext as BaseAudioContext)?.previewFader(id, position);
}

export function getCardInput(id: string | undefined, playback = false) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  return (id && mixers.get(context)?.input(id, playback)) || Tone.getDestination();
}

/** An effect card's audio input node (Live Input feeds its own). */
export function getEffectInput(id: string) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  return mixers.get(context)?.effectInput(id);
}

/** A sound/blank card's channel input: the Live strip feeds here so
 * live audio mixes with the sample through level/pan/width/wires. */
export function getSoundInput(id: string) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  return mixers.get(context)?.soundInput(id);
}

export function getCardOutput(id: string) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  return mixers.get(context)?.output(id);
}

export function limiterReduction(id: string) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  return mixers.get(context)?.limiterReduction(id) ?? 0;
}

export function captureCards(excludedId: string, sourceId?: string) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  const mixer = mixers.get(context);
  if (!mixer) throw new Error("The card mixer is unavailable.");
  return mixer.captureCards(excludedId, sourceId);
}

export function captureCardOutputs(ids: readonly string[]) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  const mixer = mixers.get(context);
  if (!mixer) throw new Error("The card mixer is unavailable.");
  return mixer.captureOutputs(ids);
}

/** Silence these cards' audible Master sends until restore runs
 * (silent Live Input capture); taps/wires keep carrying signal. */
export function muteMasterSends(ids: readonly string[]) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  return mixers.get(context)?.muteMasterSends(ids) ?? (() => {});
}

export function setResonatorNotes(id: string, notes: readonly number[]) {
  mixers.get(Tone.getContext().rawContext as BaseAudioContext)?.setResonatorNotes(id, notes);
}

/** A/B audition: play a buffer region through a card's output at a
 * given gain (matched-level original vs synth comparison). */
export function auditionRegion(id: string, buffer: AudioBuffer, start: number, end: number, gainValue: number) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const gain = context.createGain();
  gain.gain.value = gainValue;
  source.connect(gain);
  const output = mixers.get(context)?.output(id);
  if (output) gain.connect(output); else gain.connect(Tone.getDestination() as unknown as AudioNode);
  source.onended = () => { source.disconnect(); gain.disconnect(); };
  source.start(context.currentTime, start, Math.max(0.01, end - start));
  return () => { try { source.stop(); } catch { /* already ended */ } };
}

export function synthNote(id: string, note: number, velocity: number, on: boolean) {
  mixers.get(Tone.getContext().rawContext as BaseAudioContext)?.synthNote(id, note, velocity, on);
}

export function effectNote(id: string, note: number, velocity: number, on: boolean) {
  mixers.get(Tone.getContext().rawContext as BaseAudioContext)?.effectNote(id, note, velocity, on);
}

export function inspectMixerCounts() {
  return mixers.get(Tone.getContext().rawContext as BaseAudioContext)?.counts();
}

export function readEnvelopeLevel(id: string) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  return mixers.get(context)?.readEnvelope(id) ?? 0;
}

export function flushEffectTails() {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  mixers.get(context)?.flushTails();
}

export function resetCardMixer() {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  mixers.get(context)?.update(new Set(), [], [], defaultBpm);
}

export function setRouteSendGate(owner: string, sourceId: string, destination: string, value: number | null) {
  mixers.get(Tone.getContext().rawContext as BaseAudioContext)?.setRouteGate(owner, sourceId, destination, value);
}
export function clearRouteSendGates(owner: string) {
  mixers.get(Tone.getContext().rawContext as BaseAudioContext)?.clearRouteGates(owner);
}
export function readCardLevel(id: string) {
  return mixers.get(Tone.getContext().rawContext as BaseAudioContext)?.readSourceLevel(id) ?? 0;
}

export function setCardParameterLock(owner: string, cardId: string,
  lock: { pitch?: number; level?: number; pan?: number } | null) {
  mixers.get(Tone.getContext().rawContext as BaseAudioContext)?.setParameterLock(owner, cardId, lock);
}
export function clearCardParameterLocks(ownerPrefix: string) {
  mixers.get(Tone.getContext().rawContext as BaseAudioContext)?.clearParameterLocks(ownerPrefix);
}
