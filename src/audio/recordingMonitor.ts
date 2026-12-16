export type RecordingPreviewSource = {
  elapsed: () => number;
  readPeak: () => number;
  duration?: number;
};

export function createRecordingMonitor(context: BaseAudioContext) {
  const input = context.createGain();
  // Match the stereo input of the recorders and meter both channels independently.
  input.channelCount = 2;
  input.channelCountMode = "explicit";
  const splitter = context.createChannelSplitter(2);
  input.connect(splitter);
  const analysers = [0, 1].map((channel) => {
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    splitter.connect(analyser, channel);
    return analyser;
  });
  const samples = new Float32Array(analysers[0].fftSize);

  return {
    input,
    readPeak() {
      let peak = 0;
      for (const analyser of analysers) {
        analyser.getFloatTimeDomainData(samples);
        for (const value of samples) peak = Math.max(peak, Math.abs(value));
      }
      return Math.min(1, peak);
    },
    dispose() {
      input.disconnect();
      splitter.disconnect();
      for (const analyser of analysers) analyser.disconnect();
    },
  };
}
