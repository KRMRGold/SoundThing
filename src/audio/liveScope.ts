import * as Tone from "tone";
import { getCardOutput } from "./cardMixer";

const bufferSize = 2048;

/** undefined selects the master. null leaves the scope with no input. */
export function createLiveScope(cardId: string | null | undefined) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  const source = cardId === undefined ? Tone.getDestination() : cardId === null ? undefined : getCardOutput(cardId);
  const samples = [new Float32Array(bufferSize), new Float32Array(bufferSize)];
  if (!source) return { read: () => samples, readSpectrum: () => new Float32Array(bufferSize / 2).fill(-Infinity), sampleRate: context.sampleRate, dispose: () => {} };

  const splitter = context.createChannelSplitter(2);
  const analysers = samples.map((_, channel) => {
    const analyser = context.createAnalyser();
    analyser.fftSize = bufferSize;
    splitter.connect(analyser, channel);
    return analyser;
  });
  Tone.connect(source, splitter);

  return {
    read() {
      analysers.forEach((analyser, channel) => analyser.getFloatTimeDomainData(samples[channel]));
      return samples;
    },
    // Max of both channels in dBFS per FFT bin, for spectrum displays.
    readSpectrum() {
      const spectrum = new Float32Array(bufferSize / 2).fill(-Infinity);
      const bins = new Float32Array(bufferSize / 2);
      for (const analyser of analysers) {
        analyser.getFloatFrequencyData(bins);
        for (let i = 0; i < bins.length; i++) spectrum[i] = Math.max(spectrum[i], bins[i]);
      }
      return spectrum;
    },
    sampleRate: context.sampleRate,
    dispose() {
      Tone.disconnect(source, splitter);
      splitter.disconnect();
    },
  };
}
