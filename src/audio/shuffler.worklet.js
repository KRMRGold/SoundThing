// BufferShuffler: records the incoming bar while replaying the
// previous bar slice-by-slice in a seeded pattern. Same seed +
// division/chance/reverse = same shuffle every bar (deterministic).
class Shuffler extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "sliceFrames", defaultValue: 5512, minValue: 256, maxValue: 192000, automationRate: "k-rate" },
      { name: "division", defaultValue: 16, minValue: 4, maxValue: 32, automationRate: "k-rate" },
      { name: "chance", defaultValue: 60, minValue: 0, maxValue: 100, automationRate: "k-rate" },
      { name: "reverse", defaultValue: 15, minValue: 0, maxValue: 100, automationRate: "k-rate" },
      { name: "seed", defaultValue: 7, minValue: 0, maxValue: 9999, automationRate: "k-rate" },
    ];
  }
  constructor() {
    super();
    this.maxBar = Math.floor(sampleRate * 16);
    this.bars = [[new Float32Array(this.maxBar), new Float32Array(this.maxBar)],
                 [new Float32Array(this.maxBar), new Float32Array(this.maxBar)]];
    this.writeBar = 0;
    this.position = 0;
    this.key = "";
    this.pattern = [];
    this.port.onmessage = () => {
      for (const bar of this.bars) { bar[0].fill(0); bar[1].fill(0); }
      this.position = 0;
    };
  }
  buildPattern(division, chance, reverse, seed) {
    let state = (Math.imul(seed + 1, 2654435761) ^ Math.imul(division, 40503)) >>> 0;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    this.pattern = Array.from({ length: division }, (_, index) => {
      const shuffled = random() * 100 < chance;
      const source = shuffled ? Math.floor(random() * division) : index;
      const reversed = random() * 100 < reverse;
      return { source, reversed };
    });
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0] ?? [];
    const output = outputs[0];
    const frames = output[0].length;
    const sliceFrames = Math.max(256, Math.round(parameters.sliceFrames[0]));
    const division = Math.round(parameters.division[0]);
    const chance = Math.round(parameters.chance[0]);
    const reverse = Math.round(parameters.reverse[0]);
    const seed = Math.round(parameters.seed[0]);
    const barFrames = Math.min(this.maxBar, sliceFrames * division);
    const key = `${division}/${chance}/${reverse}/${seed}/${sliceFrames}`;
    if (key !== this.key) { this.key = key; this.buildPattern(division, chance, reverse, seed); this.position = 0; }
    const fade = Math.min(256, Math.floor(sliceFrames / 8));
    for (let frame = 0; frame < frames; frame++) {
      const left = input[0]?.[frame] ?? 0;
      const right = input[1]?.[frame] ?? left;
      const write = this.bars[this.writeBar];
      const read = this.bars[1 - this.writeBar];
      write[0][this.position] = left;
      write[1][this.position] = right;
      const slice = Math.min(division - 1, Math.floor(this.position / sliceFrames));
      const within = this.position - slice * sliceFrames;
      const entry = this.pattern[slice] ?? { source: slice, reversed: false };
      const sourceWithin = entry.reversed ? sliceFrames - 1 - within : within;
      const sourcePos = Math.min(barFrames - 1, entry.source * sliceFrames + sourceWithin);
      // Short crossfade at slice edges keeps rearranged cuts click-free.
      const edge = Math.min(1, within / fade, (sliceFrames - within) / fade);
      const gain = Math.sqrt(Math.max(0, edge));
      output[0][frame] = read[0][sourcePos] * gain;
      if (output[1]) output[1][frame] = read[1][sourcePos] * gain;
      this.position += 1;
      if (this.position >= barFrames) { this.position = 0; this.writeBar = 1 - this.writeBar; }
    }
    return true;
  }
}
registerProcessor("soundthing-shuffler", Shuffler);
