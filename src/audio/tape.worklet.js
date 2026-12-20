// Variable-speed tape head: input is written into a rolling stereo
// buffer at real time while a read head moves at `speed` (negative =
// reverse). Speed changes glide with the `glide` time constant, so
// Stop/Start pitch-bend like a deck. Wow is bounded random drift plus
// slow/fast sine flutter. Hold loops a short grain window in place.
class Tape extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "speed", defaultValue: 1, minValue: -2, maxValue: 2, automationRate: "a-rate" },
      { name: "glide", defaultValue: 0.8, minValue: 0.05, maxValue: 4, automationRate: "k-rate" },
      { name: "wow", defaultValue: 0.18, minValue: 0, maxValue: 1, automationRate: "a-rate" },
      { name: "warmth", defaultValue: 0.35, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "stopped", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "hold", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    this.length = Math.floor(sampleRate * 6);
    this.buffer = [new Float32Array(this.length), new Float32Array(this.length)];
    this.write = 0;
    this.read = this.length - Math.floor(sampleRate * 0.25);
    this.actualSpeed = 1;
    this.phase = 0;
    this.drift = 0;
    this.driftTarget = 0;
    this.driftTimer = 0;
    this.seed = 22222;
    this.holding = false;
    this.holdStart = 0;
    this.holdPhase = 0;
    this.grain = Math.floor(sampleRate * 0.18);
    this.lowpass = [0, 0];
    this.fade = 1;
    this.port.onmessage = () => {
      this.buffer[0].fill(0);
      this.buffer[1].fill(0);
      this.read = (this.write - Math.floor(sampleRate * 0.25) + this.length) % this.length;
    };
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296 * 2 - 1;
  }

  sample(channel, position) {
    const wrapped = ((position % this.length) + this.length) % this.length;
    const index = Math.floor(wrapped);
    const fraction = wrapped - index;
    const data = this.buffer[channel];
    return data[index] + (data[(index + 1) % this.length] - data[index]) * fraction;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0] ?? [];
    const output = outputs[0];
    const frames = output[0].length;
    const glide = Math.max(0.05, parameters.glide[0]);
    const warmth = parameters.warmth[0];
    const stopped = parameters.stopped[0] > 0.5;
    const hold = parameters.hold[0] > 0.5;
    const smoothing = 1 - Math.exp(-1 / (sampleRate * glide));
    const toneCoeff = 1 - warmth * 0.72;
    const drive = 1 + warmth * 1.6;
    const makeup = 1 / (1 + warmth * 0.55);

    if (hold && !this.holding) {
      this.holdStart = this.read - this.grain / 2;
      this.holdPhase = 0;
    }
    this.holding = hold;

    for (let frame = 0; frame < frames; frame++) {
      const left = input[0]?.[frame] ?? 0;
      const right = input[1]?.[frame] ?? left;
      this.buffer[0][this.write] = left;
      this.buffer[1][this.write] = right;

      const speedParam = parameters.speed.length === 1 ? parameters.speed[0] : parameters.speed[frame];
      const target = stopped ? 0 : speedParam;
      this.actualSpeed += (target - this.actualSpeed) * smoothing;
      if (Math.abs(this.actualSpeed) < 0.0005 && target === 0) this.actualSpeed = 0;

      // Bounded random drift: a new target a few times a second,
      // smoothed, plus wow/flutter sines. Depth is capped at ~3%.
      if (--this.driftTimer <= 0) {
        this.driftTarget = this.random();
        this.driftTimer = Math.floor(sampleRate * (0.2 + Math.abs(this.random()) * 0.35));
      }
      this.drift += (this.driftTarget - this.drift) * (1 - Math.exp(-1 / (sampleRate * 0.18)));
      this.phase += 1 / sampleRate;
      const wowParam = parameters.wow.length === 1 ? parameters.wow[0] : parameters.wow[frame];
      const drift = wowParam * 0.03 * (this.drift * 0.7
        + Math.sin(this.phase * Math.PI * 2 * 0.6) * 0.2
        + Math.sin(this.phase * Math.PI * 2 * 7) * 0.1);

      let wetLeft;
      let wetRight;
      if (hold) {
        // Two overlapping grains half a window apart, sine-windowed,
        // so the held moment sustains without a loop click.
        const phase = this.holdPhase / this.grain;
        const phase2 = (phase + 0.5) % 1;
        const window1 = Math.sin(Math.PI * phase) ** 2;
        const window2 = Math.sin(Math.PI * phase2) ** 2;
        wetLeft = this.sample(0, this.holdStart + phase * this.grain) * window1
          + this.sample(0, this.holdStart + phase2 * this.grain) * window2;
        wetRight = this.sample(1, this.holdStart + phase * this.grain) * window1
          + this.sample(1, this.holdStart + phase2 * this.grain) * window2;
        this.holdPhase = (this.holdPhase + 1) % this.grain;
      } else {
        this.read += this.actualSpeed * (1 + drift);
        // Keep the read head inside the buffer's safe distance from
        // the write head; reset with a short fade instead of a click.
        const distance = ((this.write - this.read) % this.length + this.length) % this.length;
        if (distance < sampleRate * 0.02 || distance > this.length - sampleRate * 0.1) {
          this.read = this.write - sampleRate * 0.25;
          this.fade = 0;
        }
        this.fade = Math.min(1, this.fade + 1 / (sampleRate * 0.03));
        // A stationary head produces no output; slow tape is quieter.
        const headGain = Math.sqrt(Math.min(1, Math.abs(this.actualSpeed))) * this.fade;
        wetLeft = this.sample(0, this.read) * headGain;
        wetRight = this.sample(1, this.read) * headGain;
      }

      for (let channel = 0; channel < output.length; channel++) {
        const wet = channel === 0 ? wetLeft : wetRight;
        this.lowpass[channel] += (wet - this.lowpass[channel]) * toneCoeff;
        output[channel][frame] = Math.tanh(this.lowpass[channel] * drive) * makeup;
      }
      this.write = (this.write + 1) % this.length;
    }
    return true;
  }
}

registerProcessor("soundthing-tape", Tape);
