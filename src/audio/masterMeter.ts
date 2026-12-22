import { mixHistory } from "./mixHistory";
import * as Tone from "tone";
import { masterLimiterNode, masterSafetyStatsLive, subscribeMasterSafetyStats } from "./masterLimiter";
import { silentSafetyStats, type MasterSafetyStats } from "./audioSafety";

const intervalMs = 50;
const meterName = "soundthing-master-peak";
const workletUrl = new URL("./masterMeter.worklet.js?no-inline", import.meta.url);

// Fallback metering from analysers until the safety worklet reports
// (or if AudioWorklet is unavailable). True peak is approximated from
// sample peak and LUFS from RMS here; the safety worklet measures both
// properly once it is running.
function sampleWithAnalysers(read: (stats: MasterSafetyStats) => void) {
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
    let square = 0;
    let count = 0;
    for (const { analyser, samples } of channels) {
      analyser.getFloatTimeDomainData(samples);
      for (const sample of samples) {
        peak = Math.max(peak, Math.abs(sample));
        square += sample * sample;
        count += 1;
      }
    }
    const rms = count ? Math.sqrt(square / count) : 0;
    read({
      ...silentSafetyStats,
      inputPeak: peak, inputRms: rms, inputTruePeak: peak,
      peak, rms, truePeak: peak,
      lufs: rms > 0 ? 20 * Math.log10(rms) : -Infinity,
    });
  }, intervalMs);
  return () => {
    window.clearInterval(interval);
    Tone.disconnect(master as never, split);
    split.disconnect();
  };
}

const workletModules = new WeakMap<BaseAudioContext, Promise<void>>();

/**
 * Master output statistics for the footer meters. Prefers the safety
 * worklet's measured peak/RMS/true-peak/LUFS-M; falls back to analyser
 * sampling until it reports. Also keeps the mix-history tap running.
 */
export function observeMasterStats(read: (stats: MasterSafetyStats) => void) {
  const tone = Tone.getContext();
  const context = tone.rawContext as AudioContext;
  const master = masterLimiterNode() ?? Tone.getDestination();
  let closed = false;
  let stopHistory: (() => void) | undefined;
  let stopFallback: (() => void) | undefined;
  if (!masterSafetyStatsLive()) stopFallback = sampleWithAnalysers(read);
  const unsubscribe = subscribeMasterSafetyStats((stats) => {
    if (closed) return;
    stopFallback?.();
    stopFallback = undefined;
    read(stats);
  });
  async function startHistory() {
    if (!context.audioWorklet) return;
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
        if (!closed && typeof data === "object") mixHistory.push(data);
      };
      Tone.connect(master as never, meter);
      meter.connect(context.destination);
      mixHistory.attach(context);
      stopHistory = () => {
        Tone.disconnect(master as never, meter);
        meter.disconnect();
        meter.port.close();
        mixHistory.attach();
      };
    } catch { /* mix history is optional; meters keep working */ }
  }
  void startHistory();
  return () => {
    closed = true;
    unsubscribe();
    stopFallback?.();
    stopHistory?.();
  };
}
