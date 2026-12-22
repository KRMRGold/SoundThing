import { prepareLoopBuffer } from "./loopBuffer";
import { normalizeSampleFades, type SampleFades } from "./playback";
import type { SectionAutomation } from "./sectionAutomation";

export type NoteVoiceOptions = SampleFades & {
  rootNote?: number;
  sampleStart?: number;
  sampleEnd?: number;
  loop?: boolean;
  polyphony?: number;
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  volumeDb?: number;
  tune?: number;
  // Card BPM tempo ratio: notes play/loop at the same speed ratio as the
  // loop side (1 = original tempo). Pitch from key/Pitch rides on top.
  tempoRate?: number;
  // Gate length % of the region; <100 auto-releases into the release stage.
  gateLength?: number;
  sectionAutomation?: SectionAutomation;
};

type Voice = {
  source: AudioBufferSourceNode;
  baseRate: number;
  envelope: GainNode;
  attack: number;
  decay: number;
  sustain: number;
  startedAt: number;
  velocity: number;
  releaseAt: number;
  releaseDuration: number;
  stolenAt: number;
};

// When the release stage starts for a gated voice: gate% of the region
// at the voice's playback rate. 100% (or more) means no gate cap.
export function gateReleaseTime(startedAt: number, regionSeconds: number, playbackRate: number, gateLength: number) {
  return gateLength >= 100 ? Infinity
    : startedAt + regionSeconds / playbackRate * Math.max(5, gateLength) / 100;
}

function isMidiNote(note: number) {
  return Number.isInteger(note) && note >= 0 && note <= 127;
}

export class NoteVoiceBank {
  readonly output: GainNode;
  private readonly playable: AudioBuffer;
  private start: number;
  private readonly sourceOffset: number;
  private end: number;
  private readonly rootNote: number;
  private readonly loop: boolean;
  private readonly polyphony: number;
  private attack: number;
  private decay: number;
  private sustain: number;
  private release: number;
  private tune: number;
  private tempoRate: number;
  private gateLength: number;
  private bend = 0;
  private readonly allocated = new Set<Voice>();
  private readonly connected = new Set<Voice>();
  private disposed = false;

  constructor(
    private readonly context: BaseAudioContext,
    audio: AudioBuffer,
    options: NoteVoiceOptions,
    private readonly onDispose?: () => void,
    private readonly onActivityChange?: () => void,
  ) {
    const { rootNote = 60, sampleStart = 0, sampleEnd = audio.duration, loop = false,
      polyphony = 8, attack = 0.005, decay = 0, sustain = 1, release = 0.05, volumeDb = 0, tune = 0, tempoRate = 1, gateLength = 100 } = options;
    if (!isMidiNote(rootNote) || !Number.isSafeInteger(polyphony) || polyphony < 1) {
      throw new RangeError("Use a MIDI root note between 0 and 127 and a positive voice limit.");
    }
    if (![sampleStart, sampleEnd, attack, decay, sustain, release, volumeDb, tune].every(Number.isFinite)
      || sampleStart < 0 || sampleEnd > audio.duration || sampleStart >= sampleEnd
      || attack < 0 || decay < 0 || release < 0 || sustain < 0 || sustain > 1
      || !Number.isFinite(gateLength) || gateLength < 5 || gateLength > 100
      || !Number.isFinite(tempoRate) || tempoRate <= 0) {
      throw new RangeError("Use a valid sample region, level, and envelope.");
    }

    // Reuse the existing seam repair once per bank, never once per note.
    const repaired = prepareLoopBuffer(audio, sampleStart, sampleEnd, { ...normalizeSampleFades(options), loop, sectionAutomation: options.sectionAutomation });
    const offset = repaired?.sourceOffset ?? 0;
    this.playable = repaired?.audio ?? audio;
    this.sourceOffset = offset;
    // Frame-grid epsilon can put the region a hair outside the
    // repaired buffer; WebAudio start offsets must be >= 0.
    this.start = Math.min(this.playable.duration, Math.max(0, sampleStart - offset));
    this.end = Math.min(this.playable.duration, Math.max(0, sampleEnd - offset));
    this.rootNote = rootNote;
    this.loop = loop;
    this.polyphony = polyphony;
    this.attack = attack;
    this.decay = decay;
    this.sustain = sustain;
    this.release = release;
    this.tune = tune;
    this.tempoRate = tempoRate;
    this.gateLength = gateLength;
    this.output = context.createGain();
    this.output.gain.value = 10 ** (volumeDb / 20);
  }

