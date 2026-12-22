// Buffer repeater (stutter): pass the input through slice by slice;
// at each slice boundary, Chance may grab the slice that just played
// and repeat it Repeats times (optionally backwards) before live
// audio resumes. Input keeps recording into the ring throughout, so
// the next grab is always the most recent slice.
class Repeater extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "sliceFrames", defaultValue: 11025, minValue: 256, maxValue: 192000, automationRate: "k-rate" },
      { name: "chance", defaultValue: 35, minValue: 0, maxValue: 100, automationRate: "k-rate" },
      { name: "repeats", defaultValue: 4, minValue: 1, maxValue: 16, automationRate: "k-rate" },
      { name: "reverse", defaultValue: 15, minValue: 0, maxValue: 100, automationRate: "k-rate" },
    ];
  }
  constructor() {
    super();
    this.ringSize = Math.floor(sampleRate * 4);
    this.ring = [new Float32Array(this.ringSize), new Float32Array(this.ringSize)];
    this.write = 0;
    this.slicePosition = 0;
    this.repeating = 0; // repeats remaining, 0 = live
    this.grabStart = 0;
    this.grabLength = 0;
    this.reversed = false;
    this.port.onmessage = () => {
      this.ring[0].fill(0); this.ring[1].fill(0);
      this.repeating = 0; this.slicePosition = 0;
    };
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0] ?? [];
    const output = outputs[0];
    const frames = output[0].length;
    const sliceFrames = Math.max(256, Math.round(parameters.sliceFrames[0]));
    const chance = parameters.chance[0];
    const repeats = Math.max(1, Math.round(parameters.repeats[0]));
    const reverse = parameters.reverse[0];
    const fade = Math.min(256, Math.floor(sliceFrames / 8));
    for (let frame = 0; frame < frames; frame++) {
      const left = input[0]?.[frame] ?? 0;
      const right = input[1]?.[frame] ?? left;
      this.ring[0][this.write] = left;
      this.ring[1][this.write] = right;
      if (this.repeating > 0) {
        const within = this.slicePosition;
        const offset = this.reversed ? this.grabLength - 1 - within : within;
        const read = ((this.grabStart + offset) % this.ringSize + this.ringSize) % this.ringSize;
        const edge = Math.min(1, within / fade, (this.grabLength - within) / fade);
        const gain = Math.sqrt(Math.max(0, edge));
        output[0][frame] = this.ring[0][read] * gain;
        if (output[1]) output[1][frame] = this.ring[1][read] * gain;
      } else {
        output[0][frame] = left;
        if (output[1]) output[1][frame] = right;
      }
      this.write = (this.write + 1) % this.ringSize;
      this.slicePosition += 1;
      if (this.slicePosition >= sliceFrames) {
        this.slicePosition = 0;
        if (this.repeating > 0) {
          this.repeating -= 1;
        } else if (Math.random() * 100 < chance) {
          // Grab the slice that just finished playing live.
          this.grabLength = sliceFrames;
          this.grabStart = ((this.write - sliceFrames) % this.ringSize + this.ringSize) % this.ringSize;
          this.reversed = Math.random() * 100 < reverse;
          this.repeating = repeats;
        }
      }
    }
    return true;
  }
}
registerProcessor("soundthing-repeater", Repeater);
