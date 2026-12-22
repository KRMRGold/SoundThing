// Frequency shifter: single-sideband shift via a Hilbert FIR.
// Path A is the input delayed by the FIR group delay; path B is the
// Hilbert transform (90 degree phase shift). Wet = A*cos - B*sin for
// upward shift, A*cos + B*sin for downward. Feedback recirculates
// the wet signal so shifts cascade.
// Hold freezes the note: the last ~170 ms of dry input is captured
// and looped (crossfaded) into the shifter instead of the live
// input, so the shifted tone sustains after the source stops and
// the Shift knob still moves the held note.
class FreqShift extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "shiftHz", defaultValue: 120, minValue: -2000, maxValue: 2000, automationRate: "k-rate" },
      { name: "feedback", defaultValue: 0, minValue: 0, maxValue: 85, automationRate: "k-rate" },
      { name: "hold", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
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
    // Hold capture: ring of recent dry input + frozen loop.
    this.ringLength = 16384;
    this.ring = [new Float32Array(this.ringLength), new Float32Array(this.ringLength)];
    this.ringWrite = 0;
    this.holdLength = 8192;
    this.holdFade = 1024;
    this.held = [new Float32Array(this.holdLength), new Float32Array(this.holdLength)];
    this.holding = false;
    this.holdRead = 0;
    this.port.onmessage = () => {
      this.history[0].fill(0); this.history[1].fill(0);
      this.feedbackSample = [0, 0];
      this.ring[0].fill(0); this.ring[1].fill(0);
      this.held[0].fill(0); this.held[1].fill(0);
      this.holding = false;
    };
  }
  captureHold() {
    for (let channel = 0; channel < 2; channel++) {
      for (let i = 0; i < this.holdLength; i++) {
        const index = (this.ringWrite - this.holdLength + i + this.ringLength * 2) % this.ringLength;
        this.held[channel][i] = this.ring[channel][index];
      }
    }
    this.holdRead = 0;
    this.holding = true;
  }
  heldSample(channel) {
    const buffer = this.held[channel] ?? this.held[0];
    const position = this.holdRead;
    let sample = buffer[position];
    // Crossfade the loop seam: fade the tail into the head.
    if (position >= this.holdLength - this.holdFade) {
      const t = (position - (this.holdLength - this.holdFade)) / this.holdFade;
      sample = sample * (1 - t) + buffer[position - (this.holdLength - this.holdFade)] * t;
    }
    return sample;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0] ?? [];
    const output = outputs[0];
    const frames = output[0].length;
    const shiftHz = parameters.shiftHz[0];
    const feedback = parameters.feedback[0] / 100 * 0.85;
    const hold = parameters.hold[0] > 0.5;
    if (hold && !this.holding) this.captureHold();
    if (!hold) this.holding = false;
    const phaseStep = 2 * Math.PI * Math.abs(shiftHz) / sampleRate;
    const sign = shiftHz < 0 ? 1 : -1;
    for (let frame = 0; frame < frames; frame++) {
      const cos = Math.cos(this.phase);
      const sin = Math.sin(this.phase);
      this.phase += phaseStep;
      if (this.phase > 2 * Math.PI) this.phase -= 2 * Math.PI;
      for (let channel = 0; channel < output.length; channel++) {
        const live = input[channel]?.[frame] ?? input[0]?.[frame] ?? 0;
        if (channel < 2) this.ring[channel][this.ringWrite] = live;
        const dry = this.holding ? this.heldSample(channel) : live;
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
      this.ringWrite = (this.ringWrite + 1) % this.ringLength;
      if (this.holding) this.holdRead = (this.holdRead + 1) % this.holdLength;
    }
    return true;
  }
}
registerProcessor("soundthing-freq-shift", FreqShift);
