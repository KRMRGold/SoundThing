// Fast (offline) export: render cards and their downstream effect
// chains in an OfflineAudioContext, faster than realtime. This is a
// reconstruction, not the live graph: looping sound cards plus
// scheduled one-shot events (Sequencer steps/piano roll, Chain cells,
// rack grooves) through Filter/EQ/Delay/Reverb/Drive/Compressor/
// Limiter/Bus (incl. Bus width), with LFO/Automation curves applied
// to supported parameters. Anything else sounding (Synth, envelope/
// playhead modulation, other effects, section/spectral edits, extra
// heads) makes the caller fall back to realtime capture instead of
// silently rendering something different.
import type { EffectSettings } from "./routing";
import { delaySeconds } from "./routing";
import { defaultDraw, drawBandFrequencies, drawBandGains } from "./creativeFilterSettings";
import { createCompressor } from "./dynamics";
import { createUtilityFx } from "./utilityFx";
import { createResonator } from "./resonator";
import { createSynth } from "./synth";
import { createGranulator } from "./granulator";
import { createTape } from "./tape";
import { createShuffler } from "./shuffler";
import { createBitcrush, createMultitap, createNoisify } from "./bespokeEffects";
import { createVocoder } from "./vocoder";
import { createCrossSynth, createPhysical } from "./crossPhysical";
import { createFreqShift, createGranularDelay, createRepeater, createSpectral, createWavefolder } from "./experimentalEffects";
import { createDucker } from "./ducker";
import { driftFactor, type LoopDrift } from "./drift";
import { deckFilter, type DeckSettings } from "./crossfader";

export type OfflineCard = {
  id: string;
  buffer?: AudioBuffer;
  start: number;
  end: number;
  playheadStart?: number;
  reverse?: boolean;
  rate: number;
  levelDb: number;
  pan: number;
  muted?: boolean;
  solo?: boolean;
  loop: boolean;
  playing: boolean;
  effect?: EffectSettings;
  outputs: readonly string[];
  masterOutput?: boolean;
  width?: number;
  /** Crossfader/deck blend gain for this card (1 = untouched). */
  deckGain?: number;
  /** DJ deck EQ/filter for this card. */
  deck?: DeckSettings;
  controlSourceId?: string;
  /** Drifting loop: rate wanders deterministically (driftFactor). */
  drift?: LoopDrift;
};

/** One scheduled trigger (Sequencer/Chain/rack) rendered offline. */
export type OfflineEvent = {
  cardId: string;
  /** Sequencer/Chain/rack card that scheduled this event (stems). */
  sourceId?: string;
  buffer?: AudioBuffer;
  start: number;
  end: number;
  time: number;
  duration?: number;
  rate: number;
  levelDb: number;
  pan: number;
  reverse?: boolean;
  loop?: boolean;
  /** Play a Synth card note instead of a sample buffer. */
  synthNote?: number;
  velocity?: number;
};

/** Sampled modulation curve in AudioParam units, evenly spaced. */
export type OfflineAutomation = {
  cardId: string;
  parameter: string;
  values: readonly number[];
  interval: number;
};

const supportedEffects = new Set(["delay", "reverb", "eq", "distortion", "compressor", "limiter", "bus",
  "lowpass", "highpass", "bandpass", "notch", "allpass", "lowshelf", "highshelf", "peaking", "draw",
  "utilityFx", "resonator", "synth", "ducker", "tape", "shuffler", "granulator", "multitap",
  "bitcrush", "noisify", "vocoder", "spectral", "wavefolder", "repeater", "freqShift",
  "granularDelay", "crossSynth", "physical"]);

/** Why fast render cannot represent this set of cards, or undefined. */
export function offlineUnsupported(cards: readonly OfflineCard[]): string | undefined {
  for (const card of cards) {
    if (card.effect && !card.effect.bypass && !supportedEffects.has(card.effect.type)) {
      return `${card.effect.type} cards`;
    }
  }
  return undefined;
}

