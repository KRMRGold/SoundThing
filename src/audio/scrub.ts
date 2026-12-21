// Waveform scrubbing: drag across a waveform and hear it like tape
// under your hand. Short Hann-windowed grains are scheduled at the
// pointer position; grain rate and level follow drag velocity
// (seconds of audio per second of dragging), so slow drags sound
// low and quiet, fast drags zip, holding still fades out, and
// dragging backwards plays backwards via a cached reversed buffer.

export const scrubGrainSeconds = 0.09;
const grainIntervalMs = 35;

export function scrubRate(velocity: number) {
  return Math.max(0.25, Math.min(2.5, Math.abs(velocity)));
}

export function scrubGain(velocity: number) {
  // Still tape is silent tape; full level around real-time speed.
  return 0.9 * Math.min(1, Math.abs(velocity) * 1.4);
}

const reversedCache = new WeakMap<AudioBuffer, AudioBuffer>();

function reversedBuffer(context: BaseAudioContext, buffer: AudioBuffer) {
  let reversed = reversedCache.get(buffer);
  if (!reversed) {
    reversed = context.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const from = buffer.getChannelData(channel);
      const to = reversed.getChannelData(channel);
      for (let index = 0; index < buffer.length; index++) to[index] = from[buffer.length - 1 - index];
    }
    reversedCache.set(buffer, reversed);
  }
  return reversed;
}

export function createScrubber(context: BaseAudioContext, destination: AudioNode) {
  const output = context.createGain();
  output.connect(destination);
  let lastGrainAt = 0;
  const live = new Set<AudioBufferSourceNode>();

  return {
    // velocity: audio seconds per real second, signed.
    move(buffer: AudioBuffer, position: number, velocity: number) {
      const nowMs = performance.now();
      if (nowMs - lastGrainAt < grainIntervalMs) return;
      const gain = scrubGain(velocity);
      if (gain < 0.02) return;
      lastGrainAt = nowMs;
      const rate = scrubRate(velocity);
      const backwards = velocity < 0;
      const source = context.createBufferSource();
      source.buffer = backwards ? reversedBuffer(context, buffer) : buffer;
      source.playbackRate.value = rate;
      const envelope = context.createGain();
      const time = context.currentTime;
      const grain = scrubGrainSeconds;
      envelope.gain.setValueAtTime(0, time);
      envelope.gain.linearRampToValueAtTime(gain, time + grain / 2);
      envelope.gain.linearRampToValueAtTime(0, time + grain);
      source.connect(envelope).connect(output);
      // Backwards: the reversed segment ending at the pointer, so the
      // audio just behind the hand plays in reverse.
      const offset = backwards
        ? Math.max(0, Math.min(buffer.duration, buffer.duration - position))
        : Math.max(0, Math.min(buffer.duration, position));
      live.add(source);
      source.onended = () => {
        live.delete(source);
        source.disconnect();
        envelope.disconnect();
      };
      source.start(time, offset, grain * rate + 0.02);
    },
    stop() {
      for (const source of live) {
        try { source.stop(); } catch { /* already ended */ }
      }
      live.clear();
    },
    dispose() {
      this.stop();
      output.disconnect();
    },
  };
}
