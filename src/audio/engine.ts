import * as Tone from "tone";
import { flushEffectTails, getCardInput, resetCardMixer } from "./cardMixer";
import { prepareLoopBuffer, type LoopBuffer } from "./loopBuffer";
import { NoteVoiceBank, type NoteVoiceOptions } from "./noteVoices";
import { maxPlaybackRate, minPlaybackRate, normalizeSampleFades, planPlayback, playheadAt, validLoopCrossfade, type PlaybackSettings } from "./playback";
import { SyncedLoop } from "./syncedLoop";
import { alignBeatOffset, beatOffset, defaultBpm, normalizeTimeSignature, playbackBpmsMatch, resolveBeatOrigin, TempoClock, type Quantize, type SampleTempo, type TimeSignature } from "./tempo";
import { padAudible, padTriggerMode, rackPadCount, rackSlice, rackTempoRate, type DrumRackSettings } from "./drumRack";
import { createRecordingMonitor, type RecordingPreviewSource } from "./recordingMonitor";
import { defaultPadEnvelope } from "./instrumentSettings";
import { ClickMonitor } from "./metronome";
import { planLoopStart } from "./tempo";
import { normalizePlayheads, playheadPositionAt, samePlayheads, type ExtraPlayhead } from "./playheads";
import { createSamplePitch } from "./samplePitch";
import { normalizeSectionAutomation, sameSectionAutomation } from "./sectionAutomation";
import { normalizeSpectralEdits, sameSpectralEdits } from "./spectralEdit";
import { driftFactor, type LoopDrift } from "./drift";

export type { PlaybackSettings } from "./playback";
export type { NoteVoiceOptions } from "./noteVoices";

type HeadVoice = { player: Tone.Player; panner: Tone.Panner; head: ExtraPlayhead; startedAt: number; baseRate: number;
  pitch?: ReturnType<typeof createSamplePitch>; speedTimer?: number };
type ActivePlayer = {
  heads: HeadVoice[];
  player: Tone.Player;
  buffer: Tone.ToneAudioBuffer;
  startedAt: number;
  startOffset: number;
  settings: PlaybackSettings;
  driftFactor: number;
  anchorTime: number;
  anchorOffset: number;
  loopBuffer?: LoopBuffer;
  onStop?: () => void;
};

const trimFade = 0.005;
const trimLead = 0.008;

const buffers = new Map<string, Tone.ToneAudioBuffer>();
const players = new Map<string, ActivePlayer>();
const syncedLoops = new Map<string, { voice: SyncedLoop; heads: HeadVoice[]; onStop?: () => void }>();
let tempoClock = new TempoClock();
let clickMonitor: ClickMonitor | undefined;
let clickVolume = 100;
export function setMetronomeVolume(volume: number) {
  if (!Number.isFinite(volume)) return;
  clickVolume = Math.max(0, Math.min(100, volume));
  clickMonitor?.setVolume(clickVolume);
}
function monitorClicks() {
  const context = Tone.getContext().rawContext as AudioContext;
  if (!clickMonitor || clickMonitor.context !== context) {
    clickMonitor?.dispose();
    clickMonitor = new ClickMonitor(context, () => tempoClock, clickVolume);
  }
  return clickMonitor;
}
/** Master DJ clock: anchor on first use, phase for beat dots, quantized launch delay. */
export function masterBeatPhase(): { beat: number; bpm: number; anchored: boolean; meter: TimeSignature; beatsPerBar: number } {
  const context = Tone.getContext().rawContext as AudioContext;
  const anchor = tempoClock.anchor(context.currentTime);
  return { beat: tempoClock.beatAt(context.currentTime), bpm: tempoClock.bpmAt(context.currentTime), anchored: anchor.time <= context.currentTime, meter: { ...tempoClock.meter }, beatsPerBar: tempoClock.beatsPerBar };
}
/** Audio-context time of a master-clock beat (paired capture slices
 * the mix history by beats). Exact while BPM held over the window. */
export function masterTimeAtBeat(beat: number): number {
  const context = Tone.getContext().rawContext as AudioContext;
  tempoClock.anchor(context.currentTime);
  return tempoClock.timeAt(beat);
}
export function msUntilQuantizedLaunch(quantize: Quantize): number {
  const context = Tone.getContext().rawContext as AudioContext;
  const launch = tempoClock.launch(context.currentTime + 0.02, quantize);
  return Math.max(0, (launch.time - context.currentTime) * 1000);
}
/** Hold-to-bend a synced loop (DJ nudge/bend); factor 1 releases to beatmatch. */
const djBendFactors = new Map<string, number>();
export function setLoopBend(id: string, factor: number) {
  djBendFactors.set(id, Math.max(0.9, Math.min(1.1, factor)));
  applySyncedBend(id);
}
function applySyncedBend(id: string) {
  const voice = syncedLoops.get(id)?.voice;
  if (!voice) return;
  const context = Tone.getContext().rawContext as AudioContext;
  voice.setBend((djBendFactors.get(id) ?? 1) * (driftFactors.get(id) ?? 1), context.currentTime);
}

// Drifting loops (Cosmos-style): each loop's rate slowly wanders around
// its set rate with its own seed/period, unsynchronized from the master
// and from other loops. Settings persist on the card; phase starts when
// the loop starts sounding under drift.
const driftSettings = new Map<string, LoopDrift>();
const driftFactors = new Map<string, number>();
const driftStartedAt = new Map<string, number>();
let driftTimer: number | undefined;
export function setLoopDrift(id: string, drift: LoopDrift | undefined) {
  if (drift?.enabled) {
    const previous = driftSettings.get(id);
    driftSettings.set(id, drift);
    if (!previous || previous.seed !== drift.seed) {
      driftStartedAt.set(id, Tone.getContext().rawContext.currentTime);
    }
  } else {
    driftSettings.delete(id);
    driftStartedAt.delete(id);
    const previous = driftFactors.get(id);
    if (driftFactors.delete(id) && previous) applyDriftFactor(id, 1, previous);
  }
  if (driftSettings.size && driftTimer === undefined) {
    driftTimer = window.setInterval(tickDrift, 100);
  } else if (!driftSettings.size && driftTimer !== undefined) {
    window.clearInterval(driftTimer);
    driftTimer = undefined;
  }
}
export function readLoopDriftFactor(id: string) {
  return driftFactors.get(id) ?? 1;
}
function tickDrift() {
  const now = Tone.getContext().rawContext.currentTime;
  for (const [id, drift] of driftSettings) {
    if (!players.has(id) && !syncedLoops.has(id)) {
      driftStartedAt.set(id, now);
      continue;
    }
    const factor = driftFactor(drift, now - (driftStartedAt.get(id) ?? now));
    const previous = driftFactors.get(id) ?? 1;
    if (Math.abs(factor - previous) < 0.00001) continue;
    driftFactors.set(id, factor);
    applyDriftFactor(id, factor, previous);
  }
}
function applyDriftFactor(id: string, factor: number, previous = 1) {
  const active = players.get(id);
  if (active) {
    const now = active.player.context.immediate();
    active.anchorOffset = currentPosition(active, now);
    active.anchorTime = now;
    active.driftFactor = factor;
    try { active.player.playbackRate = active.settings.playbackRate * factor; } catch { /* stopping */ }
    for (const head of active.heads) {
      if (head.speedTimer !== undefined) continue;
      try { head.player.playbackRate *= factor / previous; } catch { /* stopping */ }
    }
  }
  const synced = syncedLoops.get(id);
  if (synced) {
    applySyncedBend(id);
    for (const head of synced.heads) {
      if (head.speedTimer !== undefined) continue;
      try { head.player.playbackRate *= factor / previous; } catch { /* stopping */ }
    }
  }
}
/** Live SYNC toggle: hand a playing loop between free and synced
 * playback in place — never stop it. Sync on keeps the current
 * position and changes rate to master/original; sync off keeps the
 * current rate and position and runs free. Returns the free rate
 * when leaving sync so the card BPM knob matches what is sounding. */
