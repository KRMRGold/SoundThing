import { prepareLoopBuffer, type LoopBuffer } from "./loopBuffer";
import type { PlaybackSettings } from "./playback";
import { beatOffset, resolveBeatOrigin, type SampleTempo, type TempoClock } from "./tempo";

type Region = Pick<PlaybackSettings, "sampleStart" | "sampleEnd" | "volumeDb" | "fadeIn" | "fadeOut" | "fadeInCurve" | "fadeOutCurve" | "loopCrossfadeMs" | "sectionAutomation" | "reversePlayback" | "spectralEdits">;

export class SyncedLoop {
  readonly output: GainNode;
  readonly startedAt: number;
  readonly startBeat: number;
  readonly fadeIn: number;
  private phaseBeats: number;
  private readonly gridOffset: number;
  readonly audio: AudioBuffer;
  readonly repaired?: LoopBuffer;
  readonly tempo: SampleTempo;
  readonly region: Region;
  private readonly source: AudioBufferSourceNode;
  private readonly clock: TempoClock;
  private bendFactor = 1;
  private bendSince = 0;
  private readonly context: BaseAudioContext;

  constructor(context: BaseAudioContext, audio: AudioBuffer, region: Region, tempo: SampleTempo, clock: TempoClock,
      earliest: number, repaired = prepareLoopBuffer(audio, region.sampleStart, region.sampleEnd, { ...region, loop: true }) ?? null,
    scheduled?: { time: number; beat: number; position?: number; fadeIn?: number }) {
    this.context = context;
    this.audio = audio;
    this.region = region;
    this.tempo = tempo;
    this.clock = clock;
    this.repaired = repaired ?? undefined;
    const { time, beat } = scheduled ?? clock.launch(earliest, tempo.quantize);
    this.startedAt = time;
    this.startBeat = beat;
    this.fadeIn = scheduled?.fadeIn ?? 0;
    const originBeats = (resolveBeatOrigin(tempo, region) - region.sampleStart) * tempo.originalBpm / 60;
    this.gridOffset = (tempo.phaseBeat ?? 0) + (tempo.offsetBeats ?? 0) - originBeats;
    const phaseAtLaunch = beatOffset(beat - this.gridOffset, tempo.originalBpm, region.sampleEnd - region.sampleStart);
    this.phaseBeats = scheduled?.position === undefined ? 0
      : ((scheduled.position - region.sampleStart) - phaseAtLaunch) * tempo.originalBpm / 60;
    const offset = repaired?.sourceOffset ?? 0;
    this.source = context.createBufferSource();
    this.source.buffer = repaired?.audio ?? audio;
    this.source.loop = true;
    // Same frame-grid epsilon as the plain player: never hand WebAudio
    // a negative loop/start offset.
    const clampOffset = (time: number) =>
      Math.min(this.source.buffer!.duration, Math.max(0, time - offset));
    this.source.loopStart = clampOffset(region.sampleStart);
    this.source.loopEnd = clampOffset(region.sampleEnd);
    this.source.playbackRate.value = clock.bpmAt(time) / tempo.originalBpm;
    this.output = context.createGain();
    this.setVolume(region.volumeDb);
    this.source.connect(this.output);
    if (this.fadeIn > 0) {
      this.output.gain.setValueAtTime(0, time);
      this.output.gain.linearRampToValueAtTime(10 ** (region.volumeDb / 20), time + this.fadeIn);
    }
    const startPosition = scheduled?.position ?? region.sampleStart + phaseAtLaunch;
    this.source.start(time, region.reversePlayback
      ? Math.min(this.source.buffer!.duration, Math.max(0, region.sampleEnd - startPosition))
      : clampOffset(startPosition));
  }

  get playbackRate() { return this.clock.bpmAt(this.context.currentTime) / this.tempo.originalBpm * this.bendFactor; }
  /** DJ tempo bend: hold to speed/slow temporarily, release returns to beatmatch. */
  setBend(factor: number, time: number) {
    this.integrateBend(time);
    this.bendFactor = factor;
    this.source.playbackRate.cancelScheduledValues(time);
    this.source.playbackRate.setTargetAtTime(this.playbackRate, time, 0.03);
  }

  // Bend/drift moves the sounding position away from the beat grid;
  // fold elapsed bend into phase so position/pause/align stay honest.
  private integrateBend(time: number) {
    if (this.bendSince && time > this.bendSince && this.bendFactor !== 1) {
      this.phaseBeats += (this.bendFactor - 1) * this.clock.bpmAt(time) / 60 * (time - this.bendSince);
    }
    if (time >= this.bendSince) this.bendSince = time;
  }

  getPosition(time = this.context.currentTime) {
    if (time <= this.context.currentTime + 0.001) this.integrateBend(Math.max(time, this.startedAt));
    const forward = this.region.sampleStart + beatOffset(this.clock.beatAt(Math.max(time, this.startedAt)) + this.phaseBeats - this.gridOffset,
      this.tempo.originalBpm, this.region.sampleEnd - this.region.sampleStart);
    return this.region.reversePlayback
      ? this.region.sampleStart + this.region.sampleEnd - forward : forward;
  }

  updateRate(time: number) { this.source.playbackRate.setValueAtTime(this.playbackRate, time); }

  setVolume(volumeDb: number) {
    this.region.volumeDb = volumeDb;
    this.output.gain.value = 10 ** (volumeDb / 20);
  }

  fadeOut(time: number, duration: number) {
    const gain = this.output.gain;
    gain.cancelScheduledValues(time);
    gain.setValueAtTime(10 ** (this.region.volumeDb / 20), time);
    gain.linearRampToValueAtTime(0, time + duration);
    this.source.onended = () => {
      this.source.disconnect();
      this.output.disconnect();
    };
    this.source.stop(time + duration);
  }

  dispose() {
    this.source.stop();
    this.source.disconnect();
    this.output.disconnect();
  }
}
