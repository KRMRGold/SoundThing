// Two overlapping delay taps transpose without changing the source transport.
const windowSeconds = 0.08;
const frames = 4096;
const controls = new WeakMap<BaseAudioContext, AudioBuffer>();

function pitchControls(context: BaseAudioContext) {
  const existing = controls.get(context);
  if (existing) return existing;
  const buffer = context.createBuffer(2, frames, context.sampleRate);
  const position = buffer.getChannelData(0);
  const gain = buffer.getChannelData(1);
  for (let i = 0; i < frames; i++) {
    const phase = i / frames;
    position[i] = phase - 0.5;
    // The other tap fills in while this tap resets its delay.
    gain[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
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
  const taps = [0, buffer.duration / 2].map((offset) => {
    const control = context.createBufferSource();
    control.buffer = buffer;
    control.loop = true;
    const split = context.createChannelSplitter(2);
    const depth = context.createGain();
    const delay = context.createDelay(windowSeconds);
    delay.delayTime.value = windowSeconds / 2;
    const fade = context.createGain();
    fade.gain.value = 0;
    input.connect(delay).connect(fade).connect(wet);
    control.connect(split);
    split.connect(depth, 0).connect(delay.delayTime);
    split.connect(fade.gain, 1);
    return { control, split, depth, delay, fade, offset };
  });

  function tune(interval: number, initialize = false) {
    const slope = 1 - 2 ** (interval / 12);
    const now = context.currentTime;
    function apply(param: AudioParam, value: number) {
      if (initialize) param.value = value;
      else param.setTargetAtTime(value, now, 0.008);
    }
    for (const { control, depth } of taps) {
      if (interval !== 0) {
        apply(control.playbackRate, Math.abs(slope) * buffer.duration / windowSeconds);
        apply(depth.gain, Math.sign(slope) * windowSeconds);
      }
    }
    apply(dry.gain, interval === 0 ? 1 : 0);
    apply(wet.gain, interval === 0 ? 0 : 1);
  }
  tune(semitones, true);
  const start = context.currentTime;
  for (const { control, offset } of taps) control.start(start, offset);
  return { tune, dispose() {
    dry.disconnect();
    wet.disconnect();
    for (const { control, split, depth, delay, fade } of taps) {
      control.stop();
      control.disconnect();
      split.disconnect();
      depth.disconnect();
      delay.disconnect();
      fade.disconnect();
    }
  } };
}