export function transitionLoopSync(id: string, settings: PlaybackSettings, tempo: SampleTempo | undefined): number | undefined {
  const now = Tone.immediate();
  const time = now + trimLead;
  const synced = syncedLoops.get(id);
  if (tempo?.sync === "repitch") {
    if (synced) {
      handoffSyncedLoop(id, synced, synced.voice.audio, { ...synced.voice.region }, tempo);
      return undefined;
    }
    const active = players.get(id);
    if (!active?.settings.loop) return undefined;
    const position = currentPosition(active, time);
    const voice = startSyncedLoop(id, active.buffer.get()!, settings, tempo, active.loopBuffer ?? null,
      { time, beat: tempoClock.beatAt(time), position, fadeIn: trimFade });
    const heads = startHeadVoices(id, active.buffer.get()!, settings, voice.playbackRate, time, trimFade);
    syncedLoops.set(id, { voice, heads, onStop: active.onStop });
    players.delete(id);
    stopHeadVoices(active.heads, time);
    active.player.onstop = () => { if (!active.player.context.isOffline) active.player.dispose(); };
    active.player.volume.setValueAtTime(active.settings.volumeDb, time);
    active.player.volume.linearRampToValueAtTime(-Infinity, time + trimFade);
    active.player.stop(time + trimFade);
    return undefined;
  }
  if (!synced) return undefined;
  const originalBpm = tempo?.originalBpm ?? synced.voice.tempo.originalBpm;
  const rate = Math.min(maxPlaybackRate, Math.max(minPlaybackRate, tempoClock.bpmAt(time) / originalBpm));
  const position = synced.voice.getPosition(time);
  const buffer = new Tone.ToneAudioBuffer(synced.voice.audio);
  syncedLoops.delete(id);
  createActivePlayer(id, buffer, { ...settings, playbackRate: rate }, position, synced.onStop,
    synced.voice.repaired ?? null, { time, fadeIn: trimFade });
  stopHeadVoices(synced.heads, time);
  synced.voice.fadeOut(time, trimFade);
  return rate;
}
/** Phase error (beats, -0.5..0.5) of a playing loop against the
 * master beat grid, for the sync phase meter and Align. */
export function readSyncPhase(id: string, tempo: SampleTempo): number | undefined {
  const now = Tone.immediate();
  const synced = syncedLoops.get(id)?.voice;
  const active = players.get(id);
  const position = synced ? synced.getPosition(now)
    : active?.settings.loop ? currentPosition(active, now) : undefined;
  const region = synced?.region ?? active?.settings;
  if (position === undefined || !region) return undefined;
  const loopBeat = (position - resolveBeatOrigin(tempo, region)) * tempo.originalBpm / 60
    + (tempo.offsetBeats ?? 0);
  const error = loopBeat - tempoClock.beatAt(now);
  return error - Math.floor(error + 0.5);
}

export async function startMetronome() { await resumeAudioEngine(); monitorClicks().start(); }
export function stopMetronome() { clickMonitor?.stop(); }
export function monitorCountIn(times: readonly number[], end: number) { return monitorClicks().countIn(times, end); }
const pausedOffsets = new Map<string, number>();
// Playhead knob: where the sample starts, inside the Start..End
// selection. Stop / natural end return here instead of erasing it,
// so the next Play starts at the Playhead again. Pause keeps its own
// resume offset above and does not move this start point.
const startOffsets = new Map<string, number>();
// Stop / natural end clear any pause resume; the Playhead start point
// in startOffsets is what the next Play (and the stopped line) uses.
function restoreStartOffset(id: string) {
  pausedOffsets.delete(id);
}
const pendingStarts = new Map<string, { settings: PlaybackSettings; tempo?: SampleTempo }>();
const noteBanks = new Map<NoteVoiceBank, string>();
const rackBanks = new Map<string, Map<number, { sourceId: string; bank: NoteVoiceBank }>>();
const noteActivityListeners = new Map<string, Set<() => void>>();
const instrumentBanks = new Map<string, Set<NoteVoiceBank>>();

export type DecodedSource = {
  duration: number;
  waveform: number[];
};

export type PreparedAudioSource = DecodedSource & { audio: AudioBuffer };

export function normalizePlaybackSettings(
  settings: Partial<PlaybackSettings>,
  duration: number,
): PlaybackSettings {
  const minimumRegion = Math.min(1 / (Tone.getContext().sampleRate || 48000), duration);
  const sampleStart = Math.min(Math.max(settings.sampleStart ?? 0, 0), duration - minimumRegion);
  const sampleEnd = Math.min(Math.max(settings.sampleEnd ?? duration, sampleStart + minimumRegion), duration);
  const loopStart = Math.min(Math.max(settings.loopStart ?? sampleStart, sampleStart), sampleEnd - minimumRegion);
  const loopEnd = Math.min(Math.max(settings.loopEnd ?? sampleEnd, loopStart + minimumRegion), sampleEnd);

  return {
    playbackRate: Math.min(Math.max(settings.playbackRate ?? 1, minPlaybackRate), maxPlaybackRate),
    volumeDb: Math.min(Math.max(settings.volumeDb ?? -6, -60), 6),
    loop: settings.loop ?? false,
    sampleStart,
    sampleEnd,
    loopStart,
    loopEnd,
    ...(validLoopCrossfade(settings.loopCrossfadeMs) && { loopCrossfadeMs: settings.loopCrossfadeMs }),
    ...(normalizePlayheads(settings.playheads) && { playheads: normalizePlayheads(settings.playheads) }),
    ...(normalizeSectionAutomation(settings.sectionAutomation, duration) && { sectionAutomation: normalizeSectionAutomation(settings.sectionAutomation, duration) }),
    ...(typeof settings.playheadStart === "number" && Number.isFinite(settings.playheadStart)
      && settings.playheadStart > sampleStart && settings.playheadStart < sampleEnd
      && { playheadStart: settings.playheadStart }),
    ...(settings.reversePlayback === true && { reversePlayback: true }),
    ...(normalizeSpectralEdits(settings.spectralEdits, duration) && { spectralEdits: normalizeSpectralEdits(settings.spectralEdits, duration) }),
    ...normalizeSampleFades(settings),
  };
}

export async function prepareAudioSource(bytes: ArrayBuffer): Promise<PreparedAudioSource> {
  const context = Tone.getContext().rawContext as AudioContext;
  const audio = await context.decodeAudioData(bytes);
  return { audio, ...describeAudio(audio) };
}

// Waveform peaks are cached per decoded buffer: describing the same audio
// again (duplicate cards, slices, re-open) reuses the first calculation.
const describedAudio = new WeakMap<AudioBuffer, DecodedSource>();

export function describeAudio(audio: AudioBuffer): DecodedSource {
  const cached = describedAudio.get(audio);
  if (cached) return cached;
  const channel = audio.getChannelData(0);
  const bucketCount = 72;
  const bucketSize = Math.max(1, Math.floor(channel.length / bucketCount));
  const waveform = Array.from({ length: bucketCount }, (_, index) => {
    const start = index * bucketSize;
    const end = Math.min(channel.length, start + bucketSize);
    let peak = 0;
    for (let cursor = start; cursor < end; cursor += 1) {
      peak = Math.max(peak, Math.abs(channel[cursor]));
    }
    return peak;
  });

  const described = { duration: audio.duration, waveform };
  describedAudio.set(audio, described);
  return described;
}

