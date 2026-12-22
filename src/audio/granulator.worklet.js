// Live granulator: 4s stereo ring buffer, windowed grains spawned at
// Density/sec reading Position ms behind the live edge. Freeze stops
// the write head so the cloud holds one moment. Variation sprays grain
// position and pitch; Spread pans grains randomly across the field.
class Granulator extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "size", defaultValue: 120, minValue: 20, maxValue: 500, automationRate: "k-rate" },
      { name: "density", defaultValue: 18, minValue: 1, maxValue: 60, automationRate: "k-rate" },
      { name: "position", defaultValue: 400, minValue: 50, maxValue: 3000, automationRate: "k-rate" },
      { name: "pitch", defaultValue: 0, minValue: -12, maxValue: 12, automationRate: "k-rate" },
      { name: "variation", defaultValue: 25, minValue: 0, maxValue: 100, automationRate: "k-rate" },
      { name: "spread", defaultValue: 60, minValue: 0, maxValue: 100, automationRate: "k-rate" },
      { name: "freeze", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "sea", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "swell", defaultValue: 60, minValue: 0, maxValue: 100, automationRate: "k-rate" },
      { name: "looper", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "feedback", defaultValue: 70, minValue: 0, maxValue: 95, automationRate: "k-rate" },
    ];
  }
  constructor() {
    super();
    this.length = Math.floor(sampleRate * 4);
    this.buffer = [new Float32Array(this.length), new Float32Array(this.length)];
    this.write = 0;
    this.grains = [];
    this.countdown = 0;
    this.phase = 0;
    this.port.onmessage = () => {
      this.buffer[0].fill(0); this.buffer[1].fill(0); this.grains = [];
    };
  }
  read(channel, position) {
    const wrapped = ((position % this.length) + this.length) % this.length;
    const index = Math.floor(wrapped);
    const fraction = wrapped - index;
    const next = (index + 1) % this.length;
    return this.buffer[channel][index] * (1 - fraction) + this.buffer[channel][next] * fraction;
  }
  spawn(parameters) {
    if (this.grains.length >= 96) return;
    const variation = parameters.variation[0] / 100;
    const spray = (Math.random() * 2 - 1) * variation * sampleRate * 0.25;
    // SeaOfGrains: the read position drifts with the swell and grains
    // lengthen at the crest, like waves washing over the buffer.
    const sea = parameters.sea[0] > 0.5;
    const depth = sea ? parameters.swell[0] / 100 : 0;
    const wave = Math.sin(this.phase);
    const drift = wave * depth * sampleRate * 0.9;
    const semitones = parameters.pitch[0] + (Math.random() * 2 - 1) * variation * 7
      + wave * depth * 0.6;
    const pan = (Math.random() * 2 - 1) * parameters.spread[0] / 100;
    this.grains.push({
      start: this.write - parameters.position[0] / 1000 * sampleRate + spray - drift,
      age: 0,
      frames: Math.max(64, parameters.size[0] * (1 + depth * (0.6 + 0.6 * (wave * 0.5 + 0.5))) / 1000 * sampleRate),
      rate: Math.pow(2, semitones / 12),
      left: Math.cos((pan + 1) * Math.PI / 4),
      right: Math.sin((pan + 1) * Math.PI / 4),
    });
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0] ?? [];
    const output = outputs[0];
    const frames = output[0].length;
    const frozen = parameters.freeze[0] > 0.5;
    // Sea swell: density breathes between a sparse trough and a dense
    // crest on a slow wave (~7s period, second harmonic for asymmetry).
    const sea = parameters.sea[0] > 0.5;
    const depth = sea ? parameters.swell[0] / 100 : 0;
    this.phase += frames / sampleRate * 2 * Math.PI * 0.14;
    const swellWave = Math.sin(this.phase) * 0.75 + Math.sin(this.phase * 2 + 1.3) * 0.25;
    const density = Math.max(0.5, parameters.density[0] * (1 + depth * 0.85 * swellWave));
    const interval = sampleRate / density;
    const overlap = parameters.size[0] * (1 + depth * 0.9) / 1000 * parameters.density[0];
    const gain = 1.4 / Math.sqrt(Math.max(1, overlap));
    // LooperGranulator: grain output is written back into the ring
    // (soft-clipped, feedback-capped) so the loop granulates itself —
    // each generation of grains becomes the next generation's source
    // and the cloud keeps evolving after the input stops.
    const looper = parameters.looper[0] > 0.5;
    const feedback = looper ? parameters.feedback[0] / 100 : 0;
    for (let frame = 0; frame < frames; frame++) {
      this.countdown -= 1;
      if (this.countdown <= 0) { this.spawn(parameters); this.countdown += interval; }
      let left = 0, right = 0;
      for (let i = this.grains.length - 1; i >= 0; i--) {
        const grain = this.grains[i];
        const phase = grain.age / grain.frames;
        if (phase >= 1) { this.grains.splice(i, 1); continue; }
        const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
        const position = grain.start + grain.age * grain.rate;
        left += this.read(0, position) * window * grain.left;
        right += this.read(1, position) * window * grain.right;
        grain.age += 1;
      }
      const outLeft = left * gain;
      const outRight = right * gain;
      output[0][frame] = outLeft;
      if (output[1]) output[1][frame] = outRight;
      if (!frozen) {
        const inLeft = input[0]?.[frame] ?? 0;
        const inRight = input[1]?.[frame] ?? inLeft;
        this.buffer[0][this.write] = Math.tanh(inLeft * (1 - feedback * 0.7) + outLeft * feedback * 2.6);
        this.buffer[1][this.write] = Math.tanh(inRight * (1 - feedback * 0.7) + outRight * feedback * 2.6);
        this.write = (this.write + 1) % this.length;
      }
    }
    return true;
  }
}
registerProcessor("soundthing-granulator", Granulator);
