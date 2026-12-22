// Final master safety stage: true-peak limiting with lookahead,
// non-finite sample sanitizing, and peak/RMS/LUFS-M statistics.
// Sits after the master EQ + compressor limiter, before the output,
// so nothing audible bypasses it (monitor clicks feed in here too).
//
// True-peak estimate: 4x inter-sample peaks via Catmull-Rom cubic
// interpolation between consecutive samples. A 128-frame lookahead
// delay lets the gain envelope reach the needed reduction before the
// peak that caused it leaves the delay line.
class MasterSafety extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: "ceilingDb", defaultValue: -1, minValue: -24, maxValue: 12, automationRate: "k-rate" }];
  }

  delayFrames = 128;
  ringL = new Float32Array(512);
  ringR = new Float32Array(512);
  write = 0;
  // Interpolation history per channel (oldest..newest).
  histL = [0, 0, 0, 0];
  histR = [0, 0, 0, 0];
  gain = 1;
  // K-weighting (BS.1770 shelf + high-pass, 48 kHz coefficients; close
  // enough at 44.1 kHz for a momentary meter).
  kState = [
    { x1: 0, x2: 0, y1: 0, y2: 0, u1: 0, u2: 0, v1: 0, v2: 0 },
    { x1: 0, x2: 0, y1: 0, y2: 0, u1: 0, u2: 0, v1: 0, v2: 0 },
  ];
  lufsMeanSquare = 0;
  statsFrames = 0;
  inPeak = 0; inSquare = 0; inTruePeak = 0;
  outPeak = 0; outSquare = 0; outTruePeak = 0;
  outHistL = [0, 0, 0, 0];
  outHistR = [0, 0, 0, 0];
  nonFinite = 0;
  minGain = 1;

  sanitize(sample) {
    if (!Number.isFinite(sample)) { this.nonFinite += 1; return 0; }
    return Math.max(-16, Math.min(16, sample));
  }

  // Peak of the cubic through hist[0..3] over the middle segment.
  segmentPeak(h) {
    let peak = Math.max(Math.abs(h[1]), Math.abs(h[2]));
    for (let step = 1; step < 4; step += 1) {
      const t = step / 4, t2 = t * t, t3 = t2 * t;
      const value = 0.5 * ((2 * h[1]) + (-h[0] + h[2]) * t
        + (2 * h[0] - 5 * h[1] + 4 * h[2] - h[3]) * t2
        + (-h[0] + 3 * h[1] - 3 * h[2] + h[3]) * t3);
      peak = Math.max(peak, Math.abs(value));
    }
    return peak;
  }

  kWeighted(channel, sample) {
    const s = this.kState[channel];
    const shelf = 1.53512485958697 * sample - 2.69169618940638 * s.x1 + 1.19839281085285 * s.x2
      + 1.69065929318241 * s.y1 - 0.73248077421585 * s.y2;
    s.x2 = s.x1; s.x1 = sample; s.y2 = s.y1; s.y1 = shelf;
    const high = shelf - 2 * s.u1 + s.u2 + 1.99004745483398 * s.v1 - 0.99007225036621 * s.v2;
    s.u2 = s.u1; s.u1 = shelf; s.v2 = s.v1; s.v1 = high;
    return high;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const size = output[0].length;
    const ceiling = 10 ** (parameters.ceilingDb[0] / 20);
    const attack = 1 - Math.exp(-1 / (0.0004 * sampleRate));
    const release = 1 - Math.exp(-1 / (0.1 * sampleRate));
    const lufsCoeff = 1 - Math.exp(-1 / (0.4 * sampleRate));
    for (let i = 0; i < size; i += 1) {
      const left = this.sanitize(input[0] ? input[0][i] : 0);
      const right = this.sanitize(input[1] ? input[1][i] : left);
      this.histL.push(left); this.histL.shift();
      this.histR.push(right); this.histR.shift();
      const truePeak = Math.max(this.segmentPeak(this.histL), this.segmentPeak(this.histR));
      this.inPeak = Math.max(this.inPeak, Math.abs(left), Math.abs(right));
      this.inTruePeak = Math.max(this.inTruePeak, truePeak);
      this.inSquare += left * left + right * right;

      const desired = truePeak > ceiling ? ceiling / truePeak : 1;
      this.gain += (desired - this.gain) * (desired < this.gain ? attack : release);
      this.minGain = Math.min(this.minGain, this.gain);

      this.ringL[this.write] = left;
      this.ringR[this.write] = right;
      const read = (this.write - this.delayFrames + 512) % 512;
      this.write = (this.write + 1) % 512;
      const outL = this.ringL[read] * this.gain;
      const outR = this.ringR[read] * this.gain;
      output[0][i] = outL;
      if (output[1]) output[1][i] = outR;

      this.outHistL.push(outL); this.outHistL.shift();
      this.outHistR.push(outR); this.outHistR.shift();
      this.outPeak = Math.max(this.outPeak, Math.abs(outL), Math.abs(outR));
      this.outTruePeak = Math.max(this.outTruePeak,
        this.segmentPeak(this.outHistL), this.segmentPeak(this.outHistR));
      this.outSquare += outL * outL + outR * outR;
      const kL = this.kWeighted(0, outL);
      const kR = this.kWeighted(1, outR);
      this.lufsMeanSquare += ((kL * kL + kR * kR) - this.lufsMeanSquare) * lufsCoeff;
    }
    this.statsFrames += size;
    if (this.statsFrames >= sampleRate / 20) {
      const frames = this.statsFrames;
      this.port.postMessage({
        inputPeak: this.inPeak,
        inputRms: Math.sqrt(this.inSquare / (2 * frames)),
        inputTruePeak: this.inTruePeak,
        peak: this.outPeak,
        rms: Math.sqrt(this.outSquare / (2 * frames)),
        truePeak: this.outTruePeak,
        lufs: this.lufsMeanSquare > 0 ? -0.691 + 10 * Math.log10(this.lufsMeanSquare) : -Infinity,
        reductionDb: this.minGain < 1 ? 20 * Math.log10(this.minGain) : 0,
        nonFinite: this.nonFinite,
      });
      this.statsFrames = 0;
      this.inPeak = 0; this.inSquare = 0; this.inTruePeak = 0;
      this.outPeak = 0; this.outSquare = 0; this.outTruePeak = 0;
      this.nonFinite = 0; this.minGain = 1;
    }
    return true;
  }
}

registerProcessor("soundthing-master-safety", MasterSafety);