// Lazy sources: a restored/opened project registers every source with its
// persisted duration + waveform peaks and a loader, but decodes nothing up
// front. The first play/select/hover (or edit/export) decodes that one
// source; concurrent requests share the in-flight decode, and cards that
// share a sourceId (duplicates, slices) share the one decoded buffer.
export type LazyAudioSource = DecodedSource & {
  load: () => Promise<PreparedAudioSource>;
};

type LazyEntry = LazyAudioSource & { promise?: Promise<AudioBuffer | undefined> };
const lazySources = new Map<string, LazyEntry>();
const decodedListeners = new Set<(sourceId: string) => void>();

export function subscribeToDecodedAudio(listener: (sourceId: string) => void) {
  decodedListeners.add(listener);
  return () => { decodedListeners.delete(listener); };
}

export function registerLazyAudioSource(sourceId: string, source: LazyAudioSource) {
  if (!sourceId || buffers.has(sourceId) || lazySources.has(sourceId)) return;
  lazySources.set(sourceId, { ...source });
}

export function hasLazyAudioSource(sourceId: string) {
  return lazySources.has(sourceId) && !buffers.has(sourceId);
}

export function retainAudioSource(sourceId: string, source: PreparedAudioSource) {
  if (buffers.has(sourceId)) return;
  // Share one ToneAudioBuffer wrapper per decoded AudioBuffer, so duplicate
  // cards/slices referencing the same audio never hold a second copy.
  const shared = [...buffers.values()].find((buffer) => buffer.get() === source.audio);
  buffers.set(sourceId, shared ?? new Tone.ToneAudioBuffer(source.audio));
  decodedListeners.forEach((listener) => listener(sourceId));
}

export function getDecodedAudio(sourceId: string): AudioBuffer | undefined {
  return buffers.get(sourceId)?.get();
}

/** Decode a lazy source now (first play/edit), sharing one in-flight decode. */
export function ensureAudioSource(sourceId: string): Promise<AudioBuffer | undefined> {
  const decoded = getDecodedAudio(sourceId);
  if (decoded) return Promise.resolve(decoded);
  const entry = lazySources.get(sourceId);
  if (!entry) return Promise.resolve(undefined);
  entry.promise ??= entry.load().then((source) => {
    // The workspace may have switched (dispose/release) while decoding;
    // only retain if this registration is still the live one.
    if (lazySources.get(sourceId) !== entry) return undefined;
    retainAudioSource(sourceId, source);
    return getDecodedAudio(sourceId);
  }, (error: unknown) => {
    entry.promise = undefined;
    throw error;
  });
  return entry.promise;
}

/** Fire-and-forget decode ahead of use (hover/select), errors surface on play. */
export function prefetchAudioSource(sourceId: string) {
  if (sourceId && hasLazyAudioSource(sourceId)) void ensureAudioSource(sourceId).catch(() => undefined);
}

export function releaseAudioSources(sourceIds: Iterable<string>) {
  const released = new Set(sourceIds);
  for (const [id, banks] of rackBanks) {
    if ([...banks.values()].some(({ sourceId }) => released.has(sourceId))) stopDrumRack(id);
  }
  for (const [bank, sourceId] of noteBanks) {
    if (released.has(sourceId)) bank.dispose();
  }
  for (const sourceId of released) {
    lazySources.delete(sourceId);
    const buffer = buffers.get(sourceId);
    buffers.delete(sourceId);
    // A wrapper shared with a surviving sourceId must stay alive.
    if (buffer && ![...buffers.values()].includes(buffer)) buffer.dispose();
  }
}

export function hasAudioInUse(): boolean {
  if (players.size > 0 || syncedLoops.size > 0 || pausedOffsets.size > 0 || pendingStarts.size > 0) return true;
  for (const bank of noteBanks.keys()) {
    if (bank.activeVoiceCount > 0) return true;
  }
  return false;
}

export function resumeAudioEngine() {
  // Firefox (and any browser with no usable output device) can leave
  // AudioContext.resume() pending forever instead of rejecting. Callers
  // await this before starting Pattern/Sequencer/rack/sample playback,
  // so an unbounded await hangs the transport UI in its pre-play state.
  // Race a short timeout: scheduling proceeds, and anything started
  // while suspended sounds once the context does resume.
  Tone.getContext();
  return Promise.race([
    Tone.start(),
    new Promise<void>((resolve) => window.setTimeout(resolve, 750)),
  ]);
}

export function isAudioEngineRunning() {
  return Tone.getContext().state === "running";
}

export function scheduleLoopCapture(bars: number, maximumSeconds: number, countIn: boolean | number = false) {
  const rate = Tone.getContext().sampleRate;
  const earliest = Tone.immediate() + 0.05;
  const launch = planLoopStart(tempoClock, earliest, bars, countIn);
  const bpm = tempoClock.bpmAt(launch.time);
  const start = Math.ceil(launch.time * rate);
  const barBeats = bars * tempoClock.beatsPerBar;
  const frames = Math.round((bars
    ? tempoClock.timeAt(launch.beat + barBeats) - launch.time : maximumSeconds) * rate);
  const tempo: SampleTempo | undefined = bars
    ? { originalBpm: bpm, sync: "repitch", quantize: "none", phaseBeat: launch.beat % barBeats }
    : undefined;
  return { start, end: start + frames, tempo, countInTimes: launch.countInTimes };
}

export function scheduleOverdub(id: string, maximumSeconds: number) {
  const voice = syncedLoops.get(id)?.voice;
  const active = players.get(id);
  if (!voice && !active?.settings.loop) throw new Error("Play the loop before overdubbing.");
  const region = voice?.region ?? active!.settings;
  const { sampleStart, sampleEnd } = region;
  const speed = voice?.playbackRate ?? active!.settings.playbackRate;
  const duration = (sampleEnd - sampleStart) / speed;
  if (duration > maximumSeconds) throw new Error("Choose a loop of two minutes or less to overdub.");

  const earliest = Math.max(Tone.immediate() + 0.05, (voice ?? active!).startedAt);
  const position = voice?.getPosition(earliest) ?? currentPosition(active!, earliest);
  const boundary = earliest + (sampleEnd - position) / speed;
  const rate = Tone.getContext().sampleRate;
  return {
    start: Math.ceil(boundary * rate),
    end: Math.ceil((boundary + duration) * rate),
    valid: () => {
      if (voice) return syncedLoops.get(id)?.voice === voice && voice.playbackRate === speed;
      return players.get(id) === active && active!.settings.loop && active!.settings.playbackRate === speed
        && active!.settings.sampleStart === sampleStart && active!.settings.sampleEnd === sampleEnd;
    },
  };
}

export function createRecordingStream(master: boolean, input?: MediaStream) {
  const context = Tone.getContext().rawContext as AudioContext;
  const destination = context.createMediaStreamDestination();
  const external = input ? context.createMediaStreamSource(input) : undefined;
  const monitor = createRecordingMonitor(context);
  let masterConnected = false;
  function dispose() {
    if (masterConnected) Tone.disconnect(Tone.getDestination(), monitor.input);
    external?.disconnect();
    monitor.dispose();
    destination.stream.getTracks().forEach((track) => track.stop());
  }
  try {
    monitor.input.connect(destination);
    if (master) {
      Tone.connect(Tone.getDestination(), monitor.input);
      masterConnected = true;
    }
    external?.connect(monitor.input);
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    stream: destination.stream,
    startPreview(): RecordingPreviewSource {
      const startedAt = context.currentTime;
      return { elapsed: () => context.currentTime - startedAt, readPeak: monitor.readPeak };
    },
    dispose,
  };
}

