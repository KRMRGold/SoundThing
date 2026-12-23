// Fast (offline) export: render the loop cards and their downstream
// effect chains in an OfflineAudioContext, faster than realtime.
// This is a reconstruction, not the live graph: it covers looping
// sound cards (selection, playhead start, reverse, rate, level, pan)
// through Filter/EQ/Delay/Reverb/Drive/Compressor/Limiter/Bus.
// Anything else sounding (Chain, Sequencer, racks, Synth, modulation,
// other effects, section/spectral edits, extra heads) makes the
// caller fall back to the realtime capture instead of silently
// rendering something different.
import type { EffectSettings } from "./routing";
import { delaySeconds } from "./routing";
import { defaultDraw, drawBandFrequencies, drawBandGains } from "./creativeFilterSettings";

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
};

const supportedEffects = new Set(["delay", "reverb", "eq", "distortion", "compressor", "limiter", "bus",
  "lowpass", "highpass", "bandpass", "notch", "allpass", "lowshelf", "highshelf", "peaking", "draw"]);

/** Why fast render cannot represent this set of cards, or undefined. */
export function offlineUnsupported(cards: readonly OfflineCard[]): string | undefined {
  for (const card of cards) {
    if (card.effect && !card.effect.bypass && !supportedEffects.has(card.effect.type)) {
      return `${card.effect.type} cards`;
    }
  }
  return undefined;
}

function selectionBuffer(context: OfflineAudioContext, card: OfflineCard): AudioBuffer | undefined {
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

/** Build one effect's offline chain: input -> output. */
function effectChain(context: OfflineAudioContext, settings: EffectSettings, bpm: number) {
  const input = context.createGain();
  const output = context.createGain();
  if (settings.bypass) { input.connect(output); return { input, output }; }
  const wetDry = (wetNode: AudioNode, mix: number, dryLevel?: number) => {
    const wet = context.createGain(); wet.gain.value = mix / 100;
    const dry = context.createGain(); dry.gain.value = dryLevel ?? 1 - mix / 100;
    input.connect(dry).connect(output);
    wetNode.connect(wet).connect(output);
    return input;
  };
  switch (settings.type) {
    case "delay": {
      const delay = context.createDelay(4);
      delay.delayTime.value = delaySeconds(settings.beats, bpm);
      const feedback = context.createGain();
      feedback.gain.value = Math.min(0.95, settings.feedback / 100);
      input.connect(delay); delay.connect(feedback).connect(delay);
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
      const drive = 1 + settings.drive / 6;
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
      const comp = context.createDynamicsCompressor();
      if (settings.type === "compressor") {
        comp.threshold.value = settings.threshold; comp.ratio.value = settings.ratio;
        comp.attack.value = settings.attack / 1000; comp.release.value = settings.release / 1000;
        const makeup = context.createGain();
        makeup.gain.value = 10 ** (settings.makeup / 20);
        input.connect(comp).connect(makeup).connect(output);
      } else {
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
      input.connect(level).connect(pan).connect(output);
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
    default: {
      // Standard filter types.
      const filter = context.createBiquadFilter();
      const s = settings as { type: BiquadFilterType; cutoff: number; resonance: number; gainDb?: number };
      filter.type = s.type; filter.frequency.value = s.cutoff;
      filter.Q.value = s.resonance; filter.gain.value = s.gainDb ?? 0;
      input.connect(filter).connect(output);
    }
  }
  const gainDb = settings.outputGainDb ?? 0;
  if (gainDb) output.gain.value = 10 ** (gainDb / 20);
  return { input, output };
}

export type OfflineRender = { channels: Float32Array[]; sampleRate: number; peak: number };

/** Render `seconds` of the given cards. With `onlyCardId`, render just
 * that card through its downstream chain (a stem). */
export async function renderOffline(cards: readonly OfflineCard[], seconds: number, bpm: number,
  onlyCardId?: string): Promise<OfflineRender> {
  const sampleRate = 48000;
  const context = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const inputs = new Map<string, GainNode>();
  const outputs = new Map<string, GainNode>();
  for (const card of cards) {
    const input = context.createGain();
    const output = context.createGain();
    inputs.set(card.id, input);
    outputs.set(card.id, output);
    if (card.effect && (card.effect.bypass || supportedEffects.has(card.effect.type))) {
      const chain = effectChain(context, card.effect, bpm);
      input.connect(chain.input);
      chain.output.connect(output);
    } else if (!card.effect) input.connect(output);
    // Unsupported effect cards stay disconnected: the caller only
    // fast-renders when none of them are reachable from a sounding card.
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
    const level = context.createGain();
    level.gain.value = 10 ** (card.levelDb / 20);
    const pan = context.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, card.pan));
    source.connect(level).connect(pan).connect(inputs.get(card.id)!);
    const offset = card.playheadStart !== undefined
      ? Math.max(0, Math.min(buffer.duration - 0.001,
          card.reverse ? card.end - card.playheadStart : card.playheadStart - card.start))
      : 0;
    source.start(0, offset);
  }
  const rendered = await context.startRendering();
  const channels = [rendered.getChannelData(0).slice(), rendered.getChannelData(1).slice()];
  let peak = 0;
  for (const channel of channels) for (const value of channel) peak = Math.max(peak, Math.abs(value));
  return { channels, sampleRate, peak };
}
