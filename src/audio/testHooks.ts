import * as Tone from "tone";
import { inspectAudioEngine } from "./engine";

declare global {
  interface Window {
    __soundthingTest?: ReturnType<typeof installAudioTestHooks>;
  }
}

export function installAudioTestHooks() {
  const context = Tone.getContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 8192;
  analyser.smoothingTimeConstant = 0;
  Tone.getDestination().connect(analyser);

  const waveform = new Float32Array(analyser.fftSize);
  const spectrum = new Float32Array(analyser.frequencyBinCount);
  const hooks = {
    analyser,
    context,
    dominantFrequency() {
      analyser.getFloatFrequencyData(spectrum);
      let peak = 0;
      for (let i = 1; i < spectrum.length; i += 1) {
        if (spectrum[i] > spectrum[peak]) peak = i;
      }
      return (peak * context.sampleRate) / analyser.fftSize;
    },
    rms() {
      analyser.getFloatTimeDomainData(waveform);
      const squares = waveform.reduce((sum, sample) => sum + sample * sample, 0);
      return Math.sqrt(squares / waveform.length);
    },
    inspectEngine: inspectAudioEngine,
    renderOffline: Tone.Offline,
  };
  window.__soundthingTest = hooks;
  return hooks;
}