export function createNoteVoiceBank(sourceId: string, options: NoteVoiceOptions = {}, soundThingId?: string,
  onActivityChange?: () => void, onDispose?: () => void) {
  const audio = buffers.get(sourceId)?.get();
  if (!audio) throw new Error("This note voice bank's audio source is not loaded.");
  const context = Tone.getContext().rawContext as BaseAudioContext;
  const bank = new NoteVoiceBank(context, audio, options, () => {
    noteBanks.delete(bank);
    onDispose?.();
  }, onActivityChange);
  // Playback input, like loop playback: Stretch pitch correction sits
  // there, so keyboard/MIDI/note-wire voices keep pitch at tempo too.
  Tone.connect(bank.output, getCardInput(soundThingId, true));
  noteBanks.set(bank, sourceId);
  return bank;
}

export function createInstrumentVoiceBank(id: string, sourceId: string, options: NoteVoiceOptions) {
  const banks = instrumentBanks.get(id) ?? new Set<NoteVoiceBank>();
  const bank = createNoteVoiceBank(sourceId, options, id, () => notifyNoteActivity(id), () => {
    banks.delete(bank);
    if (!banks.size) instrumentBanks.delete(id);
  });
  banks.add(bank);
  instrumentBanks.set(id, banks);
  return bank;
}

export type DrumTarget = {
  id: string;
  sourceId: string;
  sampleEnd: number;
  volumeDb: number;
  rack: DrumRackSettings;
};

export function readPlayingPads(id: string): string {
  return [...(rackBanks.get(id) ?? [])].flatMap(([index, { bank }]) => bank.activeVoiceCount ? [index] : []).join(",");
}

// Choose the newest audible voice belonging to the waveform being edited.
export function readDrumPlayhead(id: string, indices: readonly number[]): number | null {
  const banks = rackBanks.get(id);
  let latest: { position: number; startedAt: number } | null = null;
  for (const index of indices) {
    const head = banks?.get(index)?.bank.readFixedRatePlayhead();
    if (head && (!latest || head.startedAt >= latest.startedAt)) latest = head;
  }
  return latest?.position ?? null;
}

export function readInstrumentPlaying(id: string): boolean {
  for (const bank of instrumentBanks.get(id) ?? []) if (bank.activeVoiceCount) return true;
  return false;
}

function notifyNoteActivity(id: string) {
  noteActivityListeners.get(id)?.forEach((listener) => listener());
}

export function subscribeToNoteActivity(id: string, listener: () => void) {
  const listeners = noteActivityListeners.get(id) ?? new Set();
  noteActivityListeners.set(id, listeners);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) noteActivityListeners.delete(id);
  };
}

/** Trigger a pad, optionally pitched: pitch 60 (C4) is the pad
 * as-is, other notes pitch the pad sample like a piano-roll key. */
export function triggerDrumPad(target: DrumTarget, index: number, velocity: number, pitch = 60) {
  const { id, sourceId, sampleEnd, volumeDb, rack } = target;
  if (index < 0 || index >= rackPadCount(rack)) return;
  const sample = rack.samples?.[index];
  const pad = sample ?? rackSlice(rack, index, sampleEnd);
  const padSourceId = sample?.sourceId ?? sourceId;
  const audio = getDecodedAudio(padSourceId);
  if (!pad) return;
  if (!audio) {
    // Lazy source: decode, then trigger unless the press was already
    // released (gate/hold) in the meantime.
    if (!hasLazyAudioSource(padSourceId)) return;
    let cancelled = false;
    let release: (() => void) | undefined;
    void ensureAudioSource(padSourceId).then(() => {
      if (!cancelled) release = triggerDrumPad(target, index, velocity, pitch);
    }).catch(() => undefined);
    return () => { cancelled = true; release?.(); };
  }
  if (pad.start >= audio.duration) return;
  let banks = rackBanks.get(id);
  if (!banks) rackBanks.set(id, banks = new Map());
  if (pad.choke && padAudible(rack, index, sampleEnd)) {
    for (const [other, voice] of banks) {
      if (other !== index && (rack.samples?.[other] ?? rackSlice(rack, other, sampleEnd))?.choke === pad.choke) voice.bank.choke();
    }
  }
  const mode = padTriggerMode(rack, pad);
  let bank = banks.get(index)?.bank;
  if (!bank) {
    bank = createNoteVoiceBank(padSourceId, {
      rootNote: 60, polyphony: 1, loop: mode === "loop", ...(pad.envelope ?? defaultPadEnvelope),
      ...normalizeSampleFades(pad), tune: pad.tune, gateLength: pad.gateLength, tempoRate: rackTempoRate(rack),
      volumeDb: padAudible(rack, index, sampleEnd) ? volumeDb + pad.volumeDb : -160, sampleStart: pad.start,
      sampleEnd: Math.min(audio.duration, pad.end),
    }, id, () => notifyNoteActivity(id));
    banks.set(index, { sourceId: padSourceId, bank });
  }
  bank.output.gain.setTargetAtTime(padAudible(rack, index, sampleEnd) ? 10 ** ((volumeDb + pad.volumeDb) / 20) : 0,
    bank.output.context.currentTime, 0.004);
  bank.setTempoRate(rackTempoRate(rack));
  const voice = bank.noteOn(Math.max(0, Math.min(127, Math.round(pitch))), velocity);
  return mode === "trigger" ? undefined : voice.release;
}

// Mute: silence everything now — sample players and synced loops stop
// (not pause), pending/paused starts are dropped, note voices choke in
// ~5 ms instead of ringing through their release, drum racks stop, and
// delay/reverb/feedback tails inside effects are flushed. The caller
// also stops Pattern runs and clears held-note UI state.
export function stopAllAudioEngine() {
  for (const id of [...players.keys(), ...syncedLoops.keys()]) stopSoundThing(id);
  pendingStarts.clear();
  // Paused resumes are dropped; Playhead start points survive Mute.
  pausedOffsets.clear();
  for (const bank of noteBanks.keys()) bank.choke();
  for (const id of [...rackBanks.keys()]) stopDrumRack(id);
  flushEffectTails();
}

export function updateDrumRackMix({ id, rack, sampleEnd, volumeDb }: DrumTarget) {
  for (const [index, { bank }] of rackBanks.get(id) ?? []) {
    const pad = rack.samples?.[index] ?? rackSlice(rack, index, sampleEnd);
    const gain = pad && padAudible(rack, index, sampleEnd) ? 10 ** ((volumeDb + pad.volumeDb) / 20) : 0;
    bank.output.gain.setTargetAtTime(gain, bank.output.context.currentTime, 0.004);
    bank.setTempoRate(rackTempoRate(rack));
  }
}

export function stopDrumRack(id: string) {
  const banks = rackBanks.get(id);
  rackBanks.delete(id);
  if (banks) for (const { bank } of banks.values()) bank.dispose();
}

export async function registerAudioSource(sourceId: string, blob: Blob): Promise<DecodedSource> {
  const source = await prepareAudioSource(await blob.arrayBuffer());
  releaseAudioSources([sourceId]);
  retainAudioSource(sourceId, source);
  return { duration: source.duration, waveform: source.waveform };
}

function currentPosition(active: ActivePlayer, time = active.player.context.immediate()): number {
  // Anchor integration: drift changes the rate as it goes, so position
  // is folded into the anchor at every rate change.
  return playheadAt({ ...active.settings, playbackRate: active.settings.playbackRate * active.driftFactor },
    active.anchorOffset, Math.max(0, time - active.anchorTime));
}

export function getSoundThingPlayhead(soundThingId: string): number | null {
  const synced = syncedLoops.get(soundThingId)?.voice;
  if (synced) return Tone.immediate() < synced.startedAt && synced.fadeIn === 0 ? null : synced.getPosition();
  const active = players.get(soundThingId);
  return active ? currentPosition(active) : pausedOffsets.get(soundThingId) ?? startOffsets.get(soundThingId) ?? null;
}

