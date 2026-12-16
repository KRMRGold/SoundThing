import * as Tone from "tone";
import { getCardOutput } from "./cardMixer";

const bufferSize = 2048;

/** undefined selects the master. null leaves the scope with no input. */
export function createLiveScope(cardId: string | null | undefined) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  const source = cardId === undefined ? Tone.getDestination() : cardId === null ? undefined : getCardOutput(cardId);
  const samples = [new Float32Array(bufferSize), new Float32Array(bufferSize)];
  if (!source) return { read: () => samples, dispose: () => {} };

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
    dispose() {
      Tone.disconnect(source, splitter);
      splitter.disconnect();
    },
  };
}
