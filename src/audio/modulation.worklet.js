function clamp(value) {
  return Math.max(0, Math.min(1, value));
}

function randomLfoValue(cycle, seed) {
  let n = (cycle | 0) ^ seed;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 2147483647.5 - 1;
}

function wave(shape, cycles, seed) {
  const cycle = Math.floor(cycles), phase = cycles - cycle;
  if (shape === "sampleHold") return randomLfoValue(cycle, seed);
  if (shape === "random") {
    const from = randomLfoValue(cycle, seed), to = randomLfoValue(cycle + 1, seed);
    return from + (to - from) * phase * phase * (3 - 2 * phase);
  }
  if (shape === "envelope") {
    return phase < 0.05 ? -1 + 2 * (phase / 0.05) : 2 * Math.exp(-3.2 * (phase - 0.05)) - 1;
  }
  if (shape === "square") return phase < 0.5 ? 1 : -1;
  if (shape === "triangle") return 1 - 4 * Math.abs(phase - 0.5);
  if (shape === "saw") return 2 * phase - 1;
  return Math.sin(2 * Math.PI * phase);
}

function normalizedValue(config, time, hzCycles) {
  const { clock, settings, basePosition, strength = 100, inverted = false } = config;
  const amount = strength / 100;
  const beat = Math.max(0, clock.beat + (time - clock.time) * clock.bpm / 60);
  if (settings.type === "lfo") {
    // Free-rate phase is integrated by the processor so a modulated or
    // edited rate bends the LFO instead of jumping its phase.
    const cycles = settings.rateMode === "sync" ? beat / settings.beats : hzCycles;
    return clamp(basePosition + wave(settings.shape, cycles, config.seed ?? 0) * settings.depth / 200 * amount * (inverted ? -1 : 1));
  }
  const position = (beat % (settings.bars * 4)) / (settings.bars * 4) * settings.steps.length;
  const index = Math.min(settings.steps.length - 1, Math.floor(position));
  const from = settings.steps[index];
  const to = settings.steps[(index + 1) % settings.steps.length];
  const value = (settings.curve === "step" ? from : from + (to - from) * (position - index)) / 100;
  const target = inverted ? 1 - value : value;
  return clamp(basePosition + (target - basePosition) * amount);
}

// The output is an offset. The target AudioParam keeps its ordinary static value.
function offsetAt(config, time, hzCycles) {
  if (!config || !config.enabled || config.settings.bypass) return 0;
  const { min, max, scale, base, gain, ceiling } = config;
  const position = normalizedValue(config, time, hzCycles);
  const value = scale === "log" ? min * (max / min) ** position : min + (max - min) * position;
  if (gain) return 10 ** ((value - base) / 20) - 1;
  return Math.min(value, ceiling) - Math.min(base, ceiling);
}

class SoundThingModulation extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.config = processorOptions;
    this.factors = processorOptions.factors;
    this.smooth = 1 - Math.exp(-1 / (sampleRate * 0.004));
    this.slew = this.smooth;
    this.current = 0;
    this.nextReport = 0;
    this.hzCycles = 0;
    this.lastTime = null;
    this.port.onmessage = ({ data }) => { this.config = data; };
  }

  process(_inputs, outputs) {
    const frames = outputs.find(output => output.length)?.[0]?.length ?? 0;
    let desired = 0;
    const settings = this.config && this.config.settings;
    if (settings && settings.type === "lfo" && settings.rateMode === "hz" && !settings.bypass) {
      const dt = this.lastTime === null ? 0 : Math.max(0, Math.min(0.1, currentTime - this.lastTime));
      this.hzCycles += dt * Math.max(0.05, Math.min(20, settings.hz || 0));
    }
    this.lastTime = currentTime;
    const smoothAmount = settings && settings.type === "lfo" ? Math.max(0, Math.min(100, settings.smooth || 0)) : 0;
    const rateHz = settings && settings.type === "lfo"
      ? settings.rateMode === "sync" ? (this.config.clock ? this.config.clock.bpm / (60 * settings.beats) : 1) : settings.hz
      : 1;
    const tauSeconds = smoothAmount
      ? (0.002 + (smoothAmount / 100) ** 2 * 0.45) / Math.max(0.01, rateHz)
      : 0.004;
    this.slew = 1 - Math.exp(-1 / (sampleRate * Math.max(0.0005, tauSeconds)));
    for (let frame = 0; frame < frames; frame++) {
      if (frame % 16 === 0) {
        const frameCycles = settings && settings.type === "lfo" && settings.rateMode === "hz"
          ? this.hzCycles + frame / sampleRate * Math.max(0.05, Math.min(20, settings.hz || 0))
          : this.hzCycles;
        desired = offsetAt(this.config, currentTime + frame / sampleRate, frameCycles);
      }
      this.current += (desired - this.current) * this.slew;
      for (let index = 0; index < outputs.length; index++) {
        if (outputs[index][0]) outputs[index][0][frame] = this.current * this.factors[index];
      }
    }
    // Report the actual smoothed modulation offset, converted back to the
    // parameter's units, at UI rate rather than once per audio block.
    if (currentTime >= this.nextReport) {
      this.nextReport = currentTime + 1 / 30;
      const config = this.config;
      if (!config || !config.enabled || config.settings.bypass) this.port.postMessage(null);
      else {
        const value = config.gain
          ? config.base + 20 * Math.log10(Math.max(1e-9, 1 + this.current))
          : Math.min(config.base, config.ceiling) + this.current;
        this.port.postMessage(Math.max(config.min, Math.min(config.max, value)));
      }
    }
    return true;
  }
}

registerProcessor("soundthing-modulation", SoundThingModulation);