/** Positions (seconds) of extra heads 2-4, for waveform markers. */
export function getSoundThingPlayheads(soundThingId: string): number[] {
  const now = Tone.immediate();
  const synced = syncedLoops.get(soundThingId);
  const heads = synced?.heads ?? players.get(soundThingId)?.heads ?? [];
  const duration = synced?.voice.audio.duration ?? players.get(soundThingId)?.buffer.duration ?? 0;
  return heads.map(({ head, startedAt, baseRate }) =>
    playheadPositionAt(head, duration, now - startedAt, baseRate));
}

/** Playhead knob: `position` seconds is where the sample starts,
 * inside the Start..End selection (Start/End only bound the selection
 * and loop). Turning it jumps running playback there, moves a paused
 * resume there, and Stop / natural end return to it for the next Play. */
export function seekSoundThing(soundThingId: string, position: number): void {
  startOffsets.set(soundThingId, position);
  const synced = syncedLoops.get(soundThingId);
  if (synced) {
    handoffSyncedLoop(soundThingId, synced, synced.voice.audio,
      { ...synced.voice.region }, synced.voice.tempo, () => position);
    return;
  }
  const active = players.get(soundThingId);
  if (active) {
    handoffPlayer(soundThingId, active, active.buffer, active.settings,
      active.loopBuffer ?? null, () => position);
    return;
  }
  if (pausedOffsets.has(soundThingId)) pausedOffsets.set(soundThingId, position);
}

export function getFreeLoopPlaybackRate(id: string): number | undefined {
  const active = players.get(id);
  if (active?.settings.loop) return active.settings.playbackRate;
}

function readLoopBeat(id: string, tempo: SampleTempo, now: number, at: number) {
  const { originalBpm } = tempo;
  const synced = syncedLoops.get(id)?.voice;
  if (synced) {
    if (synced.startedAt > now && !synced.fadeIn) return;
    return { beat: (synced.getPosition(at) - resolveBeatOrigin(tempo, synced.region)) * originalBpm / 60,
      bpm: synced.playbackRate * originalBpm };
  }
  const active = players.get(id);
  if (!active?.settings.loop || (active.startedAt > now && !active.player.fadeIn)) return;
  return { beat: (currentPosition(active, at) - resolveBeatOrigin(tempo, active.settings)) * originalBpm / 60,
    bpm: active.settings.playbackRate * originalBpm };
}

export function readBeatAlignment(targetId: string, targetTempo: SampleTempo, referenceId: string, referenceTempo: SampleTempo) {
  if (targetId === referenceId) return;
  const now = Tone.immediate();
  const at = now + trimLead;
  const target = readLoopBeat(targetId, targetTempo, now, at);
  const reference = readLoopBeat(referenceId, referenceTempo, now, at);
  if (target && reference && playbackBpmsMatch(target.bpm, reference.bpm)) {
    return alignBeatOffset(targetTempo.offsetBeats ?? 0, target.beat, reference.beat);
  }
}

function startSyncedLoop(soundThingId: string, audio: AudioBuffer, settings: SyncedLoop["region"], tempo: SampleTempo,
  repaired?: LoopBuffer | null, scheduled?: { time: number; beat: number; position?: number; fadeIn?: number }) {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  const voice = new SyncedLoop(context, audio, settings, tempo, tempoClock, context.currentTime + 0.02, repaired, scheduled);
  Tone.connect(voice.output, getCardInput(soundThingId, true));
  return voice;
}

let tempoRampTimer: number | undefined;
function applyTempoToSyncedLoops(now: number) {
  for (const [soundThingId, active] of syncedLoops) {
    const { voice } = active;
    if (now < voice.startedAt && voice.fadeIn === 0) {
      const scheduled = { time: tempoClock.timeAt(voice.startBeat), beat: voice.startBeat };
      voice.dispose();
      active.voice = startSyncedLoop(soundThingId, voice.audio, voice.region, voice.tempo, voice.repaired, scheduled);
    } else {
      voice.updateRate(Math.max(now, voice.startedAt));
    }
    for (const head of active.heads) {
      head.baseRate = voice.playbackRate;
      head.player.playbackRate = voice.playbackRate * head.head.speed;
    }
  }
}
/** Master tempo change. With `rampBars` > 0 the tempo glides to the
 * target over that many bars (meter-aware) with phase preserved:
 * synced loops bend with it, sequencers reading the live BPM follow,
 * and `onRamp` reports the current BPM until it lands. */
export function setMasterTempo(bpm: number, rampBars = 0, onRamp?: (bpm: number, done: boolean) => void) {
  const now = Tone.immediate();
  window.clearInterval(tempoRampTimer);
  tempoRampTimer = undefined;
  if (rampBars > 0 && tempoClock.bpmAt(now) !== bpm) {
    tempoClock.rampTo(bpm, rampBars * tempoClock.beatsPerBar, now);
    clickMonitor?.reschedule();
    tempoRampTimer = window.setInterval(() => {
      const at = Tone.immediate();
      const current = tempoClock.bpmAt(at);
      applyTempoToSyncedLoops(at);
      const done = Math.abs(current - bpm) < 0.01;
      onRamp?.(done ? bpm : current, done);
      if (done) { window.clearInterval(tempoRampTimer); tempoRampTimer = undefined; }
    }, 50);
    return;
  }
  if (tempoClock.bpm === bpm && !tempoClock.ramping) return;
  tempoClock.change(bpm, now);
  clickMonitor?.reschedule();
  applyTempoToSyncedLoops(now);
}
/** Project meter: bar launches, count-ins and click accents follow. */
export function setMasterMeter(signature: TimeSignature) {
  tempoClock.setMeter(normalizeTimeSignature(signature));
  clickMonitor?.reschedule();
}
export function masterMeter(): TimeSignature { return { ...tempoClock.meter }; }

/** Recording latency compensation (ms, persisted by the app):
 * positive = the input arrives late, so mic captures start that
 * much earlier and land on the grid. */
let recordingLatencyMs = 0;
export function setRecordingLatencyMs(ms: number) {
  recordingLatencyMs = Number.isFinite(ms) ? Math.max(-100, Math.min(500, ms)) : 0;
}
export function getRecordingLatencyMs() { return recordingLatencyMs; }
/** Browser-reported output latency, for the Settings readout. */
export function measuredOutputLatencyMs(): number {
  const context = Tone.getContext().rawContext as AudioContext;
  return Math.round(((context.outputLatency ?? 0) + (context.baseLatency ?? 0)) * 1000);
}

export function getModulationClock() {
  return tempoClock.anchor(Tone.immediate());
}


function reversedRegion(audio: AudioBuffer, start: number, end: number): AudioBuffer {
  const context = Tone.getContext().rawContext as BaseAudioContext;
  const from = Math.floor(start * audio.sampleRate);
  const frames = Math.max(1, Math.floor((end - start) * audio.sampleRate));
  const reversed = context.createBuffer(audio.numberOfChannels, frames, audio.sampleRate);
  for (let channel = 0; channel < audio.numberOfChannels; channel += 1) {
    const source = audio.getChannelData(channel);
    const target = reversed.getChannelData(channel);
    for (let i = 0; i < frames; i += 1) target[i] = source[from + frames - 1 - i] ?? 0;
  }
  return reversed;
}

/** Extra heads loop their own region through their own panner into the
 * same card input, so wires/effects/mute treat the card as one. */