function selectionBuffer(context: OfflineAudioContext, card: { buffer?: AudioBuffer; start: number; end: number; reverse?: boolean }): AudioBuffer | undefined {
  const source = card.buffer;
  if (!source) return undefined;
  const rate = source.sampleRate;
  const startFrame = Math.max(0, Math.floor(card.start * rate));
  const endFrame = Math.min(source.length, Math.ceil(card.end * rate));
  const frames = Math.max(1, endFrame - startFrame);
  const out = context.createBuffer(Math.min(2, source.numberOfChannels), frames, rate);
  for (let channel = 0; channel < out.numberOfChannels; channel++) {
    const from = source.getChannelData(Math.min(channel, source.numberOfChannels - 1));
    const to = out.getChannelData(channel);
    for (let i = 0; i < frames; i++) {
      to[i] = card.reverse ? from[endFrame - 1 - i] : from[startFrame + i];
    }
  }
  return out;
}

function impulse(context: OfflineAudioContext, seconds: number, decayPercent: number): AudioBuffer {
  const rate = context.sampleRate;
  const frames = Math.max(1, Math.floor(seconds * rate));
  const buffer = context.createBuffer(2, frames, rate);
  const decay = Math.max(0.5, decayPercent / 100 * 4);
  let seed = 22222;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < frames; i++) data[i] = random() * Math.exp(-decay * i / frames);
  }
  return buffer;
}

/** Mid/side stereo width: 100% = unchanged, 0 = mono, 200 = wide.
 * Returns nodes plus the side-gain param (width% / 100) for automation. */
function widthChain(context: OfflineAudioContext, widthPercent: number) {
  const input = context.createGain();
  const output = context.createGain();
  const splitter = context.createChannelSplitter(2);
  const merger = context.createChannelMerger(2);
  const side = context.createGain();
  side.gain.value = Math.max(0, widthPercent) / 100;
  const gains = [0.5, 0.5, -0.5, 0.5].map((value) => {
    const gain = context.createGain(); gain.gain.value = value; return gain;
  });
  // mid = (L+R)/2 -> both; side = (L-R)/2 * width -> L +, R -
  input.connect(splitter);
  splitter.connect(gains[0], 0); splitter.connect(gains[1], 1);
  gains[0].connect(merger, 0, 0); gains[0].connect(merger, 0, 1);
  gains[1].connect(merger, 0, 0); gains[1].connect(merger, 0, 1);
  splitter.connect(gains[2], 1); // -R/2
  const leftHalf = context.createGain(); leftHalf.gain.value = 0.5;
  splitter.connect(leftHalf, 0);
  leftHalf.connect(side); gains[2].connect(side);
  const sideRight = context.createGain(); sideRight.gain.value = -1;
  side.connect(merger, 0, 0); side.connect(sideRight).connect(merger, 0, 1);
  merger.connect(output);
  return { input, output, sideGain: side.gain };
}