  get activeVoiceCount() {
    return this.connected.size;
  }

  // Drum pads have a fixed rate for each voice. Return original source time,
  // including the offset of any private fade/seam buffer.
  readFixedRatePlayhead(now = this.context.currentTime): { position: number; startedAt: number } | null {
    let latest: { position: number; startedAt: number } | null = null;
    const length = this.end - this.start;
    for (const voice of this.connected) {
      if (now < voice.startedAt || now >= Math.min(voice.stolenAt, this.releaseEnd(voice))) continue;
      const elapsed = (now - voice.startedAt) * voice.source.playbackRate.value;
      if (!this.loop && elapsed >= length) continue;
      const position = this.sourceOffset + this.start + (this.loop ? elapsed % length : elapsed);
      if (!latest || voice.startedAt >= latest.startedAt) latest = { position, startedAt: voice.startedAt };
    }
    return latest;
  }

  get isDisposed() {
    return this.disposed;
  }

  // Live-modulated envelope/region for the next notes. Held voices keep
  // the envelope they started with (snapshotted per voice).
  updateVoice(changes: { attack?: number; decay?: number; sustain?: number; release?: number;
    sampleStart?: number; sampleEnd?: number; gateLength?: number }) {
    const clamp = (value: number | undefined, min: number, max: number, fallback: number) =>
      value !== undefined && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    this.attack = clamp(changes.attack, 0, 2, this.attack);
    this.decay = clamp(changes.decay, 0, 2, this.decay);
    this.sustain = clamp(changes.sustain, 0, 1, this.sustain);
    this.release = clamp(changes.release, 0, 2, this.release);
    this.gateLength = clamp(changes.gateLength, 5, 100, this.gateLength);
    const start = clamp(changes.sampleStart, this.sourceOffset, this.sourceOffset + this.playable.duration, this.start + this.sourceOffset);
    const end = clamp(changes.sampleEnd, this.sourceOffset, this.sourceOffset + this.playable.duration, this.end + this.sourceOffset);
    if (end - start >= 0.001) {
      this.start = start - this.sourceOffset;
      this.end = end - this.sourceOffset;
    }
  }

  setPitchBend(semitones: number) {
    if (!Number.isFinite(semitones)) return;
    this.bend = semitones;
    this.updatePitch();
  }

  setTuning(semitones: number) {
    if (!Number.isFinite(semitones) || this.tune === semitones) return;
    this.tune = semitones;
    this.updatePitch();
  }

  // Card BPM knob turned (or master BPM moved under SYNC): held notes
  // speed up / slow down with the loop side, like a repitch.
  setTempoRate(rate: number) {
    if (!Number.isFinite(rate) || rate <= 0 || this.tempoRate === rate) return;
    this.tempoRate = rate;
    this.updatePitch();
  }

  private updatePitch() {
    const ratio = this.pitchRatio();
    for (const voice of this.connected) {
      voice.source.playbackRate.setTargetAtTime(voice.baseRate * ratio, this.context.currentTime, 0.005);
    }
  }

  private pitchRatio() {
    return 2 ** ((this.tune + this.bend) / 12) * this.tempoRate;
  }

  private audioTime(when: number) {
    if (!Number.isFinite(when)) throw new RangeError("Use a finite audio context time.");
    return Math.max(this.context.currentTime, when);
  }