function startHeadVoices(id: string, audio: AudioBuffer, settings: PlaybackSettings,
  baseRate: number, startTime: number, fadeIn = 0): HeadVoice[] {
  return (settings.playheads ?? []).map((storedHead) => {
    const head = settings.reversePlayback
      ? { ...storedHead, direction: (storedHead.direction === 1 ? -1 : 1) as 1 | -1 } : storedHead;
    const start = head.start * audio.duration;
    const end = head.end * audio.duration;
    const player = head.direction === -1
      ? new Tone.Player({ url: reversedRegion(audio, start, end) })
      : new Tone.Player({ url: new Tone.ToneAudioBuffer(audio) });
    const panner = new Tone.Panner(head.pan / 100);
    // Per-head pitch shifts without changing speed (granular taps).
    const context = Tone.getContext().rawContext as BaseAudioContext;
    const pitch = head.pitch ? createSamplePitch(context,
      (player as unknown as { output: AudioNode }).output ?? (player as unknown as AudioNode),
      (panner as unknown as { input: AudioNode }).input ?? (panner as unknown as AudioNode),
      head.pitch) : undefined;
    if (!pitch) player.connect(panner);
    Tone.connect(panner, getCardInput(id, true));
    player.loop = true;
    // Granular hold freezes a short grain around the phase.
    const phaseAt = start + (head.phase ?? 0) * (end - start);
    const holdStart = Math.max(head.direction === 1 ? start : 0, (head.direction === 1 ? phaseAt : (head.phase ?? 0) * (end - start)) - 0.04);
    const holdEnd = holdStart + 0.08;
    if (head.hold) player.setLoopPoints(holdStart, Math.min(head.direction === 1 ? end : end - start, holdEnd));
    else if (head.direction === 1) player.setLoopPoints(start, end);
    player.playbackRate = baseRate * head.speed;
    // Speed envelope: ramp speed -> speedEnd over each cycle.
    let speedTimer: number | undefined;
    if (head.speedEnd !== undefined && !head.hold) {
      const cycleSeconds = (end - start) / Math.max(0.01, baseRate * head.speed);
      // Tone.Player playbackRate is a plain number; step it along the
      // envelope by cycle phase.
      const ramp = () => {
        const elapsed = Tone.now() - startTime;
        if (elapsed < 0) return;
        const phase = (elapsed % cycleSeconds) / cycleSeconds;
        try {
          player.playbackRate = baseRate * (head.speed + (head.speedEnd! - head.speed) * phase);
        } catch { /* player stopping */ }
      };
      speedTimer = window.setInterval(ramp, 50);
    }
    // Each extra head sits a little under head 1 so adding heads
    // thickens instead of jumping in level.
    player.volume.value = fadeIn > 0 ? -Infinity : settings.volumeDb - 3;
    if (fadeIn > 0) player.volume.linearRampToValueAtTime(settings.volumeDb - 3, startTime + fadeIn);
    player.start(startTime, head.hold ? holdStart
      : head.direction === 1 ? start + (head.phase ?? 0) * (end - start) : (head.phase ?? 0) * (end - start));
    return { player, panner, head, startedAt: startTime, baseRate, pitch, speedTimer };
  });
}

function stopHeadVoices(heads: HeadVoice[], at?: number) {
  for (const { player, panner, pitch, speedTimer } of heads) {
    if (speedTimer !== undefined) window.clearInterval(speedTimer);
    const dispose = () => { pitch?.dispose(); player.dispose(); panner.dispose(); };
    player.onstop = () => { if (!player.context.isOffline) dispose(); };
    try { player.stop(at); } catch { /* already stopped */ }
    if (at === undefined && !player.context.isOffline) dispose();
  }
}

function createActivePlayer(
  soundThingId: string,
  buffer: Tone.ToneAudioBuffer,
  settings: PlaybackSettings,
  requestedOffset: number | undefined,
  onStop?: () => void,
  existingLoopBuffer?: LoopBuffer | null,
  handoff?: { time: number; fadeIn: number },
): ActivePlayer {
  const plan = planPlayback(settings, requestedOffset);
  const loopBuffer = existingLoopBuffer === undefined
    ? prepareLoopBuffer(buffer.get()!, settings.sampleStart, settings.sampleEnd, settings)
    : existingLoopBuffer ?? undefined;
  const sourceOffset = loopBuffer?.sourceOffset ?? 0;
  const player = new Tone.Player({ url: loopBuffer?.audio ?? buffer, fadeIn: handoff?.fadeIn ?? 0 });
  Tone.connect(player, getCardInput(soundThingId, true));
  const initialDrift = settings.loop ? (driftFactors.get(soundThingId) ?? 1) : 1;
  player.playbackRate = settings.playbackRate * initialDrift;
  player.volume.value = settings.volumeDb;
  player.loop = settings.loop;
  // Region times sit on the decoded buffer's frame grid only after
  // decode; before that they can land a hair below the loop buffer's
  // first frame, and Tone rejects a negative loop/start offset
  // ("Value must be within [0, 2.07], got: -2.9e-8" on 44.1kHz CI).
  const playableDuration = (loopBuffer?.audio ?? buffer.get()!).duration;
  const clampOffset = (time: number) => Math.min(playableDuration, Math.max(0, time - sourceOffset));
  player.setLoopPoints(clampOffset(settings.sampleStart), clampOffset(settings.sampleEnd));

  const active: ActivePlayer = {
    heads: startHeadVoices(soundThingId, buffer.get()!, settings, settings.playbackRate * initialDrift, handoff?.time ?? Tone.now(), handoff?.fadeIn ?? 0),
    player,
    buffer,
    startedAt: handoff?.time ?? Tone.now(),
    startOffset: plan.offset,
    driftFactor: initialDrift,
    anchorTime: handoff?.time ?? Tone.now(),
    anchorOffset: plan.offset,
    settings,
    loopBuffer,
    onStop,
  };

  player.onstop = () => {
    if (players.get(soundThingId)?.player !== player) return;
    players.delete(soundThingId);
    stopHeadVoices(active.heads);
    restoreStartOffset(soundThingId);
    // Tone advances its offline clock before rendering samples; disconnecting here would erase the render.
    if (!player.context.isOffline) player.dispose();
    onStop?.();
  };

  players.set(soundThingId, active);
  // Reversed buffer position mirrors the source offset inside the region.
  const startBufferOffset = settings.reversePlayback
    ? Math.min(playableDuration, Math.max(0, settings.sampleEnd - plan.offset))
    : clampOffset(plan.offset);
  player.start(active.startedAt, startBufferOffset, plan.sourceDuration);
  return active;
}

function handoffPlayer(id: string, active: ActivePlayer, buffer: Tone.ToneAudioBuffer, settings: PlaybackSettings,
  loopBuffer?: LoopBuffer | null, adjustPosition?: (position: number) => number, earliest?: number) {
  const now = active.player.context.immediate();
  const pending = now < active.startedAt;
  const naturalEnd = active.settings.loop ? Infinity
    : active.startedAt + (active.settings.sampleEnd - active.startOffset) / active.settings.playbackRate;
  if (now >= naturalEnd) return;
  const time = pending ? active.startedAt : Math.min(earliest ?? now + trimLead, Math.max(now, naturalEnd - trimFade));
  const fadeIn = pending ? active.player.toSeconds(active.player.fadeIn) : Math.max(0, Math.min(trimFade, naturalEnd - time));
  const position = currentPosition(active, time);
  createActivePlayer(id, buffer, settings, adjustPosition?.(position) ?? position, active.onStop, loopBuffer, { time, fadeIn });
  stopHeadVoices(active.heads, time);
  const { player, settings: previous } = active;
  if (pending) {
    player.onstop = () => undefined;
    player.dispose();
    return;
  }
  player.onstop = () => { if (!player.context.isOffline) player.dispose(); };
  if (fadeIn > 0) {
    player.volume.setValueAtTime(previous.volumeDb, time);
    player.volume.linearRampToValueAtTime(-Infinity, time + fadeIn);
  }
  if (time + fadeIn < naturalEnd) player.stop(time + fadeIn);
}

