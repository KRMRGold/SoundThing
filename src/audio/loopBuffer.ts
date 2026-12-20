import { fadeGain, fitSampleFades, type FadeCurve, type SampleFades } from "./playback";

export type LoopBuffer = { audio: AudioBuffer; sourceOffset: number };

export function prepareLoopBuffer(source: AudioBuffer, start: number, end: number,
  settings: SampleFades & { loop: boolean; loopCrossfadeMs?: number } = { loop: true }): LoopBuffer | undefined {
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
  if (inFrames < 2 && outFrames < 2 && seamFrames < 2 && crossfade < 2) return undefined;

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
  if (fadeInFrames < 2 && fadeOutFrames < 2 && crossfade < 2) return undefined;

  // Shape a private copy so fades can repeat on loop wraps and shared source audio stays intact.
  const audio = new AudioBuffer({ length: frameCount, numberOfChannels: channels.length, sampleRate: source.sampleRate });
  channels.forEach((samples, channel) => {
    const target = audio.getChannelData(channel);
    target.set(samples.subarray(firstFrame, endFrame));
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
