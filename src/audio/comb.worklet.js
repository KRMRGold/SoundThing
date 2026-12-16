// One fractional-sample delay per channel. No Web Audio feedback cycle:
// native graph cycles can impose a render-quantum minimum delay.
class ResonantComb extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      {name:"frequency",defaultValue:220,minValue:20,maxValue:4000,automationRate:"k-rate"},
      {name:"feedback",defaultValue:0.85,minValue:0,maxValue:0.96,automationRate:"k-rate"},
      {name:"damping",defaultValue:0.19,minValue:0,maxValue:0.95,automationRate:"k-rate"},
      {name:"polarity",defaultValue:1,minValue:-1,maxValue:1,automationRate:"k-rate"},
      {name:"mode",defaultValue:1,minValue:0,maxValue:1,automationRate:"k-rate"}
    ];
  }
  constructor() {
    super();
    this.size = Math.ceil(sampleRate / 20) + 4;
    this.channels = [];
    this.delay = sampleRate / 220;
    this.feedback = 0.85;
    this.damping = 0.19;
    this.sign = 1;
    this.mode = 1;
    this.initialized = false;
    this.smooth = 1 - Math.exp(-1 / (sampleRate * 0.008));
  }
  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    if (!output?.length) return true;
    const delay = sampleRate / params.frequency[0], feedback = params.feedback[0], damping = params.damping[0];
    const sign = params.polarity[0] < 0 ? -1 : 1, mode = params.mode[0] >= 0.5 ? 1 : 0;
    if (!this.initialized || mode !== this.mode) {
      this.channels = [];
      this.delay = delay; this.feedback = feedback; this.damping = damping; this.sign = sign;
      this.mode = mode; this.initialized = true;
    }
    for (let c = 0; c < output.length; c++) this.channels[c] ??= { buffer: new Float32Array(this.size), write: 0, filtered: 0 };
    for (let i = 0; i < output[0].length; i++) {
      this.delay += (delay - this.delay) * this.smooth;
      this.feedback += (feedback - this.feedback) * this.smooth;
      this.damping += (damping - this.damping) * this.smooth;
      this.sign += (sign - this.sign) * this.smooth;
      const g = this.feedback * this.sign;
      for (let c = 0; c < output.length; c++) {
        const state = this.channels[c];
        const x = input?.[c]?.[i] ?? 0;
        const read = (state.write + this.size - this.delay) % this.size;
        const left = Math.floor(read), fraction = read - left;
        const delayed = state.buffer[left] * (1 - fraction) + state.buffer[(left + 1) % this.size] * fraction;
        state.filtered = delayed * (1 - this.damping) + state.filtered * this.damping;
        const sum = x + g * state.filtered;
        // Normalize by the worst-case linear gain; bound internal state too.
        const y = this.mode ? sum * (1 - Math.abs(g)) : sum / (1 + Math.abs(g));
        state.buffer[state.write] = this.mode ? Math.max(-32, Math.min(32, sum)) : x;
        state.write = (state.write + 1) % this.size;
        output[c][i] = Number.isFinite(y) ? y : 0;
      }
    }
    return true;
  }
}
registerProcessor("soundthing-resonant-comb", ResonantComb);