function handoffSyncedLoop(id: string, active: { voice: SyncedLoop }, audio: AudioBuffer, region: SyncedLoop["region"],
  tempo = active.voice.tempo, adjustPosition?: (position: number) => number) {
  const old = active.voice;
  const repaired = audio === old.audio && !playbackAudioChanged(old.region, region) ? old.repaired ?? null : undefined;
  const now = Tone.immediate();
  const pending = now < old.startedAt;
  const time = pending ? old.startedAt : now + trimLead;
  const beat = pending ? old.startBeat : tempoClock.beatAt(time);
  const oldPosition = old.getPosition(time);
  const position = pending && old.fadeIn === 0 ? undefined
    : planPlayback({ ...region, loop: true }, adjustPosition?.(oldPosition) ?? oldPosition).offset;
  const fadeIn = pending ? old.fadeIn : trimFade;
  const entry = syncedLoops.get(id);
  if (entry) {
    stopHeadVoices(entry.heads, time);
    entry.heads = startHeadVoices(id, audio, region as PlaybackSettings,
      tempoClock.bpmAt(time) / tempo.originalBpm, time);
  }
  active.voice = startSyncedLoop(id, audio, region, tempo, repaired, { time, beat, position, fadeIn });
  if (pending) old.dispose();
  else old.fadeOut(time, trimFade);
}

function shiftedLoopPosition(region: Pick<PlaybackSettings, "sampleStart" | "sampleEnd">, position: number, bpm: number, offset: number) {
  const beats = (position - region.sampleStart) * bpm / 60 - offset;
  return region.sampleStart + beatOffset(beats, bpm, region.sampleEnd - region.sampleStart);
}

export function synchronizeLinkedLoop(id: string, tempo: SampleTempo, referenceId: string, referenceTempo: SampleTempo): number | undefined {
  const follower = players.get(id);
  const reference = syncedLoops.get(referenceId)?.voice ?? players.get(referenceId);
  if (!follower?.settings.loop || !reference || id === referenceId) return;
  const now = Tone.immediate();
  const referenceFade = reference instanceof SyncedLoop ? reference.fadeIn : reference.player.fadeIn;
  const readyAt = Math.max(referenceFade ? now : reference.startedAt, follower.player.fadeIn ? now : follower.startedAt);
  if (readyAt > now) return readyAt - now;

  const at = Math.max(now + trimLead, follower.startedAt, reference.startedAt);
  const beat = readLoopBeat(referenceId, referenceTempo, now, at);
  if (!beat) return;
  const playbackRate = beat.bpm / tempo.originalBpm;
  if (playbackRate < minPlaybackRate || playbackRate > maxPlaybackRate) return;
  const { settings } = follower;
  const bpm = tempo.originalBpm;
  const current = (currentPosition(follower, at) - resolveBeatOrigin(tempo, settings)) * bpm / 60;
  const shift = alignBeatOffset(0, current + (tempo.offsetBeats ?? 0), beat.beat);
  if (playbackRate === settings.playbackRate && Math.abs(shift) < 0.001) return;
  handoffPlayer(id, follower, follower.buffer, { ...settings, playbackRate }, follower.loopBuffer ?? null,
    (position) => shiftedLoopPosition(settings, position, bpm, shift), at);
}

export function updateSoundThingBeatTiming(id: string, settings: PlaybackSettings, previous: SampleTempo | undefined, tempo: SampleTempo) {
  const offsetChange = (tempo.offsetBeats ?? 0) - (previous?.offsetBeats ?? 0);
  const originChanged = previous?.beatOrigin !== tempo.beatOrigin;
  if ((!offsetChange && !originChanged) || !settings.loop) return;
  const pending = pendingStarts.get(id);
  if (pending) pending.tempo = tempo;

  const synced = syncedLoops.get(id);
  const playing = players.get(id);
  const region = synced?.voice.region ?? playing?.settings ?? settings;
  const originShift = synced ? (resolveBeatOrigin(previous, region) - resolveBeatOrigin(tempo, region)) * tempo.originalBpm / 60 : 0;
  const difference = offsetChange + originShift;
  const shift = (position: number) => shiftedLoopPosition(region, position, tempo.originalBpm, difference);
  if (synced) {
    handoffSyncedLoop(id, synced, synced.voice.audio, { ...region }, tempo, difference ? shift : undefined);
  } else if (!difference) {
    return;
  } else if (playing?.settings.loop) {
    handoffPlayer(id, playing, playing.buffer, playing.settings, playing.loopBuffer ?? null, shift);
  } else {
    const paused = pausedOffsets.get(id);
    if (paused !== undefined) pausedOffsets.set(id, shift(paused));
    const start = startOffsets.get(id);
    if (start !== undefined) startOffsets.set(id, shift(start));
  }
}

export function swapLoopAudio(id: string, sourceId: string, settings: PlaybackSettings) {
  const buffer = buffers.get(sourceId);
  const active = players.get(id);
  const synced = syncedLoops.get(id);
  if (!buffer || !settings.loop || (!synced && !active?.settings.loop)) return false;
  const region = normalizePlaybackSettings(settings, buffer.duration);
  if (synced) handoffSyncedLoop(id, synced, buffer.get()!, region);
  else handoffPlayer(id, active!, buffer, region);
  return true;
}

export async function playSoundThing(
  soundThingId: string,
  sourceId: string,
  settings: PlaybackSettings,
  onStop?: () => void,
  tempo?: SampleTempo,
  startAt?: { offset?: number; fadeIn?: number },
): Promise<boolean> {
  const start = { settings, tempo };
  pendingStarts.set(soundThingId, start);
  try {
    // First play of a lazily-restored source decodes it here, so Play never
    // finds a silent/missing buffer; later plays hit the decoded cache.
    await Promise.all([resumeAudioEngine(), ensureAudioSource(sourceId)]);
    if (pendingStarts.get(soundThingId) !== start) return false;
  } finally {
    if (pendingStarts.get(soundThingId) === start) pendingStarts.delete(soundThingId);
  }

  const buffer = buffers.get(sourceId);
  if (!buffer) throw new Error("This sound thing's audio source is not loaded.");
  const config = normalizePlaybackSettings(start.settings, buffer.duration);
  const offset = pausedOffsets.get(soundThingId) ?? startOffsets.get(soundThingId) ?? config.playheadStart;
  const activeTempo = start.tempo;
  stopSoundThing(soundThingId);

  if (config.loop && activeTempo?.sync === "repitch") {
    const now = Tone.now() + 0.02;
    // A playhead/pause offset still launches quantized to the beat/bar;
    // only an explicit startAt (print/rewrite capture) is immediate.
    const launch = startAt ? undefined : tempoClock.launch(now, activeTempo.quantize);
    const voice = startSyncedLoop(soundThingId, buffer.get()!, config, activeTempo, undefined,
      startAt
        ? { time: now, beat: tempoClock.beatAt(now), position: startAt.offset, fadeIn: startAt.fadeIn }
        : offset !== undefined && launch
          ? { time: launch.time, beat: launch.beat, position: offset }
          : undefined);
    const heads = startHeadVoices(soundThingId, buffer.get()!, config, voice.playbackRate, voice.startedAt, startAt?.fadeIn ?? 0);
    syncedLoops.set(soundThingId, { voice, heads, onStop });
    return true;
  }

  const initialOffset = config.loop && activeTempo?.offsetBeats
    ? shiftedLoopPosition(config, config.sampleStart, activeTempo.originalBpm, activeTempo.offsetBeats) : undefined;
  createActivePlayer(soundThingId, buffer, config, startAt?.offset ?? offset ?? initialOffset, onStop, undefined,
    startAt?.fadeIn ? { time: Tone.now(), fadeIn: startAt.fadeIn } : undefined);
  return true;
}

