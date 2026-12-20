// Two overlapping delay taps transpose without changing the source transport.
const windowSeconds = 0.08;
const frames = 4096;
const controls = new WeakMap<BaseAudioContext, AudioBuffer>();

function pitchControls(context: BaseAudioContext) {
  const existing = controls.get(context);
  if (existing) return existing;
  // One source keeps the taps half a cycle apart even if scheduling
  // spans two audio blocks under load.
  const buffer = context.createBuffer(4, frames, context.sampleRate);
  for (const tap of [0, 1]) {
    const position = buffer.getChannelData(2 * tap);
    const gain = buffer.getChannelData(2 * tap + 1);
    for (let i = 0; i < frames; i++) {
      const phase = (i / frames + tap / 2) % 1;
      position[i] = phase - 0.5;
      gain[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
    }
  }
  controls.set(context, buffer);
  return buffer;
}

export function createSamplePitch(context: BaseAudioContext, input: AudioNode, output: AudioNode, semitones: number) {
  const dry = context.createGain();
  const wet = context.createGain();
  dry.connect(output);
  wet.connect(output);
  input.connect(dry);

  const buffer = pitchControls(context);
  const control = context.createBufferSource();
  control.buffer = buffer;
  control.loop = true;
  const split = context.createChannelSplitter(4);
  control.connect(split);
  const taps = [0, 2].map((offset) => {
    const depth = context.createGain();
    const delay = context.createDelay(windowSeconds);
    delay.delayTime.value = windowSeconds / 2;
    const fade = context.createGain();
    fade.gain.value = 0;
    input.connect(delay).connect(fade).connect(wet);
    split.connect(depth, offset).connect(delay.delayTime);
    split.connect(fade.gain, offset + 1);
    return { depth, delay, fade };
  });

  function tune(interval: number, initialize = false) {
    const slope = 1 - 2 ** (interval / 12);
    const now = context.currentTime;
    function apply(param: AudioParam, value: number) {
      if (initialize) param.value = value;
      else param.setTargetAtTime(value, now, 0.008);
    }
    if (interval !== 0) {
      apply(control.playbackRate, Math.abs(slope) * buffer.duration / windowSeconds);
      for (const { depth } of taps) apply(depth.gain, Math.sign(slope) * windowSeconds);
    }
    apply(dry.gain, interval === 0 ? 1 : 0);
    apply(wet.gain, interval === 0 ? 0 : 1);
  }
  tune(semitones, true);
  control.start();
  return { tune, dispose() {
    dry.disconnect();
    wet.disconnect();
    control.stop();
    control.disconnect();
    split.disconnect();
    for (const { depth, delay, fade } of taps) {
      depth.disconnect();
      delay.disconnect();
      fade.disconnect();
    }
  } };
}
