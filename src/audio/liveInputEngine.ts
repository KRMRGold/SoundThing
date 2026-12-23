// Live Input streams: one MediaStream per card, feeding that card's
// mixer input so wires carry it through filters/delay/vocoder/etc.
// Start opens the stream (meter only); Monitor lets it through.
// Panic kills every monitor. Streams stop when the card goes away.
import * as Tone from "tone";
import { getEffectInput } from "./cardMixer";
import { liveGateOpen, registerLiveInputChannel, unregisterLiveInputChannel, type LiveInputSettings } from "./liveInput";

type LiveEntry = {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  splitter?: ChannelSplitterNode;
  merger?: ChannelMergerNode;
  inputGain: GainNode;
  analyser: AnalyserNode;
  samples: Float32Array;
  gateGain: GainNode;
  monitorGain: GainNode;
  destination: AudioNode;
  settings: LiveInputSettings;
  gateOpen: boolean;
  timer: number;
};

const entries = new Map<string, LiveEntry>();

function applySettings(entry: LiveEntry, settings: LiveInputSettings) {
  entry.settings = settings;
  const context = Tone.getContext().rawContext as AudioContext;
  const time = context.currentTime;
  entry.inputGain.gain.setTargetAtTime(10 ** (settings.gainDb / 20), time, 0.01);
  entry.monitorGain.gain.setTargetAtTime(
    settings.monitor && !settings.bypass ? 10 ** (settings.monitorDb / 20) : 0, time, 0.01);
}

async function openStream(settings: LiveInputSettings, deviceId: string): Promise<MediaStream> {
  if (settings.source === "tab") {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error("Tab audio capture is unavailable in this browser.");
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("No audio was shared — pick a tab and tick “Share tab audio”.");
    }
    return stream;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Audio input is unavailable in this browser.");
  }
  // Guitar/interface wants the raw signal; voice/mic keeps the
  // browser's echo/noise handling so speakers feed back less.
  const processing = settings.source === "guitar"
    ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    : { echoCancellation: true, noiseSuppression: true, autoGainControl: false };
  const audio: MediaTrackConstraints = deviceId && deviceId !== "default"
    ? { ...processing, deviceId: { exact: deviceId } }
    : processing;
  try {
    return await navigator.mediaDevices.getUserMedia({ audio, video: false });
  } catch (error) {
    // A remembered device that is unplugged now: fall back to default
    // rather than failing the start.
    const name = error instanceof DOMException ? error.name : "";
    if (deviceId && (name === "NotFoundError" || name === "OverconstrainedError")) {
      return navigator.mediaDevices.getUserMedia({ audio: processing, video: false });
    }
    throw error;
  }
}

export async function startLiveInput(id: string, settings: LiveInputSettings, deviceId: string) {
  stopLiveInput(id);
  await Tone.start();
  const context = Tone.getContext().rawContext as AudioContext;
  const stream = await openStream(settings, deviceId);
  const source = context.createMediaStreamSource(stream);
  const inputGain = context.createGain();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  const gateGain = context.createGain();
  const monitorGain = context.createGain();
  monitorGain.gain.value = 0;
  const destination = getEffectInput(id);
  if (!destination) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error("The Live Input card is not ready yet — try Start again.");
  }

  let splitter: ChannelSplitterNode | undefined;
  let merger: ChannelMergerNode | undefined;
  if (settings.channel === "stereo") {
    source.connect(inputGain);
  } else {
    // One side of an interface (guitar on input 1) to both ears.
    splitter = context.createChannelSplitter(2);
    merger = context.createChannelMerger(2);
    const side = settings.channel === "left" ? 0 : 1;
    source.connect(splitter);
    splitter.connect(merger, side, 0);
    splitter.connect(merger, side, 1);
    merger.connect(inputGain);
  }
  inputGain.connect(analyser);
  inputGain.connect(gateGain).connect(monitorGain).connect(destination);

  const entry: LiveEntry = {
    stream, source, splitter, merger, inputGain, analyser,
    samples: new Float32Array(analyser.fftSize), gateGain, monitorGain,
    destination, settings, gateOpen: true, timer: 0,
  };
  entry.timer = window.setInterval(() => {
    const peak = readLiveInputLevel(id);
    const open = liveGateOpen(peak, entry.settings.gateDb, entry.gateOpen);
    if (open !== entry.gateOpen) {
      entry.gateOpen = open;
      entry.gateGain.gain.setTargetAtTime(open ? 1 : 0, context.currentTime, open ? 0.005 : 0.08);
    }
  }, 30);
  entries.set(id, entry);
  registerLiveInputChannel(destination, (next) => applySettings(entry, next));
  applySettings(entry, settings);
  // The browser's own "stop sharing" / unplug ends the stream: clean up.
  stream.getAudioTracks().forEach((track) =>
    track.addEventListener("ended", () => { if (entries.get(id) === entry) stopLiveInput(id); }));
}

export function stopLiveInput(id: string) {
  const entry = entries.get(id);
  if (!entry) return;
  entries.delete(id);
  unregisterLiveInputChannel(entry.destination);
  window.clearInterval(entry.timer);
  entry.source.disconnect();
  entry.splitter?.disconnect();
  entry.merger?.disconnect();
  entry.inputGain.disconnect();
  entry.analyser.disconnect();
  entry.gateGain.disconnect();
  entry.monitorGain.disconnect();
  entry.stream.getTracks().forEach((track) => track.stop());
}

export function isLiveInputRunning(id: string) {
  return entries.has(id);
}

/** Peak level 0..1 after input trim (what the gate sees). */
export function readLiveInputLevel(id: string): number {
  const entry = entries.get(id);
  if (!entry) return 0;
  entry.analyser.getFloatTimeDomainData(entry.samples as Float32Array<ArrayBuffer>);
  let peak = 0;
  for (const value of entry.samples) peak = Math.max(peak, Math.abs(value));
  return Math.min(1, peak);
}

/** Settings changed on the card (knobs, monitor, bypass). */
export function updateLiveInput(id: string, settings: LiveInputSettings) {
  const entry = entries.get(id);
  if (entry) applySettings(entry, settings);
}


/** Panic: every monitor closes now. Streams keep running (meter
 * alive) so the player can re-enable deliberately. */
export function killLiveMonitors() {
  const context = Tone.getContext().rawContext as AudioContext;
  for (const entry of entries.values()) {
    entry.settings = { ...entry.settings, monitor: false };
    entry.monitorGain.gain.setTargetAtTime(0, context.currentTime, 0.005);
  }
}