/** Build one effect's offline chain: input -> output. */
function effectChain(context: OfflineAudioContext, settings: EffectSettings, bpm: number, hasKey = false) {
  const input = context.createGain();
  const output = context.createGain();
  const params: Record<string, AudioParam> = {};
  let ready: Promise<void> = Promise.resolve();
  let synth: ReturnType<typeof createSynth> | undefined;
  let key: AudioNode | undefined;
  if (settings.bypass) { input.connect(output); return { input, output, params, ready, synth, key }; }
  const wetDry = (wetNode: AudioNode, mix: number, dryLevel?: number) => {
    const wet = context.createGain(); wet.gain.value = mix / 100;
    const dry = context.createGain(); dry.gain.value = dryLevel ?? 1 - mix / 100;
    input.connect(dry).connect(output);
    wetNode.connect(wet).connect(output);
    params.mix = wet.gain; params.mixDry = dry.gain;
    return input;
  };
  switch (settings.type) {
    case "delay": {
      const delay = context.createDelay(4);
      delay.delayTime.value = delaySeconds(settings.beats, bpm);
      const feedback = context.createGain();
      feedback.gain.value = Math.min(0.95, settings.feedback / 100);
      input.connect(delay); delay.connect(feedback).connect(delay);
      params.feedback = feedback.gain;
      wetDry(delay, settings.mix);
      break;
    }
    case "reverb": {
      const convolver = context.createConvolver();
      const seconds = typeof settings.impulse === "string" ? 2.5
        : Math.max(0.1, settings.impulse.end - settings.impulse.start);
      convolver.buffer = impulse(context, seconds, settings.decay);
      const pre = context.createDelay(1);
      pre.delayTime.value = settings.preDelayMs / 1000;
      input.connect(pre).connect(convolver);
      wetDry(convolver, settings.mix, settings.dry !== undefined ? settings.dry / 100 : undefined);
      break;
    }
    case "eq": {
      let head: AudioNode = input;
      const bandTypes = ["lowshelf", "peaking", "peaking", "highshelf"] as const;
      settings.bands.forEach((band, index) => {
        const filter = context.createBiquadFilter();
        filter.type = bandTypes[index]; filter.frequency.value = band.frequency;
        filter.Q.value = band.q; filter.gain.value = band.gainDb;
        head.connect(filter); head = filter;
      });
      head.connect(output);
      break;
    }
    case "distortion": {
      const shaper = context.createWaveShaper();
      const drive = 1 + (settings.mode === "saturate" ? settings.drive * .55 : settings.drive) / 6;
      const curve = new Float32Array(1025);
      for (let i = 0; i < curve.length; i++) {
        const x = i / (curve.length - 1) * 2 - 1;
        curve[i] = Math.tanh(drive * x) / Math.tanh(drive);
      }
      shaper.curve = curve;
      const tone = context.createBiquadFilter();
      tone.type = "lowpass"; tone.frequency.value = settings.tone;
      input.connect(shaper).connect(tone);
      wetDry(tone, settings.mix);
      break;
    }
    case "compressor": case "limiter": {
      if (settings.type === "compressor") {
        // Same graph as live, so Standard and OTT render identically.
        const comp = createCompressor(context);
        comp.update(settings, (param, value) => { param.value = value; });
        input.connect(comp.input); comp.output.connect(output);
      } else {
        const comp = context.createDynamicsCompressor();
        comp.threshold.value = settings.ceiling; comp.ratio.value = 20;
        comp.attack.value = 0.001; comp.release.value = settings.release / 1000;
        input.connect(comp).connect(output);
      }
      break;
    }
    case "bus": {
      const level = context.createGain();
      level.gain.value = 10 ** (settings.levelDb / 20);
      const pan = context.createStereoPanner();
      pan.pan.value = settings.pan / 100;
      const width = widthChain(context, settings.width ?? 100);
      params.busLevel = level.gain; params.busPan = pan.pan; params.busWidth = width.sideGain;
      input.connect(level).connect(pan).connect(width.input);
      width.output.connect(output);
      break;
    }
    case "draw": {
      const draw = settings.draw ?? defaultDraw;
      let head: AudioNode = input;
      drawBandGains(draw).forEach((gain, index) => {
        const filter = context.createBiquadFilter();
        filter.type = "peaking"; filter.frequency.value = drawBandFrequencies[index];
        filter.Q.value = 1.1; filter.gain.value = gain;
        head.connect(filter); head = filter;
      });
      wetDry(head, draw.mix);
      break;
    }
    case "utilityFx": {
      // Same graph as live (modulation/pitch native; transient/gate
      // worklet awaited by the renderer before it starts).
      const utility = createUtilityFx(context, settings);
      ready = utility.ready;
      key = utility.key;
      input.connect(utility.input);
      wetDry(utility.output, settings.mix);
      break;
    }
    case "resonator": {
      const resonator = createResonator(context);
      resonator.update(settings, (param, value) => { param.value = value; });
      input.connect(resonator.input);
      wetDry(resonator.output, settings.mix);
      break;
    }
    case "synth": {
      synth = createSynth(context);
      synth.update(settings);
      wetDry(synth.output, settings.mix);
      break;
    }
    case "ducker": {
      const ducker = createDucker(context, settings, undefined, bpm);
      ready = ducker.ready;
      key = ducker.key;
      input.connect(ducker.gain).connect(output);
      break;
    }
    case "tape": case "shuffler": case "granulator": case "multitap": case "bitcrush":
    case "noisify": case "vocoder": case "spectral": case "wavefolder": case "repeater":
    case "freqShift": case "granularDelay": case "crossSynth": case "physical": {
      // Same live graph as the card, rendered offline. Worklet
      // processors are awaited via `ready` before rendering starts;
      // a wired key/carrier/shape source lands on `key`.
      const fx = settings.type === "tape" ? createTape(context, settings)
        : settings.type === "shuffler" ? createShuffler(context, settings, undefined, bpm)
        : settings.type === "granulator" ? createGranulator(context,
            settings.freeze ? { ...settings, freeze: false } : settings)
        : settings.type === "multitap" ? createMultitap(context, settings, bpm)
        : settings.type === "bitcrush" ? createBitcrush(context, settings)
        : settings.type === "noisify" ? createNoisify(context, settings)
        : settings.type === "vocoder" ? createVocoder(context, settings)
        : settings.type === "spectral" ? createSpectral(context, settings)
        : settings.type === "wavefolder" ? createWavefolder(context, settings)
        : settings.type === "repeater" ? createRepeater(context, settings, bpm)
        : settings.type === "freqShift" ? createFreqShift(context, settings)
        : settings.type === "granularDelay" ? createGranularDelay(context, settings)
        : settings.type === "crossSynth" ? createCrossSynth(context, settings)
        : createPhysical(context, settings);
      if ("ready" in fx) ready = fx.ready;
      if (settings.type === "granulator" && settings.freeze && "parameter" in fx) {
        // A frozen live buffer cannot travel into the render; let the
        // render's own input fill the buffer, then freeze that moment.
        const warmup = Math.min(2, settings.position / 1000 + 0.25);
        ready = ready.then(() => {
          const freeze = fx.parameter("freeze");
          freeze?.setValueAtTime(0, 0);
          freeze?.setValueAtTime(1, warmup);
        });
      }
      if ("carrierInput" in fx) { key = fx.carrierInput; if (hasKey) fx.setExternalCarrier(true); }
      if ("shapeInput" in fx) key = fx.shapeInput;
      input.connect(fx.input);
      wetDry(fx.output, settings.mix);
      break;
    }
    default: {
      // Standard filter types.
      const filter = context.createBiquadFilter();
      const s = settings as { type: BiquadFilterType; cutoff: number; resonance: number; gainDb?: number };
      filter.type = s.type; filter.frequency.value = s.cutoff;
      filter.Q.value = s.resonance; filter.gain.value = s.gainDb ?? 0;
      params.cutoff = filter.frequency; params.resonance = filter.Q;
      input.connect(filter).connect(output);
    }
  }
  const gainDb = settings.outputGainDb ?? 0;
  if (gainDb) output.gain.value = 10 ** (gainDb / 20);
  params.outputGain = output.gain;
  return { input, output, params, ready, synth, key };
}