export function pauseSoundThing(soundThingId: string): boolean {
  pendingStarts.delete(soundThingId);
  const synced = syncedLoops.get(soundThingId)?.voice;
  if (synced) {
    const position = synced.getPosition();
    stopSoundThing(soundThingId);
    pausedOffsets.set(soundThingId, position);
    return true;
  }
  const active = players.get(soundThingId);
  if (!active) return false;

  const offset = currentPosition(active);
  players.delete(soundThingId);
  stopHeadVoices(active.heads);
  active.player.onstop = () => undefined;
  active.player.stop();
  active.player.dispose();

  if (active.settings.loop || offset < active.settings.sampleEnd) {
    pausedOffsets.set(soundThingId, offset);
    return true;
  }
  pausedOffsets.delete(soundThingId);
  active.onStop?.();
  return false;
}

export function stopSoundThing(soundThingId: string): void {
  pendingStarts.delete(soundThingId);
  const synced = syncedLoops.get(soundThingId);
  if (synced) {
    syncedLoops.delete(soundThingId);
    stopHeadVoices(synced.heads);
    synced.voice.dispose();
  }
  const active = players.get(soundThingId);
  restoreStartOffset(soundThingId);
  if (!active) return;
  players.delete(soundThingId);
  stopHeadVoices(active.heads);
  active.player.onstop = () => undefined;
  active.player.stop();
  active.player.dispose();
}

/** Scene variation crossfade: ramp a loop out over `seconds`, then stop
 * it. The card is already marked stopped by the caller; a later Play
 * starts a fresh voice because the maps are cleared here. */
export function fadeOutSoundThing(soundThingId: string, seconds: number): void {
  pendingStarts.delete(soundThingId);
  restoreStartOffset(soundThingId);
  const now = Tone.now();
  const fadeHeads = (heads: HeadVoice[]) => {
    for (const { player } of heads) {
      player.volume.cancelScheduledValues(now);
      player.volume.linearRampToValueAtTime(-Infinity, now + seconds);
    }
    stopHeadVoices(heads, now + seconds);
  };
  const synced = syncedLoops.get(soundThingId);
  if (synced) {
    syncedLoops.delete(soundThingId);
    fadeHeads(synced.heads);
    synced.voice.fadeOut(now, seconds);
  }
  const active = players.get(soundThingId);
  if (!active) return;
  players.delete(soundThingId);
  fadeHeads(active.heads);
  const { player } = active;
  player.onstop = () => { if (!player.context.isOffline) player.dispose(); };
  player.volume.cancelScheduledValues(now);
  player.volume.setValueAtTime(active.settings.volumeDb, now);
  player.volume.linearRampToValueAtTime(-Infinity, now + seconds);
  try { player.stop(now + seconds); } catch { /* already stopped */ }
}

function playbackAudioChanged(previous: SyncedLoop["region"], next: SyncedLoop["region"]) {
  return !sameSectionAutomation(previous.sectionAutomation, next.sectionAutomation)
    || previous.sampleStart !== next.sampleStart || previous.sampleEnd !== next.sampleEnd
    || previous.fadeIn !== next.fadeIn || previous.fadeOut !== next.fadeOut
    || previous.fadeInCurve !== next.fadeInCurve || previous.fadeOutCurve !== next.fadeOutCurve
    || previous.loopCrossfadeMs !== next.loopCrossfadeMs
    || previous.reversePlayback !== next.reversePlayback
    || !sameSpectralEdits(previous.spectralEdits, next.spectralEdits);
}

export function updateSoundThingSettings(
  soundThingId: string,
  settings: Partial<PlaybackSettings>,
): void {
  const pending = pendingStarts.get(soundThingId);
  if (pending) pending.settings = { ...pending.settings, ...settings };
  const synced = syncedLoops.get(soundThingId);
  if (synced) {
    const old = synced.voice;
    if ("playheads" in settings && !samePlayheads(settings.playheads, (old.region as PlaybackSettings).playheads)) {
      const region = normalizePlaybackSettings({ ...old.region, ...settings }, old.audio.duration);
      (old.region as PlaybackSettings).playheads = region.playheads;
      stopHeadVoices(synced.heads);
      synced.heads = startHeadVoices(soundThingId, old.audio, region, old.playbackRate, Tone.now());
      if (Object.keys(settings).length === 1) return;
    }
    const region = normalizePlaybackSettings({ ...old.region, ...settings }, old.audio.duration);
    if (settings.loop === false) {
      stopSoundThing(soundThingId);
      synced.onStop?.();
    } else if (playbackAudioChanged(old.region, region)) {
      handoffSyncedLoop(soundThingId, synced, old.audio, region);
    } else if (settings.volumeDb !== undefined) {
      old.setVolume(settings.volumeDb);
    }
    return;
  }
  const active = players.get(soundThingId);
  if (!active) return;
  if ("playheads" in settings && !samePlayheads(settings.playheads, active.settings.playheads)
    && Object.keys(settings).length === 1) {
    active.settings = normalizePlaybackSettings({ ...active.settings, ...settings }, active.buffer.duration);
    stopHeadVoices(active.heads);
    active.heads = startHeadVoices(soundThingId, active.buffer.get()!, active.settings,
      active.settings.playbackRate, Tone.now());
    return;
  }

  const nextSettings = normalizePlaybackSettings(
    { ...active.settings, ...settings },
    active.buffer.duration,
  );
  if (playbackAudioChanged(active.settings, nextSettings)) {
    handoffPlayer(soundThingId, active, active.buffer, nextSettings);
    return;
  }
  if (active.settings.loop && nextSettings.loop && nextSettings.playbackRate !== active.settings.playbackRate) {
    handoffPlayer(soundThingId, active, active.buffer, nextSettings, active.loopBuffer ?? null);
    return;
  }
  const restartRequired =
    nextSettings.playbackRate !== active.settings.playbackRate ||
    nextSettings.loop !== active.settings.loop;

  if (restartRequired) {
    const position = currentPosition(active);
    stopSoundThing(soundThingId);
    if (!nextSettings.loop && position >= nextSettings.sampleEnd) {
      active.onStop?.();
      return;
    }
    const prepared = nextSettings.loop === active.settings.loop ? active.loopBuffer ?? null : undefined;
    createActivePlayer(soundThingId, active.buffer, nextSettings, position, active.onStop, prepared);
    return;
  }

  active.settings = nextSettings;
  active.player.volume.value = nextSettings.volumeDb;
  for (const head of active.heads) head.player.volume.value = nextSettings.volumeDb - 3;
}

export function disposeAudioEngine(masterBpm = defaultBpm): void {
  clickMonitor?.dispose();
  clickMonitor = undefined;
  for (const id of rackBanks.keys()) stopDrumRack(id);
  pendingStarts.clear();
  for (const id of [...players.keys()]) stopSoundThing(id);
  for (const id of syncedLoops.keys()) stopSoundThing(id);
  resetCardMixer();
  window.clearInterval(tempoRampTimer); tempoRampTimer = undefined; tempoClock = new TempoClock(masterBpm);
  releaseAudioSources([...buffers.keys(), ...lazySources.keys()]);
  pausedOffsets.clear();
  startOffsets.clear();
}

export function inspectAudioEngine() {
  return {
    sources: [...buffers.keys()],
    lazySources: [...lazySources.keys()].filter((id) => !buffers.has(id)),
    playing: [...players].map(([id, active]) => ({
      id,
      position: currentPosition(active),
      settings: { ...active.settings },
    })),
    paused: [...pausedOffsets].map(([id, position]) => ({ id, position })),
    synced: [...syncedLoops].map(([id, { voice }]) => ({ id, rate: voice.playbackRate, startedAt: voice.startedAt })),
    drift: Object.fromEntries(driftFactors),
    noteVoices: [...noteBanks.keys()].reduce((count, bank) => count + bank.activeVoiceCount, 0),
  };
}
