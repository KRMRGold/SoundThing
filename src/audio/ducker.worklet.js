class SidechainEnvelope extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "amount", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "a-rate" },
      { name: "release", defaultValue: 0.18, minValue: 0.03, maxValue: 1, automationRate: "k-rate" },
      // Rhythm mode: internal tempo-synced ducking with no key source.
      // mode 0 = sidechain key, 1 = rhythm; period is seconds per duck
      // cycle (division beats at master BPM); shape 0 pump, 1 gate, 2 swell.
      { name: "mode", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "period", defaultValue: 0.5, minValue: 0.02, maxValue: 16, automationRate: "k-rate" },
      { name: "shape", defaultValue: 0, minValue: 0, maxValue: 2, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    this.envelope = 0;
    this.attack = Math.exp(-1 / (sampleRate * 0.004));
  }

  process(inputs, outputs, { amount, release, mode, period, shape }) {
    const key = inputs[0] ?? [];
    const control = outputs[0][0];
    const decay = Math.exp(-1 / (sampleRate * release[0]));
    const rhythm = mode[0] > 0.5;
    const cycle = Math.max(0.02, period[0]);
    let envelope = this.envelope;
    for (let frame = 0; frame < control.length; frame++) {
      let target;
      if (rhythm) {
        // Phase from the audio clock, so every rhythm ducker at the same
        // division ducks together and stays locked to the tempo grid.
        const phase = ((currentTime + frame / sampleRate) / cycle) % 1;
        if (shape[0] < 0.5) {
          // Pump: full duck on the beat, exponential recovery over Release.
          target = Math.exp(-phase * cycle / release[0]);
        } else if (shape[0] < 1.5) {
          // Gate: ducked for the first half of the cycle, open for the rest.
          target = phase < 0.5 ? 1 : 0;
        } else {
          // Swell: gradually ducks across the cycle, snaps back on the beat.
          target = phase * phase;
        }
      } else {
        let peak = 0;
        for (const channel of key) peak = Math.max(peak, Math.abs(channel[frame]));
        target = Math.min(1, peak / 0.12);
      }
      const smoothing = target > envelope ? this.attack : decay;
      envelope = target + (envelope - target) * smoothing;
      control[frame] = -envelope * (amount.length === 1 ? amount[0] : amount[frame]);
    }
    this.envelope = envelope < 0.000001 ? 0 : envelope;
    return true;
  }
}

registerProcessor("soundthing-sidechain-envelope", SidechainEnvelope);