function stemReaches(cards: readonly OfflineCard[], from: string, stemId: string): boolean {
  // A stem render includes events on cards wired into the stem card
  // (e.g. Sequencer-triggered sounds feeding a Bus stem) and events
  // on the stem card itself.
  const seen = new Set<string>();
  const queue = [from];
  while (queue.length) {
    const id = queue.pop()!;
    if (id === stemId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...(cards.find((card) => card.id === id)?.outputs ?? []));
  }
  return false;
}

export type OfflineRender = { channels: Float32Array[]; sampleRate: number; peak: number };

/** Render `seconds` of the given cards. With `onlyCardId`, render just
 * that card through its downstream chain (a stem). */
export async function renderOffline(cards: readonly OfflineCard[], seconds: number, bpm: number,
  onlyCardId?: string, events: readonly OfflineEvent[] = [],
  automation: readonly OfflineAutomation[] = []): Promise<OfflineRender> {
  const sampleRate = 48000;
  const context = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const inputs = new Map<string, GainNode>();
  const outputs = new Map<string, GainNode>();
  const cardParams = new Map<string, Record<string, AudioParam>>();
  const synths = new Map<string, ReturnType<typeof createSynth>>();
  const keys = new Map<string, AudioNode>();
  const readyPromises: Promise<void>[] = [];
  for (const card of cards) {
    const input = context.createGain();
    const output = context.createGain();
    inputs.set(card.id, input);
    outputs.set(card.id, output);
    if (card.effect && (card.effect.bypass || supportedEffects.has(card.effect.type))) {
      const chain = effectChain(context, card.effect, bpm, Boolean(card.controlSourceId));
      input.connect(chain.input);
      chain.output.connect(output);
      cardParams.set(card.id, chain.params);
      readyPromises.push(chain.ready);
      if (chain.synth) synths.set(card.id, chain.synth);
      if (chain.key) keys.set(card.id, chain.key);
    } else if (!card.effect) {
      // Sound-card level/pan/width stage so modulation can move them;
      // loop/event sources connect here instead of straight to input.
      const level = context.createGain();
      const pan = context.createStereoPanner();
      const width = widthChain(context, card.width ?? 100);
      level.connect(width.input); width.output.connect(pan);
      if (card.deck || card.deckGain !== undefined) {
        const deckGain = context.createGain();
        deckGain.gain.value = card.deckGain ?? 1;
        const low = context.createBiquadFilter(); low.type = "lowshelf"; low.frequency.value = 200;
        low.gain.value = card.deck?.lowDb ?? 0;
        const mid = context.createBiquadFilter(); mid.type = "peaking"; mid.frequency.value = 1000;
        mid.Q.value = 0.7; mid.gain.value = card.deck?.midDb ?? 0;
        const high = context.createBiquadFilter(); high.type = "highshelf"; high.frequency.value = 4000;
        high.gain.value = card.deck?.highDb ?? 0;
        const filter = context.createBiquadFilter();
        const deckShape = card.deck ? deckFilter(card.deck) : { type: "lowpass" as BiquadFilterType, frequency: 20000 };
        filter.type = deckShape.type; filter.frequency.value = deckShape.frequency;
        pan.connect(deckGain).connect(low).connect(mid).connect(high).connect(filter).connect(output);
      } else pan.connect(output);
      inputs.set(card.id, level);
      cardParams.set(card.id, { level: level.gain, pan: pan.pan, width: width.sideGain });
    }
    // Unsupported effect cards stay disconnected: the caller only
    // fast-renders when none of them are reachable from a sounding card.
  }
  for (const card of cards) {
    const key = keys.get(card.id);
    const source = card.controlSourceId ? outputs.get(card.controlSourceId) : undefined;
    if (key && source) source.connect(key);
  }
  for (const curve of automation) {
    const param = cardParams.get(curve.cardId)?.[curve.parameter];
    if (!param || !curve.values.length) continue;
    param.setValueCurveAtTime(Float32Array.from(curve.values), 0,
      Math.max(curve.interval, curve.interval * (curve.values.length - 1)));
    if (curve.parameter === "mix") {
      const dry = cardParams.get(curve.cardId)?.mixDry;
      if (dry) dry.setValueCurveAtTime(
        Float32Array.from(curve.values, (value) => 1 - value), 0,
        Math.max(curve.interval, curve.interval * (curve.values.length - 1)));
    }
  }
  const anySolo = cards.some((card) => card.solo && !card.effect);
  for (const card of cards) {
    const output = outputs.get(card.id)!;
    const targets = card.outputs.filter((id) => byId.has(id));
    if (onlyCardId) {
      // Stem: follow the chain; terminals land on the destination.
      if (!targets.length || card.masterOutput) output.connect(context.destination);
    } else if (!targets.length || card.masterOutput) output.connect(context.destination);
    for (const target of targets) output.connect(inputs.get(target)!);
    if (card.effect || !card.playing || !card.buffer) continue;
    if (onlyCardId && card.id !== onlyCardId) continue;
    if (card.muted || (anySolo && !card.solo)) continue;
    const buffer = selectionBuffer(context, card);
    if (!buffer) continue;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = card.loop;
    source.playbackRate.value = Math.max(0.05, Math.min(4, card.rate));
    if (card.drift?.enabled && card.loop) {
      const steps = Math.max(2, Math.ceil(seconds / 0.1) + 1);
      const curve = Float32Array.from({ length: steps }, (_, i) =>
        Math.max(0.05, Math.min(4, card.rate * driftFactor(card.drift!, i * 0.1))));
      source.playbackRate.setValueCurveAtTime(curve, 0, seconds);
    }
    const automated = new Set(automation.filter((curve) => curve.cardId === card.id)
      .map((curve) => curve.parameter));
    const level = context.createGain();
    level.gain.value = automated.has("level") ? 1 : 10 ** (card.levelDb / 20);
    const pan = context.createStereoPanner();
    pan.pan.value = automated.has("pan") ? 0 : Math.max(-1, Math.min(1, card.pan));
    source.connect(level).connect(pan).connect(inputs.get(card.id)!);
    const offset = card.playheadStart !== undefined
      ? Math.max(0, Math.min(buffer.duration - 0.001,
          card.reverse ? card.end - card.playheadStart : card.playheadStart - card.start))
      : 0;
    source.start(0, offset);
  }
  const synthActions: { at: number; run: () => void }[] = [];
  for (const event of events) {
    const card = byId.get(event.cardId);
    if (!card || event.time >= seconds) continue;
    if (onlyCardId && event.cardId !== onlyCardId && event.sourceId !== onlyCardId
      && !stemReaches(cards, event.cardId, onlyCardId)) continue;
    if (card.muted || (anySolo && !card.solo && !card.effect)) continue;
    if (event.synthNote !== undefined) {
      const synth = synths.get(event.cardId);
      if (!synth) continue;
      const at = Math.max(0, event.time);
      const offAt = Math.min(seconds, at + Math.max(0.03, event.duration ?? 0.25));
      synthActions.push({ at, run: () => synth.noteOn(event.synthNote!, event.velocity ?? 0.9) });
      synthActions.push({ at: offAt, run: () => synth.noteOff(event.synthNote!) });
      continue;
    }
    const buffer = selectionBuffer(context, event);
    if (!buffer) continue;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = Boolean(event.loop);
    source.playbackRate.value = Math.max(0.05, Math.min(8, event.rate));
    const level = context.createGain();
    level.gain.value = 10 ** (event.levelDb / 20);
    const pan = context.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, event.pan));
    source.connect(level).connect(pan).connect(inputs.get(event.cardId)!);
    const startAt = Math.max(0, event.time);
    if (event.duration !== undefined && event.duration > 0.02) {
      const endAt = startAt + event.duration;
      level.gain.setValueAtTime(level.gain.value, Math.max(startAt, endAt - 0.015));
      level.gain.linearRampToValueAtTime(0, endAt);
      source.start(startAt); source.stop(Math.min(seconds, endAt + 0.02));
    } else source.start(startAt);
  }
  await Promise.all(readyPromises);
  // Synth notes are scheduled by suspending the offline clock at
  // each note on/off, so the live voice code renders identically.
  const byTime = new Map<number, (() => void)[]>();
  for (const action of synthActions) {
    const at = Math.min(seconds - 0.001, Math.round(action.at * 1000) / 1000);
    if (at < 0) continue;
    byTime.set(at, [...(byTime.get(at) ?? []), action.run]);
  }
  for (const [at, runs] of [...byTime].sort((a, b) => a[0] - b[0])) {
    if (at === 0) { runs.forEach((run) => run()); continue; }
    void context.suspend(at).then(() => {
      runs.forEach((run) => run());
      return context.resume();
    });
  }
  const rendered = await context.startRendering();
  const channels = [rendered.getChannelData(0).slice(), rendered.getChannelData(1).slice()];
  let peak = 0;
  for (const channel of channels) for (const value of channel) peak = Math.max(peak, Math.abs(value));
  return { channels, sampleRate, peak };
}
