import * as Tone from "tone";
import { validEffectGainDb } from "./effectGain";

// OP-1-style playable tape recorder (idea 12): a card-local 30-second
// tape with four tracks sharing one transport. Input wired into the
// card records onto the armed track at tape speed (variable-speed
// recording: slow tape + normal playback pitches up), feedback
// overdub decays what is already on the track each pass, and any
// region can be lifted into an independent sound card. Multiple
// Recorder cards are independent decks. Track audio persists as
// ordinary project audio sources referenced from the settings, so
// project files and autosave carry the tape like any other sample.

export const recorderTrackCount = 4;
export const tapeLengthSeconds = 30;

export type RecorderTrack = {
  /** Committed tape audio for this track (full tape length). */
  sourceId?: string;
  /** Waveform peaks 0..1 for the track row, saved with the project. */
  peaks?: number[];
  level: number;
  pan: number;
  muted: boolean;
};

export type RecorderSettings = {
  type: "recorder";
  /** Tape speed percent; negative plays/records in reverse. */
  speed: number;
  /** How much of the old track survives an overdub pass, percent. */
  feedback: number;
  /** Record input level, percent. */
  input: number;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  selected: number;
  monitor: boolean;
  tracks: RecorderTrack[];
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};

const emptyTrack = (): RecorderTrack => ({ level: 100, pan: 0, muted: false });

export const defaultRecorder: RecorderSettings = {
  type: "recorder", speed: 100, feedback: 80, input: 100,
  loop: true, loopStart: 0, loopEnd: 8, selected: 0, monitor: true,
  tracks: Array.from({ length: recorderTrackCount }, emptyTrack),
  mix: 100, bypass: false,
};

const bounded = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

function isRecorderTrack(value: unknown): value is RecorderTrack {
  if (!value || typeof value !== "object") return false;
  const { sourceId, peaks, level, pan, muted } = value as Partial<RecorderTrack>;
  return (sourceId === undefined || (typeof sourceId === "string" && sourceId.length > 0))
    && (peaks === undefined || (Array.isArray(peaks) && peaks.length <= 240
      && peaks.every((peak) => bounded(peak, 0, 1))))
    && bounded(level, 0, 150) && bounded(pan, -100, 100) && typeof muted === "boolean";
}

export function isRecorderSettings(value: unknown): value is RecorderSettings {
  if (!value || typeof value !== "object") return false;
  const { type, speed, feedback, input, loop, loopStart, loopEnd, selected, monitor, tracks, mix, outputGainDb, bypass } =
    value as Partial<RecorderSettings>;
  return type === "recorder" && bounded(speed, -200, 200) && bounded(feedback, 0, 95)
    && bounded(input, 0, 150) && typeof loop === "boolean"
    && bounded(loopStart, 0, tapeLengthSeconds) && bounded(loopEnd, 0, tapeLengthSeconds)
    && loopStart !== undefined && loopEnd !== undefined && loopEnd > loopStart
    && Number.isInteger(selected) && selected !== undefined && selected >= 0 && selected < recorderTrackCount
    && typeof monitor === "boolean"
    && Array.isArray(tracks) && tracks.length === recorderTrackCount && tracks.every(isRecorderTrack)
    && bounded(mix, 0, 100) && validEffectGainDb(outputGainDb) && typeof bypass === "boolean";
}

/** Peak buckets (max of both channels) for the track waveform rows. */
export function recorderPeaks(channels: readonly Float32Array[], buckets = 120): number[] {
  const frames = channels[0]?.length ?? 0;
  if (!frames) return [];
  const peaks: number[] = [];
  for (let bucket = 0; bucket < buckets; bucket += 1) {
    const from = Math.floor(bucket * frames / buckets);
    const to = Math.max(from + 1, Math.floor((bucket + 1) * frames / buckets));
    let peak = 0;
    for (const channel of channels) {
      for (let frame = from; frame < to && frame < frames; frame += 1) {
        peak = Math.max(peak, Math.abs(channel[frame]));
      }
    }
    peaks.push(Math.min(1, Math.round(peak * 1000) / 1000));
  }
  return peaks;
}

