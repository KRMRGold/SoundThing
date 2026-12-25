// Live Input streams: one MediaStream per card, feeding that card's
// mixer input so wires carry it through filters/delay/vocoder/etc.
// Start opens the stream (meter only); Monitor lets it through.
// Record/Print opens a capture feed at the Monitor level without
// turning Monitor on (the caller mutes the chain's Master sends, so
// capture stays silent). Mute kills monitors and capture feeds.
// Streams stop when the card goes away.
import * as Tone from "tone";
import { getEffectInput, getSoundInput } from "./cardMixer";
import { liveGateOpen, liveInputChannelRoute, registerLiveInputChannel, unregisterLiveInputChannel, type LiveInputSettings } from "./liveInput";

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
  capturing: boolean;
  gateOpen: boolean;
  timer: number;
  releaseStream: () => void;
};

const entries = new Map<string, LiveEntry>();
// Cards sharing one interface/device share one browser stream and
// fan it out by channel; opening the same device once per card can
// fail or steal the device on some drivers. Tab shares stay unique.
const sharedStreams = new Map<string, { promise: Promise<MediaStream>; refs: number }>();

async function acquireStream(settings: LiveInputSettings, deviceId: string) {
  if (settings.source === "tab") {
    const stream = await openStream(settings, deviceId);
    return { stream, release: () => stream.getTracks().forEach((track) => track.stop()) };
  }
  const key = deviceId || "default";
  let shared = sharedStreams.get(key);
  if (!shared) {
    shared = { promise: openStream(settings, deviceId), refs: 0 };
    sharedStreams.set(key, shared);
  }
  shared.refs++;
  try {
    const stream = await shared.promise;
    let released = false;
    return { stream, release: () => {
      if (released) return;
      released = true;
      shared!.refs--;
      if (shared!.refs <= 0) {
        if (sharedStreams.get(key) === shared) sharedStreams.delete(key);
        stream.getTracks().forEach((track) => track.stop());
      }
    } };
  } catch (error) {
    shared.refs--;
    if (sharedStreams.get(key) === shared) sharedStreams.delete(key);
    throw error;
  }
}

function applySettings(entry: LiveEntry, settings: LiveInputSettings) {
  entry.settings = settings;
  const context = Tone.getContext().rawContext as AudioContext;
  const time = context.currentTime;
  entry.inputGain.gain.setTargetAtTime(10 ** (settings.gainDb / 20), time, 0.01);
  entry.monitorGain.gain.setTargetAtTime(
    (settings.monitor || entry.capturing) && !settings.bypass
      ? 10 ** (settings.monitorDb / 20) : 0, time, 0.01);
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
  // Any incoming audio (mic, instrument, interface) is taken raw:
  // browser echo/noise processing would mangle instruments and loops.
  const processing = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 8 } };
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
  const acquired = await acquireStream(settings, deviceId);
  const stream = acquired.stream;
  const source = context.createMediaStreamSource(stream);
  const inputGain = context.createGain();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  const gateGain = context.createGain();
  const monitorGain = context.createGain();
  monitorGain.gain.value = 0;
  const destination = getEffectInput(id) ?? getSoundInput(id);
  if (!destination) {
    acquired.release();
    throw new Error("The card is not ready yet — try Start again.");
  }

  // Route this card's device channels: mono input duplicated, or a
  // stereo pair. Splitter is sized to the stream the browser gave.
  const trackChannels = stream.getAudioTracks()[0]?.getSettings().channelCount ?? 2;
  const splitter = context.createChannelSplitter(Math.max(2, Math.min(8, trackChannels)));
  const merger = context.createChannelMerger(2);
  const [left, right] = liveInputChannelRoute(settings.channel);
  source.connect(splitter);
  if (left < splitter.numberOfOutputs) splitter.connect(merger, left, 0);
  if (right < splitter.numberOfOutputs) splitter.connect(merger, right, 1);
  merger.connect(inputGain);
  inputGain.connect(analyser);
  inputGain.connect(gateGain).connect(monitorGain).connect(destination);

  const entry: LiveEntry = {
    stream, source, splitter, merger, inputGain, analyser,
    samples: new Float32Array(analyser.fftSize), gateGain, monitorGain,
    destination, settings, capturing: false, gateOpen: true, timer: 0, releaseStream: acquired.release,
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
  entry.releaseStream();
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

/** Record loop / Print to Sound: feed the wires at the Monitor level
 * for the capture even while Monitor is off. Returns false when the
 * input is not running. The caller keeps it silent by muting the
 * downstream chain's Master sends for the same span. */
export function beginLiveCapture(id: string): boolean {
  const entry = entries.get(id);
  if (!entry) return false;
  entry.capturing = true;
  applySettings(entry, entry.settings);
  return true;
}

export function endLiveCapture(id: string) {
  const entry = entries.get(id);
  if (!entry) return;
  entry.capturing = false;
  applySettings(entry, entry.settings);
}


/** Mute: every monitor and capture feed closes now. Streams keep
 * running (meter alive) so the player can re-enable deliberately. */
export function killLiveMonitors() {
  const context = Tone.getContext().rawContext as AudioContext;
  for (const entry of entries.values()) {
    entry.settings = { ...entry.settings, monitor: false };
    entry.capturing = false;
    entry.monitorGain.gain.setTargetAtTime(0, context.currentTime, 0.005);
  }
}