  // Calls reserve voices in submission order. Use audio-clock order for scheduled note-ons.
  noteOn(note: number, velocity = 1, when = this.context.currentTime) {
    if (this.disposed) throw new Error("This note voice bank has been disposed.");
    if (!isMidiNote(note) || !Number.isFinite(velocity) || velocity <= 0 || velocity > 1) {
      throw new RangeError("Use a MIDI note between 0 and 127 and a velocity above 0 and up to 1.");
    }
    const startedAt = this.audioTime(when);
    const source = this.context.createBufferSource();
    const envelope = this.context.createGain();
    source.buffer = this.playable;
    const baseRate = 2 ** ((note - this.rootNote) / 12);
    source.playbackRate.value = baseRate * this.pitchRatio();
    source.loop = this.loop;
    source.loopStart = this.start;
    source.loopEnd = this.end;
    const gain = envelope.gain;
    const attackEnd = startedAt + this.attack;
    gain.setValueAtTime(this.attack > 0 ? 0 : velocity, startedAt);
    if (this.attack > 0) gain.linearRampToValueAtTime(velocity, attackEnd);
    if (this.decay > 0) gain.linearRampToValueAtTime(velocity * this.sustain, attackEnd + this.decay);
    else if (this.sustain !== 1) gain.setValueAtTime(velocity * this.sustain, attackEnd);
    source.connect(envelope);
    envelope.connect(this.output);

    const voice = { source, baseRate, envelope, attack: this.attack, decay: this.decay, sustain: this.sustain,
      startedAt, velocity, releaseAt: Infinity, releaseDuration: this.release, stolenAt: Infinity };
    source.onended = () => this.disconnect(voice);
    try {
      source.start(startedAt, this.start, this.loop ? undefined : this.end - this.start);
    } catch (error) {
      this.disconnect(voice);
      throw error;
    }
    if (this.allocated.size === this.polyphony) {
      const oldest = this.allocated.values().next().value!;
      this.allocated.delete(oldest);
      // Leave any earlier release stop in place. Otherwise hand the slot over at the new note's start.
      oldest.stolenAt = startedAt;
      oldest.source.stop(Math.min(oldest.stolenAt, this.releaseEnd(oldest)));
    }
    this.allocated.add(voice);
    this.connected.add(voice);
    if (this.gateLength < 100) {
      // Gate caps the held note: release stage starts after gate% of the
      // region at this voice's playback rate. An earlier manual release
      // (key up / choke / steal) still wins via releaseVoice's guard.
      this.releaseVoice(voice, gateReleaseTime(startedAt, this.end - this.start, source.playbackRate.value, this.gateLength));
    }
    if (this.connected.size === 1) this.onActivityChange?.();
    return { startedAt, release: (at = this.context.currentTime) => this.releaseVoice(voice, this.audioTime(at)) };
  }

  private releaseEnd(voice: Voice) {
    return voice.releaseAt <= voice.startedAt ? voice.releaseAt : voice.releaseAt + voice.releaseDuration;
  }

  private releaseVoice(voice: Voice, when: number, duration = this.release) {
    if (!this.connected.has(voice) || when >= Math.min(voice.releaseAt, voice.stolenAt)) return;
    voice.releaseAt = when;
    voice.releaseDuration = duration;
    if (when > voice.startedAt) {
      const gain = voice.envelope.gain;
      gain.cancelScheduledValues(when);
      const elapsed = when - voice.startedAt;
      if (elapsed < voice.attack) {
        gain.linearRampToValueAtTime(voice.velocity * elapsed / voice.attack, when);
      } else if (voice.decay > 0 && elapsed <= voice.attack + voice.decay) {
        const progress = (elapsed - voice.attack) / voice.decay;
        gain.linearRampToValueAtTime(voice.velocity * (1 - progress * (1 - voice.sustain)), when);
      } else {
        if (elapsed === voice.attack && voice.attack > 0) gain.linearRampToValueAtTime(voice.velocity, when);
        gain.setValueAtTime(voice.velocity * voice.sustain, when);
      }
      if (duration > 0) gain.linearRampToValueAtTime(0, this.releaseEnd(voice));
    }
    voice.source.stop(Math.min(voice.stolenAt, this.releaseEnd(voice)));
  }

  releaseAll(when = this.context.currentTime) {
    const at = this.audioTime(when);
    for (const voice of this.connected) this.releaseVoice(voice, at);
  }

  choke() {
    const time = this.context.currentTime;
    for (const voice of this.connected) {
      if (voice.releaseAt > time) this.releaseVoice(voice, time, 0.005);
      else if (this.releaseEnd(voice) > time + 0.005 && voice.stolenAt > time + 0.005) {
        const gain = voice.envelope.gain;
        gain.cancelAndHoldAtTime(time);
        gain.linearRampToValueAtTime(0, time + 0.005);
        voice.releaseDuration = time + 0.005 - voice.releaseAt;
        voice.source.stop(time + 0.005);
      }
    }
  }

  private disconnect(voice: Voice) {
    voice.source.onended = null;
    voice.source.disconnect();
    voice.envelope.disconnect();
    this.allocated.delete(voice);
    if (this.connected.delete(voice) && this.connected.size === 0) this.onActivityChange?.();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const voice of this.connected) {
      voice.source.stop();
      this.disconnect(voice);
    }
    this.output.disconnect();
    this.onDispose?.();
  }
}