/** Wrap a tape position into the loop region (or clamp to the tape). */
export function wrapTapePosition(position: number, loopStart: number, loopEnd: number, loop: boolean): number {
  if (!loop || loopEnd <= loopStart) return Math.max(0, Math.min(tapeLengthSeconds, position));
  const length = loopEnd - loopStart;
  return loopStart + ((position - loopStart) % length + length) % length;
}

/**
 * Write one captured input chunk onto a track at tape speed.
 * `startFrame` is the (float) tape frame where the chunk begins;
 * returns the frame where the next chunk begins. Feedback overdub:
 * new = input * inputGain + old * feedback, so feedback 0 erases and
 * feedback near 1 stacks passes. Writing wraps inside the loop region
 * when looping, otherwise it stops at the tape ends.
 */
export function writeTapeChunk(
  track: Float32Array[],
  startFrame: number,
  input: readonly Float32Array[],
  speed: number,
  feedback: number,
  inputGain: number,
  loopStartFrame: number,
  loopEndFrame: number,
  loop: boolean,
  dirtyPeaks?: Uint8Array,
): number {
  const frames = track[0].length;
  const inputFrames = input[0]?.length ?? 0;
  if (!inputFrames || speed === 0) return startFrame;
  const direction = speed < 0 ? -1 : 1;
  const tapeFrames = Math.max(1, Math.round(inputFrames * Math.abs(speed)));
  const regionLength = Math.max(1, loopEndFrame - loopStartFrame);
  let position = startFrame;
  for (let i = 0; i < tapeFrames; i += 1) {
    let frame = Math.round(position);
    if (loop) {
      frame = loopStartFrame + ((frame - loopStartFrame) % regionLength + regionLength) % regionLength;
    }
    if (frame >= 0 && frame < frames) {
      if (dirtyPeaks) dirtyPeaks[Math.ceil((frame + 1) * dirtyPeaks.length / frames) - 1] = 1;
      const at = Math.min(inputFrames - 1, i / Math.abs(speed));
      const index = Math.floor(at);
      const fraction = at - index;
      for (let channel = 0; channel < track.length; channel += 1) {
        const source = input[channel] ?? input[0];
        const sample = source[index] + ((source[index + 1] ?? source[index]) - source[index]) * fraction;
        track[channel][frame] = Math.max(-1.5, Math.min(1.5,
          sample * inputGain + track[channel][frame] * feedback));
      }
    }
    position += direction;
    if (!loop && (position < 0 || position >= frames)) return position;
  }
  return position;
}

type TrackState = {
  channels: Float32Array[] | null;
  buffer: AudioBuffer | null;
  reversed: AudioBuffer | null;
  sourceId?: string;
  dirty: boolean;
  level: GainNode;
  pan: StereoPannerNode;
  sources: AudioBufferSourceNode[];
};

export type RecorderTransportState = {
  playing: boolean;
  recording: number;
  position: number;
};

const captureUrl = new URL("./loopCapture.worklet.js?no-inline", import.meta.url);
const captureModules = new WeakMap<BaseAudioContext, Promise<void>>();

