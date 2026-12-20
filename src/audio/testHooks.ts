import * as Tone from "tone";
import { inspectAudioEngine, masterBeatPhase } from "./engine";
import { masterLimiterNode, setMasterLimiter } from "./masterLimiter";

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
  // Tap after the master chain (volume -> EQ -> limiter), not at Tone's
  // destination, so tests hear master EQ/limiter changes.
  setMasterLimiter();
  Tone.connect(masterLimiterNode() as never, analyser);
  // Per-channel analysers so tests can hear stereo placement (pan).
  const splitter = context.createChannelSplitter(2);
  const channelAnalysers = [context.createAnalyser(), context.createAnalyser()];
  channelAnalysers.forEach((channel, index) => {
    channel.fftSize = 8192;
    channel.smoothingTimeConstant = 0;
    splitter.connect(channel, index);
  });
  Tone.connect(masterLimiterNode() as never, splitter as never);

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
    channelRms() {
      return channelAnalysers.map((channel) => {
        channel.getFloatTimeDomainData(waveform);
        return Math.sqrt(waveform.reduce((sum, sample) => sum + sample * sample, 0) / waveform.length);
      });
    },
    inspectEngine: inspectAudioEngine,
    masterBeatPhase,
    renderOffline: Tone.Offline,
  };
  window.__soundthingTest = hooks;
  return hooks;
}
