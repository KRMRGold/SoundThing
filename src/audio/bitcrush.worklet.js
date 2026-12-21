// Bitcrush: sample-and-hold downsampling to Rate Hz plus quantization
// to Bits depth. Held values are per channel.
class Bitcrush extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "rate", defaultValue: 8000, minValue: 500, maxValue: 48000, automationRate: "k-rate" },
      { name: "bits", defaultValue: 8, minValue: 1, maxValue: 16, automationRate: "k-rate" },
    ];
  }
  constructor() {
    super();
    this.held = [0, 0];
    this.phase = 0;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0] ?? [];
    const output = outputs[0];
    const frames = output[0].length;
    const step = Math.min(1, parameters.rate[0] / sampleRate);
    const levels = Math.pow(2, Math.max(1, Math.min(16, Math.round(parameters.bits[0])))) - 1;
    for (let frame = 0; frame < frames; frame++) {
      this.phase += step;
      if (this.phase >= 1) {
        this.phase -= Math.floor(this.phase);
        for (let channel = 0; channel < 2; channel++) {
          const value = input[channel]?.[frame] ?? input[0]?.[frame] ?? 0;
          this.held[channel] = Math.round((Math.max(-1, Math.min(1, value)) * 0.5 + 0.5) * levels) / levels * 2 - 1;
        }
      }
      output[0][frame] = this.held[0];
      if (output[1]) output[1][frame] = this.held[1];
    }
    return true;
  }
}
registerProcessor("soundthing-bitcrush", Bitcrush);
