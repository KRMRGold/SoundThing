class SidechainEnvelope extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "amount", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "a-rate" },
      { name: "release", defaultValue: 0.18, minValue: 0.03, maxValue: 1, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    this.envelope = 0;
    this.attack = Math.exp(-1 / (sampleRate * 0.004));
  }

  process(inputs, outputs, { amount, release }) {
    const key = inputs[0] ?? [];
    const control = outputs[0][0];
    const decay = Math.exp(-1 / (sampleRate * release[0]));
    let envelope = this.envelope;
    for (let frame = 0; frame < control.length; frame++) {
      let peak = 0;
      for (const channel of key) peak = Math.max(peak, Math.abs(channel[frame]));
      const target = Math.min(1, peak / 0.12);
      const smoothing = target > envelope ? this.attack : decay;
      envelope = target + (envelope - target) * smoothing;
      control[frame] = -envelope * (amount.length === 1 ? amount[0] : amount[frame]);
    }
    this.envelope = envelope < 0.000001 ? 0 : envelope;
    return true;
  }
}

registerProcessor("soundthing-sidechain-envelope", SidechainEnvelope);
