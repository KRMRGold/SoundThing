import { masterLimiterNode } from "./masterLimiter";
import * as Tone from "tone";
import { captureCards } from "./cardMixer";
import { getRecordingLatencyMs, monitorCountIn, scheduleLoopCapture, scheduleOverdub } from "./engine";
import type { BlankLoopSettings } from "./loopRecordingSettings";
import { encodeWave } from "./sampleEditing";
import { createRecordingMonitor, type RecordingPreviewSource } from "./recordingMonitor";
import type { SampleTempo } from "./tempo";
import { openAudioInputDevice, openSelectedAudioInputs, type OpenAudioInputs } from "./audioInput";
import { liveInputChannelRoute } from "./liveInput";

const captureUrl = new URL("./loopCapture.worklet.js?no-inline", import.meta.url);
const modules = new WeakMap<AudioContext, Promise<void>>();
const maximumSeconds = 120;

export type LoopCaptureSettings =
  | (BlankLoopSettings & { countIn?: number; deviceId?: string })
  | { source: "mic" | "otherCards"; overdubId: string }
  | { source: "card"; overdubId: string; sourceCardId: string }
  // Manual take onto one drum pad (filled or empty); rackId is excluded
  // from other-cards capture so the rack never records itself.
  | { source: "mic" | "otherCards"; padIndex: number; rackId: string }
  | { source: "card"; padIndex: number; rackId: string; sourceCardId: string };
export type LoopTake =
  | { blob: Blob; resample?: boolean; tempo?: SampleTempo; padIndex?: number }
  | { channels: Float32Array[]; valid: () => boolean };
type Message = { type: "started" | "finished" } | { type: "samples"; channels: Float32Array[] };

