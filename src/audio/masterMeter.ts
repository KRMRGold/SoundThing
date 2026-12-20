import { mixHistory } from "./mixHistory";
import * as Tone from "tone";
import { masterLimiterNode } from "./masterLimiter";

const intervalMs = 50;
const meterName = "soundthing-master-peak";
const workletUrl = new URL("./masterMeter.worklet.js?no-inline", import.meta.url);

function sampleWithAnalysers(read: (peak: number) => void) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  const master = masterLimiterNode() ?? Tone.getDestination();
  const split = context.createChannelSplitter(2);
  Tone.connect(master as never, split);
  const channels = Array.from({ length: 2 }, (_, index) => {
    const analyser = context.createAnalyser();
    analyser.fftSize = 4096;
    split.connect(analyser, index);
    return { analyser, samples: new Float32Array(analyser.fftSize) };
  });
  const interval = window.setInterval(() => {
    if (document.hidden) return;
    let peak = 0;
    for (const { analyser, samples } of channels) {
      analyser.getFloatTimeDomainData(samples);
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    }
    read(peak);
  }, intervalMs);
  return () => {
    window.clearInterval(interval);
    Tone.disconnect(master as never, split);
    split.disconnect();
  };
}

const workletModules = new WeakMap<BaseAudioContext, Promise<void>>();

export function observeMasterPeak(read: (peak: number) => void) {
  const tone = Tone.getContext();
  const context = tone.rawContext as AudioContext;
  const master = masterLimiterNode() ?? Tone.getDestination();
  let closed = false;
  let stop: (() => void) | undefined;
  async function start() {
    if (!context.audioWorklet) {
      stop = sampleWithAnalysers(read);
      return;
    }
    try {
      let ready = workletModules.get(context);
      if (!ready) {
        ready = context.audioWorklet.addModule(workletUrl.href);
        workletModules.set(context, ready);
      }
      await ready;
      if (closed) return;
      const meter = tone.createAudioWorkletNode(meterName, { outputChannelCount: [1] });
      meter.port.onmessage = ({ data }) => {
        if (closed) return;
        if (typeof data === "number") read(data);
        else mixHistory.push(data);
      };
      Tone.connect(master as never, meter);
      meter.connect(context.destination);
      mixHistory.attach(context);
      stop = () => {
        Tone.disconnect(master as never, meter);
        meter.disconnect();
        meter.port.close();
        mixHistory.attach();
      };
    } catch {
      if (!closed) stop = sampleWithAnalysers(read);
    }
  }
  void start();
  return () => {
    closed = true;
    stop?.();
  };
}