export function createRecorder(context: BaseAudioContext, initial: RecorderSettings,
  onParametersChanged?: () => void) {
  const input = context.createGain();
  const output = context.createGain();
  const sampleRate = context.sampleRate;
  const tapeFrames = Math.floor(tapeLengthSeconds * sampleRate);
  let settings = initial;
  let disposed = false;
  let playing = false;
  let recordingTrack = -1;
  let anchorTime = 0;
  let anchorPosition = 0;
  let frozenPosition = 0;
  let endTimer: number | undefined;
  let capture: AudioWorkletNode | undefined;
  let captureGeneration = 0;
  let finishing = false;
  let queuedTrack = -1;
  let finishTimer: number | undefined;
  let writeFrame = 0;
  const dirtyPeaks = new Uint8Array(120);
  let livePeaks: number[] = [];
  let commits = 0;
  let commitHandler: ((track: number, channels: Float32Array[], peaks: number[], sampleRate: number) => Promise<void> | undefined) | undefined;

  const tracks: TrackState[] = Array.from({ length: recorderTrackCount }, () => {
    const level = context.createGain();
    const pan = context.createStereoPanner();
    level.connect(pan).connect(output);
    return { channels: null, buffer: null, reversed: null, dirty: false, level, pan, sources: [] };
  });

  const speed = () => settings.speed / 100;
  const region = () => ({
    start: Math.min(settings.loopStart, settings.loopEnd - 0.05),
    end: Math.max(settings.loopEnd, settings.loopStart + 0.05),
  });

  function position(): number {
    if (!playing) return frozenPosition;
    const { start, end } = region();
    const moved = anchorPosition + (context.currentTime - anchorTime) * speed();
    return wrapTapePosition(moved, start, end, settings.loop);
  }

  function reanchor(at = position()) {
    anchorPosition = at;
    anchorTime = context.currentTime;
    frozenPosition = at;
  }

  function buildBuffers(track: TrackState) {
    if (!track.channels) { track.buffer = null; track.reversed = null; return; }
    const buffer = context.createBuffer(2, tapeFrames, sampleRate);
    buffer.copyToChannel(track.channels[0] as Float32Array<ArrayBuffer>, 0);
    buffer.copyToChannel(track.channels[1] as Float32Array<ArrayBuffer>, 1);
    track.buffer = buffer;
    track.reversed = null;
  }

  function reverseBuffer(track: TrackState) {
    if (!track.buffer || track.reversed) return track.reversed;
    const reversed = context.createBuffer(2, tapeFrames, sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const to = reversed.getChannelData(channel);
      to.set(track.buffer.getChannelData(channel));
      to.reverse();
    }
    track.reversed = reversed;
    return reversed;
  }

  function ensureChannels(track: TrackState): Float32Array[] {
    track.channels ??= [new Float32Array(tapeFrames), new Float32Array(tapeFrames)];
    return track.channels;
  }

  function stopSources() {
    for (const track of tracks) {
      for (const source of track.sources) {
        try { source.stop(); } catch { /* already stopped */ }
        source.disconnect();
      }
      track.sources = [];
    }
    if (endTimer !== undefined) { window.clearTimeout(endTimer); endTimer = undefined; }
  }

  function startSources(at: number, grainSeconds?: number) {
    stopSources();
    const rate = Math.abs(speed());
    if (rate < 0.01) return;
    const { start, end } = region();
    const reverse = speed() < 0;
    for (const [index, track] of tracks.entries()) {
      const buffer = reverse ? reverseBuffer(track) : track.buffer;
      if (!buffer || settings.tracks[index].muted) continue;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      if (settings.loop && grainSeconds === undefined) {
        source.loop = true;
        source.loopStart = reverse ? tapeLengthSeconds - end : start;
        source.loopEnd = reverse ? tapeLengthSeconds - start : end;
      }
      source.connect(track.level);
      const offset = reverse ? tapeLengthSeconds - at : at;
      if (grainSeconds === undefined) source.start(0, Math.max(0, Math.min(tapeLengthSeconds - 0.01, offset)));
      else source.start(0, Math.max(0, Math.min(tapeLengthSeconds - 0.01, offset)), grainSeconds / rate);
      track.sources.push(source);
    }
    if (!settings.loop && grainSeconds === undefined) {
      const remaining = speed() >= 0 ? (tapeLengthSeconds - at) / rate : at / rate;
      endTimer = window.setTimeout(() => { if (playing) stop(); }, Math.max(50, remaining * 1000));
    }
  }

  function play() {
    if (disposed || playing) return;
    playing = true;
    const { start, end } = region();
    let at = frozenPosition;
    if (settings.loop && (at < start || at >= end)) at = speed() < 0 ? end - 0.01 : start;
    if (!settings.loop && ((speed() >= 0 && at >= tapeLengthSeconds - 0.01) || (speed() < 0 && at <= 0.01))) {
      at = speed() < 0 ? tapeLengthSeconds - 0.01 : 0;
    }
    reanchor(at);
    startSources(at);
  }

  function stop() {
    queuedTrack = -1;
    if (recordingTrack >= 0) stopRecording();
    frozenPosition = position();
    playing = false;
    stopSources();
  }

  function scrub(at: number) {
    const target = Math.max(0, Math.min(tapeLengthSeconds - 0.01, at));
    reanchor(target);
    // Audible scrub: restart playback there, or sound a short grain
    // from the new position while stopped, like rocking the reel.
    if (playing) startSources(target);
    else startSources(target, 0.16);
  }

  async function startCapture(generation: number) {
    if (!context.audioWorklet) return false;
    try {
      let ready = captureModules.get(context);
      if (!ready) {
        ready = context.audioWorklet.addModule(captureUrl.href);
        captureModules.set(context, ready);
      }
      await ready;
      if (disposed || recordingTrack < 0 || generation !== captureGeneration) return false;
      const start = Math.floor(context.currentTime * sampleRate) + 256;
      capture = Tone.getContext().createAudioWorkletNode("soundthing-loop-capture", {
        channelCount: 2, channelCountMode: "explicit", outputChannelCount: [1],
        processorOptions: { start, end: start + sampleRate * 600 },
      });
      capture.port.onmessage = ({ data }: MessageEvent<{ type: string; channels?: Float32Array[] }>) => {
        if (generation !== captureGeneration) return;
        if (data.type === "finished") { finishRecording(); return; }
        if (data.type !== "samples" || !data.channels || recordingTrack < 0) return;
        const track = tracks[recordingTrack];
        const { start: loopStart, end: loopEnd } = region();
        writeFrame = writeTapeChunk(ensureChannels(track), writeFrame, data.channels,
          speed(), settings.feedback / 100, settings.input / 100,
          Math.floor(loopStart * sampleRate), Math.floor(loopEnd * sampleRate), settings.loop, dirtyPeaks);
        track.dirty = true;
        if (!settings.loop && (writeFrame < 0 || writeFrame >= tapeFrames)) stopRecording();
      };
      input.connect(capture);
      capture.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  function record(trackIndex: number) {
    if (disposed) return;
    if (recordingTrack >= 0) {
      queuedTrack = recordingTrack === trackIndex ? -1 : trackIndex;
      stopRecording();
      return;
    }
    livePeaks = recorderPeaks(ensureChannels(tracks[trackIndex]));
    dirtyPeaks.fill(0);
    if (!playing) play();
    recordingTrack = trackIndex;
    writeFrame = position() * sampleRate;
    const generation = ++captureGeneration;
    void startCapture(generation).then(started => {
      if (!started && generation === captureGeneration) finishRecording(false);
    });
  }

  function stopRecording() {
    if (recordingTrack < 0 || finishing) return;
    if (!capture) { finishRecording(false); return; }
    // The worklet sends its final partial block BEFORE the finished message.
    finishing = true;
    capture.port.postMessage("stop");
    finishTimer = window.setTimeout(() => finishRecording(), 2000);
  }

  function finishRecording(commit = true) {
    if (recordingTrack < 0) return;
    window.clearTimeout(finishTimer);
    captureGeneration++;
    finishing = false;
    const index = recordingTrack;
    recordingTrack = -1;
    if (capture) {
      input.disconnect(capture);
      capture.disconnect();
      capture.port.close();
      capture = undefined;
    }
    const next = queuedTrack;
    queuedTrack = -1;
    if (!commit) return;
    const track = tracks[index];
    buildBuffers(track);
    if (playing) { reanchor(position()); startSources(anchorPosition); }
    if (track.channels) {
      const saving = commitHandler?.(index,
        track.channels.map((channel) => channel.slice()),
        recorderPeaks(track.channels), sampleRate);
      if (saving) {
        commits++;
        void saving.finally(() => { commits--; });
      }
    }
    onParametersChanged?.();
    if (!disposed && next >= 0) record(next);
  }

  function update(next: RecorderSettings, readSource?: (sourceId: string) => AudioBuffer | undefined) {
    const previous = settings;
    const at = position();
    settings = next;
    next.tracks.forEach((trackSettings, index) => {
      const track = tracks[index];
      track.level.gain.setTargetAtTime(trackSettings.muted ? 0 : trackSettings.level / 100,
        context.currentTime, 0.01);
      track.pan.pan.setTargetAtTime(trackSettings.pan / 100, context.currentTime, 0.01);
      if (trackSettings.sourceId !== track.sourceId) {
        if (track.dirty && trackSettings.sourceId) {
          // Our own take just committed: adopt the source, keep audio.
          track.sourceId = trackSettings.sourceId;
          track.dirty = false;
        } else if (!trackSettings.sourceId) {
          track.sourceId = undefined;
          if (!track.dirty) { track.channels = null; buildBuffers(track); }
        } else {
          const buffer = readSource?.(trackSettings.sourceId);
          if (buffer) {
            const channels = ensureChannels(track);
            channels[0].fill(0); channels[1].fill(0);
            for (let channel = 0; channel < 2; channel += 1) {
              const from = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1));
              channels[channel].set(from.subarray(0, tapeFrames));
            }
            track.sourceId = trackSettings.sourceId;
            track.dirty = false;
            buildBuffers(track);
            if (playing) startSources(at);
          }
          // Not decoded yet: App prefetches and reconfigures on decode.
        }
      }
    });
    const directionChanged = Math.sign(previous.speed) !== Math.sign(next.speed);
    const regionChanged = previous.loop !== next.loop
      || previous.loopStart !== next.loopStart || previous.loopEnd !== next.loopEnd;
    if (playing && (directionChanged || regionChanged)) {
      reanchor(at);
      startSources(at);
    } else if (playing && previous.speed !== next.speed) {
      // Continuous speed changes (knob drag, modulation) retune the
      // running sources instead of restarting them.
      reanchor(at);
      for (const track of tracks) {
        for (const source of track.sources) source.playbackRate.setTargetAtTime(Math.abs(speed()), context.currentTime, 0.03);
      }
    }
  }

  update(initial);

  return {
    input, output, update,
    loadPending(readSource?: (id: string) => AudioBuffer | undefined) {
      if (settings.tracks.some((t, i) => t.sourceId && !tracks[i].channels && readSource?.(t.sourceId))) {
        update(settings, readSource);
      }
    },
    play, stop, record, scrub,
    finalizing: () => finishing || commits > 0,
    state: (): RecorderTransportState => ({ playing, recording: recordingTrack, position: position() }),
    setCommitHandler: (handler: typeof commitHandler) => { commitHandler = handler; },
    trackPeaks(index: number) {
      const channels = tracks[index].channels;
      if (!channels) return;
      if (index !== recordingTrack) return recorderPeaks(channels);
      // Re-scan only buckets written since the last paint, including erasures.
      for (let i = 0; i < dirtyPeaks.length; i++) {
        if (!dirtyPeaks[i]) continue;
        const start = Math.floor(i * tapeFrames / dirtyPeaks.length);
        const end = Math.floor((i + 1) * tapeFrames / dirtyPeaks.length);
        livePeaks[i] = recorderPeaks(channels.map(c => c.subarray(start, end)), 1)[0];
        dirtyPeaks[i] = 0;
      }
      return livePeaks.slice();
    },
    trackDirty: (index: number) => tracks[index].dirty,
    hasAudio: (index: number) => Boolean(tracks[index].channels),
    liftData: (index: number, start: number, end: number) => {
      const channels = tracks[index].channels;
      if (!channels) return undefined;
      const from = Math.max(0, Math.floor(start * sampleRate));
      const to = Math.min(tapeFrames, Math.ceil(end * sampleRate));
      if (to <= from) return undefined;
      return { channels: channels.map((channel) => channel.slice(from, to)), sampleRate };
    },
    clearTrack: (index: number) => {
      if (recordingTrack === index) finishRecording(false);
      const track = tracks[index];
      track.channels = null;
      track.sourceId = undefined;
      track.dirty = false;
      buildBuffers(track);
      if (playing) startSources(position());
    },
    flush: () => { if (playing || recordingTrack >= 0) stop(); },
    dispose: () => {
      disposed = true;
      queuedTrack = -1;
      if (recordingTrack >= 0) finishRecording();
      playing = false;
      stopSources();
      for (const track of tracks) { track.level.disconnect(); track.pan.disconnect(); }
      input.disconnect();
      output.disconnect();
    },
  };
}

export type RecorderEngine = ReturnType<typeof createRecorder>;