export async function startLoopCapture(settings: LoopCaptureSettings, signal: AbortSignal, onStarted: (preview: RecordingPreviewSource) => void) {
  const tone = Tone.getContext();
  const context = tone.rawContext as AudioContext;
  if (!context.audioWorklet) throw new Error("Loop recording needs a browser with AudioWorklet support.");
  if (settings.source === "mic" && !navigator.mediaDevices?.getUserMedia) throw new Error("Audio input is unavailable in this browser.");
  if (settings.source === "tab" && !navigator.mediaDevices?.getDisplayMedia) throw new Error("Browser tab recording is unavailable in this browser.");
  const resumed = Tone.start();
  void resumed.catch(() => {});
  let input: OpenAudioInputs | undefined;
  let stream: MediaStream | undefined;
  let tap: ReturnType<typeof captureCards> | undefined;
  let monitor: ReturnType<typeof createRecordingMonitor> | undefined;
  let cancelClicks: (() => void) | undefined;
  try {
    if (settings.source === "mic") {
      // A device chosen on the card records that input alone (its
      // channels routed below); no choice keeps the enabled-inputs
      // mix from Settings.
      const deviceId = "deviceId" in settings ? settings.deviceId : undefined;
      if (deviceId) {
        stream = await openAudioInputDevice(deviceId, true).catch((error: unknown) => {
          const name = error instanceof DOMException ? error.name : "";
          if (name === "NotFoundError" || name === "OverconstrainedError") return openAudioInputDevice("", true);
          throw error;
        });
        input = { stream, stop: () => stream!.getTracks().forEach((track) => track.stop()) };
      } else {
        input = await openSelectedAudioInputs(true, context);
        stream = input.stream;
      }
    }
    if (settings.source === "tab") {
      // Browser record: share a tab/window/screen and take its audio
      // raw, like Live Input's Tab audio.
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (!stream.getAudioTracks().length) {
        stream.getTracks().forEach((track) => track.stop());
        stream = undefined;
        throw new Error("No audio was shared — pick a tab and tick \u201cShare tab audio\u201d.");
      }
      input = { stream, stop: () => stream!.getTracks().forEach((track) => track.stop()) };
    }
    signal.throwIfAborted();
    let module = modules.get(context);
    if (!module) {
      module = context.audioWorklet.addModule(captureUrl.href).catch((error: unknown) => {
        modules.delete(context);
        throw error;
      });
      modules.set(context, module);
    }
    await Promise.all([module, resumed]);
    signal.throwIfAborted();

    const schedule = "overdubId" in settings
      ? scheduleOverdub(settings.overdubId, maximumSeconds)
      : "padIndex" in settings ? scheduleLoopCapture(0, maximumSeconds)
      : scheduleLoopCapture(settings.bars, maximumSeconds, settings.countIn);
    // Latency compensation: a late-arriving mic signal is captured
    // starting that much earlier (same length), so the take lands
    // on the grid instead of behind it. Only fixed windows shift;
    // clamped so the window never starts in the past.
    const latencyFrames = settings.source === "mic"
      ? Math.round(getRecordingLatencyMs() / 1000 * context.sampleRate) : 0;
    const fixedWindow = "overdubId" in schedule || ("bars" in settings && settings.bars > 0);
    const shift = fixedWindow
      ? Math.min(latencyFrames, Math.max(0, schedule.start - Math.ceil(context.currentTime * context.sampleRate) - 128))
      : 0;
    const start = schedule.start - shift;
    const end = schedule.end - shift;
    const microphone = stream ? context.createMediaStreamSource(stream) : undefined;
    // Chosen device channels feed the take (mono duplicated, stereo
    // pairs kept), same routing as Live Input cards.
    let routed: AudioNode | undefined;
    const channel = "channel" in settings ? settings.channel : undefined;
    if (microphone && settings.source === "mic" && channel && channel !== "stereo") {
      const trackChannels = stream!.getAudioTracks()[0]?.getSettings().channelCount ?? 2;
      const splitter = context.createChannelSplitter(Math.max(2, Math.min(8, trackChannels)));
      const merger = context.createChannelMerger(2);
      const [left, right] = liveInputChannelRoute(channel);
      microphone.connect(splitter);
      if (left < splitter.numberOfOutputs) splitter.connect(merger, left, 0);
      if (right < splitter.numberOfOutputs) splitter.connect(merger, right, 1);
      routed = merger;
    }
    const recorder = tone.createAudioWorkletNode("soundthing-loop-capture", {
      channelCount: 2, channelCountMode: "explicit", outputChannelCount: [1],
      processorOptions: { start, end },
    });
    if (settings.source === "otherCards" || settings.source === "card") {
      const excluded = "overdubId" in settings ? settings.overdubId : settings.rackId;
      tap = captureCards(excluded, settings.source === "card" ? settings.sourceCardId : undefined);
    }
    const master = settings.source === "resample" ? masterLimiterNode() : undefined;
    if (settings.source === "resample" && !master) throw new Error("The master output is unavailable.");
    const source = routed ?? microphone ?? tap?.input ?? Tone.getDestination();
    const meter = monitor = createRecordingMonitor(context);
    const duration = ("overdubId" in settings || ("bars" in settings && settings.bars > 0)) ? (end - start) / context.sampleRate : undefined;
    const startedAt = start / context.sampleRate;
    if ("countInTimes" in schedule && schedule.countInTimes.length) cancelClicks = monitorCountIn(schedule.countInTimes, startedAt);

    let sourceConnected = false;
    function release() {
      cancelClicks?.();
      signal.removeEventListener("abort", abort);
      stream?.getAudioTracks().forEach((track) => track.removeEventListener("ended", endInput));
      if (sourceConnected) {
        if (master) master.disconnect(meter.input);
        else Tone.disconnect(source, meter.input);
      }
      meter.dispose();
      recorder.disconnect();
      recorder.port.close();
      tap?.dispose();
      input?.stop();
    }

    const chunks: Float32Array[][] = [];
    let frames = 0;
    let rejectTake: (reason: unknown) => void;
    function abort() { release(); rejectTake(signal.reason); }
    function endInput() { recorder.port.postMessage("stop"); }

    const take = new Promise<LoopTake>((resolve, reject) => {
      rejectTake = reject;
      recorder.onprocessorerror = () => {
        release();
        reject(new Error("The browser could not finish recording this loop."));
      };
      recorder.port.onmessage = ({ data }: MessageEvent<Message>) => {
        if (data.type === "started") onStarted({
          elapsed: () => context.currentTime - startedAt, readPeak: meter.readPeak, duration,
        });
        if (data.type === "samples") {
          chunks.push(data.channels);
          frames += data.channels[0].length;
        }
        if (data.type !== "finished") return;
        release();
        try {
          const overdub = "valid" in schedule;
          if (frames < Math.floor(context.sampleRate * 0.01)
            || ((overdub || schedule.tempo) && frames !== end - start)) {
            throw new Error("The take ended too early. Record again to make a loop.");
          }
          const audio = [new Float32Array(frames), new Float32Array(frames)];
          let offset = 0;
          for (const channels of chunks) {
            audio[0].set(channels[0], offset);
            audio[1].set(channels[1], offset);
            offset += channels[0].length;
          }
          resolve(overdub ? { channels: audio, valid: () => !signal.aborted && schedule.valid() }
            : { resample: settings.source === "resample", blob: encodeWave(audio, context.sampleRate), tempo: "tempo" in schedule ? schedule.tempo : undefined,
                ...("padIndex" in settings && { padIndex: settings.padIndex }) });
        } catch (error) {
          reject(error);
        }
      };
      signal.addEventListener("abort", abort, { once: true });
      stream?.getAudioTracks().forEach((track) => track.addEventListener("ended", endInput, { once: true }));
      try {
        if (master) master.connect(meter.input);
        else Tone.connect(source, meter.input);
        sourceConnected = true;
        Tone.connect(meter.input, recorder);
        recorder.connect(context.destination);
      } catch (error) {
        release();
        reject(error);
      }
    });
    return { take, stop: endInput };
  } catch (error) {
    cancelClicks?.();
    monitor?.dispose();
    tap?.dispose();
    input?.stop();
    throw error;
  }
}
