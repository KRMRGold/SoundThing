// Frequency shifter: single-sideband shift via a Hilbert FIR.
// Path A is the input delayed by the FIR group delay; path B is the
// Hilbert transform (90 degree phase shift). Wet = A*cos - B*sin for
// upward shift, A*cos + B*sin for downward. Feedback recirculates
// the wet signal so shifts cascade.
class FreqShift extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "shiftHz", defaultValue: 120, minValue: -2000, maxValue: 2000, automationRate: "k-rate" },
      { name: "feedback", defaultValue: 0, minValue: 0, maxValue: 85, automationRate: "k-rate" },
    ];
  }
  constructor() {
    super();
    this.taps = 63;
    this.center = (this.taps - 1) / 2;
    this.coeffs = new Float32Array(this.taps);
    for (let i = 0; i < this.taps; i++) {
      const n = i - this.center;
      if (n % 2 !== 0) {
        const window = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (this.taps - 1));
        this.coeffs[i] = 2 / (Math.PI * n) * window;
      }
    }
    this.history = [new Float32Array(this.taps), new Float32Array(this.taps)];
    this.write = 0;
    this.phase = 0;
    this.feedbackSample = [0, 0];
    this.port.onmessage = () => {
      this.history[0].fill(0); this.history[1].fill(0);
      this.feedbackSample = [0, 0];
    };
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0] ?? [];
    const output = outputs[0];
    const frames = output[0].length;
    const shiftHz = parameters.shiftHz[0];
    const feedback = parameters.feedback[0] / 100 * 0.85;
    const phaseStep = 2 * Math.PI * Math.abs(shiftHz) / sampleRate;
    const sign = shiftHz < 0 ? 1 : -1;
    for (let frame = 0; frame < frames; frame++) {
      const cos = Math.cos(this.phase);
      const sin = Math.sin(this.phase);
      this.phase += phaseStep;
      if (this.phase > 2 * Math.PI) this.phase -= 2 * Math.PI;
      for (let channel = 0; channel < output.length; channel++) {
        const dry = input[channel]?.[frame] ?? input[0]?.[frame] ?? 0;
        const history = this.history[channel] ?? this.history[0];
        history[this.write] = Math.tanh(dry + this.feedbackSample[channel] * feedback);
        let hilbert = 0;
        for (let tap = 0; tap < this.taps; tap++) {
          if (this.coeffs[tap] !== 0) {
            hilbert += this.coeffs[tap] * history[(this.write - tap + this.taps * 2) % this.taps];
          }
        }
        const delayed = history[(this.write - this.center + this.taps) % this.taps];
        const wet = (delayed * cos + sign * hilbert * sin) * 0.9;
        output[channel][frame] = wet;
        this.feedbackSample[channel] = wet;
      }
      this.write = (this.write + 1) % this.taps;
    }
    return true;
  }
}
registerProcessor("soundthing-freq-shift", FreqShift);
