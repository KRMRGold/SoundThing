import { fadeGain, fitSampleFades, type FadeCurve, type SampleFades } from "./playback";
import { normalizeSectionAutomation, sectionAutomationValue, type SectionAutomation } from "./sectionAutomation";
import { applySpectralEdits, normalizeSpectralEdits, type SpectralEdit } from "./spectralEdit";

export type LoopBuffer = { audio: AudioBuffer; sourceOffset: number };

export function prepareLoopBuffer(source: AudioBuffer, start: number, end: number,
  settings: SampleFades & { loop: boolean; loopCrossfadeMs?: number; sectionAutomation?: SectionAutomation; reversePlayback?: boolean; spectralEdits?: SpectralEdit[] } = { loop: true }): LoopBuffer | undefined {
  const firstFrame = Math.round(start * source.sampleRate);
  const endFrame = Math.min(source.length, Math.round(end * source.sampleRate));
  const lastFrame = endFrame - 1;
  const frameCount = endFrame - firstFrame;
  const fades = fitSampleFades(settings, end - start);
  const inFrames = Math.floor(fades.fadeIn * source.sampleRate);
  const outFrames = Math.floor(fades.fadeOut * source.sampleRate);
  const seamFrames = settings.loop && settings.loopCrossfadeMs === undefined
    ? Math.min(Math.round(source.sampleRate * 0.003), Math.floor(frameCount / 8)) : 0;
  const crossfade = settings.loop && settings.loopCrossfadeMs
    ? Math.min(Math.round(source.sampleRate * settings.loopCrossfadeMs / 1000), Math.floor(frameCount / 2)) : 0;
  const automation = normalizeSectionAutomation(settings.sectionAutomation, source.duration);
  const automationOverlaps = automation !== undefined && automation.end > start && automation.start < end;
  const spectralEdits = normalizeSpectralEdits(settings.spectralEdits, source.duration);
  if (!settings.reversePlayback && !automationOverlaps && !spectralEdits && inFrames < 2 && outFrames < 2 && seamFrames < 2 && crossfade < 2) return undefined;

  const channels = Array.from({ length: source.numberOfChannels }, (_, index) => source.getChannelData(index));
  const hasSharpWrap = seamFrames >= 2 && channels.some((samples) => {
    const jump = Math.abs(samples[lastFrame] - samples[firstFrame]);
    const adjacentStep = Math.max(
      Math.abs(samples[firstFrame + 1] - samples[firstFrame]),
      Math.abs(samples[lastFrame] - samples[lastFrame - 1]),
    );
    return jump > Math.max(0.001, adjacentStep * 1.5);
  });
  const fadeInFrames = hasSharpWrap ? Math.max(inFrames, seamFrames) : inFrames;
  const fadeOutFrames = hasSharpWrap ? Math.max(outFrames, seamFrames) : outFrames;
  if (!settings.reversePlayback && !automationOverlaps && !spectralEdits && fadeInFrames < 2 && fadeOutFrames < 2 && crossfade < 2) return undefined;

  // Shape a private copy so fades can repeat on loop wraps and shared source audio stays intact.
  const audio = new AudioBuffer({ length: frameCount, numberOfChannels: channels.length, sampleRate: source.sampleRate });
  channels.forEach((samples, channel) => {
    const target = audio.getChannelData(channel);
    target.set(samples.subarray(firstFrame, endFrame));
    if (automationOverlaps && automation) applySectionAutomation(target, source.sampleRate, start, automation);
    if (spectralEdits) {
      // STFT rendering is the expensive part; cache per source buffer
      // + region + edits so play/stop doesn't re-render every time.
      const rendered = spectralCache(source, channel, start, end, spectralEdits, target);
      target.set(rendered);
    }
    // Non-destructive reverse: flip the private copy only. Fades below
    // then taper the playback start/end (source End/Start).
    if (settings.reversePlayback) target.reverse();
    blendLoopSeam(target, crossfade);
    taper(target, fadeInFrames, 0, 1, inFrames >= 2 ? settings.fadeInCurve : undefined);
    taper(target, fadeOutFrames, frameCount - 1, -1, outFrames >= 2 ? settings.fadeOutCurve : undefined);
  });

  return { audio, sourceOffset: firstFrame / source.sampleRate };
}

function blendLoopSeam(samples: Float32Array, frames: number) {
  if (frames < 2) return;
  // Blend mirrored samples on both sides of the seam. No frames are removed,
  // so the loop period, playhead positions and beat alignment are preserved.
  for (let frame = 0; frame < frames; frame += 1) {
    const tail = samples.length - 1 - frame;
    const share = (1 - fadeGain(frame / (frames - 1))) / 2;
    const headValue = samples[frame];
    const tailValue = samples[tail];
    samples[frame] = headValue + share * (tailValue - headValue);
    samples[tail] = tailValue + share * (headValue - tailValue);
  }
}

