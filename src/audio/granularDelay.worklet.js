// Granular delay: input records into a ring; grains spawn reading
// from `delayFrames` behind the write head (plus Spray scatter),
// pitched by `pitch` semitones, windowed over `sizeFrames`. Grain
// output feeds back into the ring so echoes keep re-granulating.
class GranularDelay extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "delayFrames", defaultValue: 22050, minValue: 1024, maxValue: 384000, automationRate: "k-rate" },
      { name: "sizeFrames", defaultValue: 4096, minValue: 256, maxValue: 48000, automationRate: "k-rate" },
      { name: "density", defaultValue: 40, minValue: 1, maxValue: 100, automationRate: "k-rate" },
      { name: "pitch", defaultValue: 0, minValue: -24, maxValue: 24, automationRate: "k-rate" },
      { name: "spray", defaultValue: 30, minValue: 0, maxValue: 100, automationRate: "k-rate" },
      { name: "feedback", defaultValue: 35, minValue: 0, maxValue: 90, automationRate: "k-rate" },
    ];
  }
  constructor() {
    super();
    this.ringSize = Math.floor(sampleRate * 8);
    this.ring = [new Float32Array(this.ringSize), new Float32Array(this.ringSize)];
    this.write = 0;
    this.grains = [];
    this.spawnIn = 0;
    this.port.onmessage = () => {
      this.ring[0].fill(0); this.ring[1].fill(0);
      this.grains = [];
    };
  }
  read(channel, position) {
    const wrapped = ((position % this.ringSize) + this.ringSize) % this.ringSize;
    const left = Math.floor(wrapped);
    const fraction = wrapped - left;
    const right = (left + 1) % this.ringSize;
    return this.ring[channel][left] + (this.ring[channel][right] - this.ring[channel][left]) * fraction;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0] ?? [];
    const output = outputs[0];
    const frames = output[0].length;
    const delayFrames = Math.min(this.ringSize - 1024, Math.max(1024, parameters.delayFrames[0]));
    const sizeFrames = Math.max(256, parameters.sizeFrames[0]);
    const density = parameters.density[0];
    const rate = Math.pow(2, parameters.pitch[0] / 12);
    const spray = parameters.spray[0] / 100;
    const feedback = parameters.feedback[0] / 100 * 0.9;
    // Grains per second: density 1..100 -> 2..60.
    const spawnEvery = Math.max(64, Math.round(sampleRate / (2 + density / 100 * 58)));
    for (let frame = 0; frame < frames; frame++) {
      const left = input[0]?.[frame] ?? 0;
      const right = input[1]?.[frame] ?? left;
      if (this.spawnIn-- <= 0) {
        this.spawnIn = spawnEvery;
        const scatter = (Math.random() * 2 - 1) * spray * delayFrames * 0.5;
        this.grains.push({
          start: this.write - delayFrames + scatter,
          age: 0,
          length: sizeFrames * (0.7 + Math.random() * 0.6),
          rate: rate * (1 + (Math.random() * 2 - 1) * spray * 0.02),
        });
        if (this.grains.length > 64) this.grains.shift();
      }
      let wetL = 0, wetR = 0, weight = 0;
      for (let g = this.grains.length - 1; g >= 0; g--) {
        const grain = this.grains[g];
        const phase = grain.age / grain.length;
        if (phase >= 1) { this.grains.splice(g, 1); continue; }
        const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
        const position = grain.start + grain.age * grain.rate;
        wetL += this.read(0, position) * window;
        wetR += this.read(1, position) * window;
        weight += window;
        grain.age += 1;
      }
      const norm = weight > 0.001 ? 1 / Math.max(1, weight) : 0;
      wetL *= norm * 1.4; wetR *= norm * 1.4;
      // Soft-clip the feedback write so recirculating grains stay bounded.
      this.ring[0][this.write] = Math.tanh(left + wetL * feedback);
      this.ring[1][this.write] = Math.tanh(right + wetR * feedback);
      output[0][frame] = wetL;
      if (output[1]) output[1][frame] = wetR;
      this.write = (this.write + 1) % this.ringSize;
    }
    return true;
  }
}
registerProcessor("soundthing-granular-delay", GranularDelay);