function taper(samples: Float32Array, frames: number, start: number, direction: 1 | -1, curve?: FadeCurve) {
  if (frames < 2) return;
  for (let frame = 0; frame < frames; frame += 1) {
    const gain = fadeGain(frame / (frames - 1), curve);
    samples[start + frame * direction] *= gain;
  }
}

/**
 * Bake section automation into the private playback copy: the level
 * envelope multiplies gain, the pitch envelope granular-shifts pitch
 * while preserving duration, so loop period, playhead position and
 * beat alignment are unchanged. A short mask ramp at the section
 * edges keeps non-zero endpoints from clicking.
 */
function applySectionAutomation(target: Float32Array, sampleRate: number, regionStart: number, automation: SectionAutomation) {
  const sectionStart = Math.max(0, Math.round((automation.start - regionStart) * sampleRate));
  const sectionEnd = Math.min(target.length, Math.round((automation.end - regionStart) * sampleRate));
  if (sectionEnd <= sectionStart) return;
  const original = target.slice();
  const edgeFrames = Math.min(Math.round(sampleRate * 0.003), Math.floor((sectionEnd - sectionStart) / 2));
  const mask = (frame: number) => {
    if (frame < sectionStart || frame >= sectionEnd) return 0;
    if (edgeFrames < 2) return 1;
    return Math.min(1, (frame - sectionStart) / edgeFrames, (sectionEnd - frame) / edgeFrames);
  };
  const timeAt = (frame: number) => regionStart + frame / sampleRate;

  if (automation.pitch.some((point) => point.value !== 0)) {
    const shifted = granularPitchShift(original, sampleRate, regionStart, automation, sectionStart, sectionEnd);
    for (let frame = sectionStart; frame < sectionEnd; frame++) {
      const blend = mask(frame);
      target[frame] = original[frame] + (shifted[frame] - original[frame]) * blend;
    }
  }
  if (automation.level.some((point) => point.value !== 0)) {
    for (let frame = sectionStart; frame < sectionEnd; frame++) {
      const db = sectionAutomationValue(automation.level, automation, timeAt(frame)) * mask(frame);
      target[frame] *= 10 ** (db / 20);
    }
  }
}

function granularPitchShift(original: Float32Array, sampleRate: number, regionStart: number,
  automation: SectionAutomation, sectionStart: number, sectionEnd: number) {
  const sectionLength = sectionEnd - sectionStart;
  const grain = Math.max(64, Math.min(2048, sectionLength));
  const hop = Math.max(16, Math.floor(grain / 2));
  const output = new Float32Array(original.length);
  const weights = new Float32Array(original.length);
  const sampleAt = (frame: number) => {
    // Wrap reads inside the section so a shifted grain never pulls in
    // audio from outside the part Alex selected.
    const wrapped = sectionStart + ((frame - sectionStart) % sectionLength + sectionLength) % sectionLength;
    const left = Math.floor(wrapped);
    const fraction = wrapped - left;
    const right = left + 1 < sectionEnd ? left + 1 : sectionStart;
    return original[left] + (original[right] - original[left]) * fraction;
  };
  for (let center = sectionStart; center < sectionEnd; center += hop) {
    const semitones = sectionAutomationValue(automation.pitch, automation, regionStart + center / sampleRate);
    const rate = 2 ** (semitones / 12);
    for (let index = 0; index < grain; index++) {
      const frame = center - Math.floor(grain / 2) + index;
      if (frame < sectionStart || frame >= sectionEnd) continue;
      const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * index / grain);
      output[frame] += sampleAt(center + (index - grain / 2) * rate) * window;
      weights[frame] += window;
    }
  }
  for (let frame = sectionStart; frame < sectionEnd; frame++) {
    output[frame] = weights[frame] > 0.001 ? output[frame] / weights[frame] : original[frame];
  }
  return output;
}

const spectralRenderCache = new WeakMap<AudioBuffer, Map<string, Float32Array>>();

function spectralCache(source: AudioBuffer, channel: number, start: number, end: number,
  edits: SpectralEdit[], target: Float32Array): Float32Array {
  let cache = spectralRenderCache.get(source);
  if (!cache) { cache = new Map(); spectralRenderCache.set(source, cache); }
  const key = `${channel}|${start}|${end}|${JSON.stringify(edits)}`;
  const hit = cache.get(key);
  if (hit && hit.length === target.length) return hit;
  const rendered = applySpectralEdits(target.slice(), source.sampleRate, start, edits);
  if (cache.size > 24) cache.clear();
  cache.set(key, rendered);
  return rendered;
}
