import { readScenes, type Scene } from "../audio/scenes";
import { strFromU8, strToU8, unzip, zipSync, type Zippable } from "fflate";
import { instrumentRanges, maxTransposeSemitones, validGateLength } from "../audio/instrumentSettings";
import { defaultBpm, defaultTimeSignature, isBeatOffset, isBeatOrigin, isBpm, isLinkRatio, isTimeSignature, normalizeTimeSignature, type TimeSignature } from "../audio/tempo";
import { isDrumSlice, isPadSample, maxDrumPads, validPadVoiceSettings } from "../audio/drumRack";
import { validLoopCrossfade, validSampleFades } from "../audio/playback";
import { validPlayheads } from "../audio/playheads";
import { referencedSourceIds } from "./sourceReferences";
import { isAudioRegion, maxParts } from "../audio/sampleEditing";
import { isOverdubMode, isOverdubSource, isOverdubVersion, maxOverdubs } from "../audio/overdub";
import { isLoopMidiBindings, loopMidiActions, midiTriggerKey, recordMidiActions } from "../audio/loopMidi";
import { isBlankLoopSettings } from "../audio/loopRecordingSettings";
import { validateRouting, type RoutingGraph } from "../audio/routing";
import { isCardColor, normalizeColorGroups, validCardMix, validBookmarks, validSamplePitch, validStereoWidth, type ColorGroups } from "../audio/cardPresentation";
import { validateChainGraph } from "../audio/chainGraph";
import { isPatternSettings } from "../audio/patternCard";
import { routingEffects } from "../audio/routing";
import { defaultMasterLimiter, isMasterLimiterSettings, type MasterLimiterSettings } from "../audio/dynamics";
import {
  normalizeStoredSoundThing,
  type AudioSourceRecord,
  type StoredSoundThing,
} from "./workspace";
import { isCreationState } from "../audio/creationState";
import { isLiveInputSettings } from "../audio/liveInput";
import { defaultMasterEq, isEqSettings, masterEqIsDefault, type EqSettings } from "../audio/eq";
import { isRackSequence, isSequencerSettings } from "../audio/sequencer";
import { normalizeImageSound } from "../audio/imageSound";
import { isDeviceSettings, validateDeviceTree } from "../audio/device";
import { parsePortableTheme, type PortableTheme } from "../themes";
import { validMorph } from "../audio/morph";
import { validMacroXy } from "../audio/macroXy";
import { validSectionAutomation } from "../audio/sectionAutomation";
import { validSpectralEdits } from "../audio/spectralEdit";
import { validLinkedTransform } from "../audio/linkedTransform";
import { validMultisampleZones } from "../audio/multisample";
import { validLoopDrift } from "../audio/drift";
import { normalizePerformWidgets, validPerformWidgets, type PerformWidget } from "../performWidgets";

const PROJECT_FORMAT = "soundthing-project";

function hasAudioSignature(bytes: Uint8Array) {
  const text = (offset: number, length: number) =>
    String.fromCharCode(...bytes.subarray(offset, offset + length));
  if (bytes.length < 12) return false;
  return (text(0, 4) === "RIFF" && text(8, 4) === "WAVE")
    || (text(0, 4) === "FORM" && ["AIFF", "AIFC"].includes(text(8, 4)))
    || text(0, 4) === "OggS" || text(0, 4) === "fLaC" || text(4, 4) === "ftyp"
    || text(0, 3) === "ID3"
    || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
    || (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3);
}
// One current format. The writer always emits it; the loader accepts
// 1..CURRENT and validates shapes/values only (no per-version feature
// gating). Bump only when a field's meaning changes, not for features.
export const CURRENT_PROJECT_VERSION = 106;
const MANIFEST_PATH = "manifest.json";

type ProjectAudioSource = Omit<AudioSourceRecord, "blob" | "contentHash"> & {
  archivePath: string;
};

type ProjectManifest = {
  format: typeof PROJECT_FORMAT;
  version: number;
  createdAt: string;
  soundThings: StoredSoundThing[];
  audioSources: ProjectAudioSource[];
  masterBpm?: number;
  timeSignature?: TimeSignature;
  masterLimiter?: MasterLimiterSettings;
  masterEq?: EqSettings;
  routing?: RoutingGraph;
  colorGroups?: ColorGroups;
  scenes?: Scene[];
  performWidgets?: PerformWidget[];
  // Advisory appearance snapshot; a malformed theme is dropped on load.
  theme?: PortableTheme;
};

export type ImportedProject = {
  soundThings: StoredSoundThing[];
  audioSources: AudioSourceRecord[];
  masterBpm?: number;
  timeSignature?: TimeSignature;
  masterLimiter?: MasterLimiterSettings;
  masterEq?: EqSettings;
  routing?: RoutingGraph;
  colorGroups?: ColorGroups;
  scenes?: Scene[];
  performWidgets?: PerformWidget[];
  theme?: PortableTheme;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateSoundThings(value: unknown): StoredSoundThing[] {
  if (!Array.isArray(value)) throw new Error("The project manifest has no valid sound-thing list.");

  return value.map((item, index) => {
    if (!isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.sourceId !== "string" ||
      typeof item.sourceName !== "string" ||
      typeof item.duration !== "number" ||
      !Number.isFinite(item.duration) ||
      !Array.isArray(item.waveform) ||
      !isRecord(item.position) ||
      typeof item.position.x !== "number" ||
      typeof item.position.y !== "number" ||
      typeof item.playbackRate !== "number" ||
      typeof item.volumeDb !== "number" ||
      typeof item.loop !== "boolean" ||
      !item.waveform.every((point) => typeof point === "number" && Number.isFinite(point)) ||
      ["sampleStart", "sampleEnd", "loopStart", "loopEnd"].some(
        (key) => item[key] !== undefined && (typeof item[key] !== "number" || !Number.isFinite(item[key])),
      )) {
      throw new Error(`Sound thing ${index + 1} in this project is invalid.`);
    }

    if ((item.color !== undefined && !isCardColor(item.color)) || !validCardMix(item)) {
      throw new Error(`Sound thing ${index + 1} has invalid card mix or color settings.`);
    }
    if (item.bookmarks !== undefined && !validBookmarks(item.bookmarks)) {
      throw new Error("Invalid knob bookmarks.");
    }
    if (item.morph !== undefined && !validMorph(item.morph)) {
      throw new Error("Invalid preset morph settings.");
    }
    if (item.xyMode !== undefined && item.xyMode !== "morph" && item.xyMode !== "macro") throw new Error("Invalid XY control mode.");
    if (item.macroXy !== undefined && !validMacroXy(item.macroXy)) {
      throw new Error("Invalid macro XY settings.");
    }
    // Merged sound card is the only playable audio mode; modeless cards
    // from the earliest files read as sound cards too.
    const mode = item.mode === undefined ? "sound" : item.mode;
    if (mode !== "sound" && mode !== "drumRack" && mode !== "empty"
      && mode !== "pattern" && mode !== "sequencer" && mode !== "device") {
      throw new Error(`Sound thing ${index + 1} uses an unsupported mode.`);
    }
    if ((mode === "empty" || mode === "pattern" || mode === "sequencer" || mode === "device") !== (item.sourceId === "")) {
      throw new Error(`Sound thing ${index + 1} has an invalid source.`);
    }
    const sound = mode === "sound";
    const pattern = mode === "pattern" ? item.pattern : undefined;
    const sequencer = mode === "sequencer" ? item.sequencer : undefined;
    const rack = mode === "drumRack" ? item.rack : undefined;
    const instrument = sound ? item.instrument : undefined;
    const tempo = sound ? item.tempo : undefined;
    if (item.instrument !== undefined && !sound) {
      throw new Error(`Sound thing ${index + 1} has instrument settings but is not a sound card.`);
    }
    if (mode === "pattern" && !isPatternSettings(pattern)) {
      throw new Error(`Sound thing ${index + 1} has invalid pattern entries.`);
    }
    if (item.pattern !== undefined && mode !== "pattern") {
      throw new Error(`Sound thing ${index + 1} has pattern entries but is not a pattern card.`);
    }
    if (mode === "sequencer" && !isSequencerSettings(sequencer)) {
      throw new Error(`Sound thing ${index + 1} has invalid sequencer rows.`);
    }
    if (item.sequencer !== undefined && mode !== "sequencer") {
      throw new Error(`Sound thing ${index + 1} has sequencer rows but is not a sequencer card.`);
    }
    if (item.ownSequence !== undefined && (!sound || !isSequencerSettings(item.ownSequence)
      || item.ownSequence.rows.some((row) => row.cardId !== item.id))) {
      throw new Error(`Sound thing ${index + 1} has an invalid embedded sequence.`);
    }
    if (item.linkedTransform !== undefined && (!sound || !validLinkedTransform(item.linkedTransform)
      || item.linkedTransform.sourceCardId === item.id)) {
      throw new Error(`Sound thing ${index + 1} has an invalid linked transform.`);
    }
    if (mode === "device" && !isDeviceSettings(item.device)) {
      throw new Error(`Sound thing ${index + 1} has invalid device settings.`);
    }
    if (item.device !== undefined && mode !== "device") {
      throw new Error(`Sound thing ${index + 1} has device settings but is not a device card.`);
    }
    if (item.deviceParentId !== undefined && (typeof item.deviceParentId !== "string" || !item.deviceParentId)) {
      throw new Error(`Sound thing ${index + 1} has an invalid parent device.`);
    }
    if (item.parts !== undefined && (!sound
      || !Array.isArray(item.parts) || item.parts.length > maxParts || !item.parts.every(isAudioRegion))) {
      throw new Error(`Sound thing ${index + 1} has invalid combined regions.`);
    }
    if (item.overdubs !== undefined && (!sound
      || !Array.isArray(item.overdubs) || item.overdubs.length > maxOverdubs || !item.overdubs.every(isOverdubVersion))) {
      throw new Error(`Sound thing ${index + 1} has invalid overdub history.`);
    }
    if (item.samplePitch !== undefined && (!(sound || mode === "empty") || !validSamplePitch(item.samplePitch))) {
      throw new Error("Invalid sample pitch settings.");
    }
    if (item.width !== undefined && (mode === "pattern" || mode === "sequencer" || mode === "device" || !validStereoWidth(item.width))) {
      throw new Error("This project contains invalid stereo width settings.");
    }
    if (item.loopCrossfadeMs !== undefined && (!sound || !validLoopCrossfade(item.loopCrossfadeMs))) {
      throw new Error("This project contains an invalid loop crossfade.");
    }
    if (item.playheads !== undefined && (!sound || !validPlayheads(item.playheads))) {
      throw new Error("Invalid multi-playhead settings.");
    }
    if (item.sectionAutomation !== undefined && (!sound || !validSectionAutomation(item.sectionAutomation))) {
      throw new Error("Invalid section automation settings.");
    }
    if (item.playheadStart !== undefined && (!sound
      || typeof item.playheadStart !== "number" || !Number.isFinite(item.playheadStart)
      || item.playheadStart < 0 || item.playheadStart > item.duration)) {
      throw new Error("Invalid saved playhead start.");
    }
    if (item.reversePlayback !== undefined && (!sound || item.reversePlayback !== true)) {
      throw new Error("Invalid reverse playback setting.");
    }
    if (item.spectralEdits !== undefined && (!sound || !validSpectralEdits(item.spectralEdits))) {
      throw new Error("Invalid spectral edits.");
    }
    const hasFades = item.fadeIn !== undefined || item.fadeOut !== undefined
      || item.fadeInCurve !== undefined || item.fadeOutCurve !== undefined;
    if (hasFades && (!sound || !validSampleFades(item))) {
      throw new Error(`Sound thing ${index + 1} has invalid sample fades.`);
    }
    const midiRecord = mode === "empty";
    if (item.midiBindings !== undefined && ((!sound && !midiRecord)
      || !isLoopMidiBindings(item.midiBindings, midiRecord ? recordMidiActions : loopMidiActions))) {
      throw new Error(`Sound thing ${index + 1} has invalid loop controls.`);
    }
    if (item.overdubSource !== undefined && (!sound || !isOverdubSource(item.overdubSource))) {
      throw new Error(`Sound thing ${index + 1} has invalid loop controls.`);
    }
    if (item.overdubMode !== undefined && (!sound || !isOverdubMode(item.overdubMode))) {
      throw new Error("Invalid overdub layer mode.");
    }
    if (item.loopRecording !== undefined && (!midiRecord || !isBlankLoopSettings(item.loopRecording))) {
      throw new Error(`Sound thing ${index + 1} has invalid loop recording settings.`);
    }
    if (item.creation !== undefined && (mode !== "empty" || !isCreationState(item.creation))) {
      throw new Error(`Sound thing ${index + 1} has invalid un-made creation state.`);
    }
    if (item.multisample !== undefined && (!sound || !validMultisampleZones(item.multisample))) {
      throw new Error(`Sound thing ${index + 1} has invalid multisample zones.`);
    }
    if (item.drift !== undefined && (!sound || !validLoopDrift(item.drift))) {
      throw new Error(`Sound thing ${index + 1} has invalid loop drift settings.`);
    }
    if (item.live !== undefined && (!(sound || mode === "empty") || !isLiveInputSettings(item.live))) {
      throw new Error(`Sound thing ${index + 1} has invalid live input settings.`);
    }
    if (item.imageSound !== undefined && (!(sound || mode === "drumRack") || !normalizeImageSound(item.imageSound))) {
      throw new Error(`Sound thing ${index + 1} has invalid image sound settings.`);
    }
    if (instrument !== undefined && (!isRecord(instrument)
      || (instrument.hold !== "play-through" && instrument.hold !== "loop" && instrument.hold !== "gate")
      || (instrument.tune !== undefined && (typeof instrument.tune !== "number"
        || !Number.isFinite(instrument.tune) || Math.abs(instrument.tune) > maxTransposeSemitones))
      || (instrument.gateLength !== undefined && !validGateLength(instrument.gateLength))
      || Object.keys(instrumentRanges).some((key) => !Number.isFinite(instrument[key])))) {
      throw new Error(`Sound thing ${index + 1} has invalid instrument settings.`);
    }
    if (tempo !== undefined && (!isRecord(tempo) || !isBpm(tempo.originalBpm)
      || (tempo.sync !== "off" && tempo.sync !== "repitch")
      || (tempo.quantize !== "none" && tempo.quantize !== "beat" && tempo.quantize !== "bar")
      || (tempo.phaseBeat !== undefined && !Number.isFinite(tempo.phaseBeat))
      || (tempo.offsetBeats !== undefined && !isBeatOffset(tempo.offsetBeats))
      || (tempo.beatOrigin !== undefined && !isBeatOrigin(tempo.beatOrigin, item.duration))
      || (tempo.linkReferenceId !== undefined && (!item.loop || tempo.sync !== "off"
        || typeof tempo.linkReferenceId !== "string" || !tempo.linkReferenceId))
      || (tempo.linkRatio !== undefined && (tempo.linkReferenceId === undefined
        || !isLinkRatio(tempo.linkRatio) || tempo.linkRatio === 1)))) {
      throw new Error(`Sound thing ${index + 1} has invalid tempo settings.`);
    }
    if (mode === "drumRack" && (!isRecord(rack)
      || !["transient", "beat", "region", "manual"].includes(String(rack.mode))
      || !isBpm(rack.bpm) || typeof rack.sensitivity !== "number" || !Number.isFinite(rack.sensitivity)
      || !Number.isInteger(rack.regions) || ![0.25, 0.5, 1, 2, 4].includes(Number(rack.beatDivision))
      || !Array.isArray(rack.pads) || rack.pads.length > maxDrumPads
      || (rack.slices === undefined ? rack.pads.length === 0 : rack.pads.length !== 0)
      || rack.pads.some((pad) => !isRecord(pad) || !Number.isFinite(pad.start) || !Number.isFinite(pad.volumeDb) || !Number.isInteger(pad.choke)
        || !validPadVoiceSettings(pad)))) {
      throw new Error(`Sound thing ${index + 1} has invalid drum rack settings.`);
    }
    if (isRecord(rack)) {
      if (rack.sequence !== undefined && !isRackSequence(rack.sequence)) {
        throw new Error(`Sound thing ${index + 1} has an invalid rack sequence.`);
      }
      const samples = rack.samples;
      const slices = rack.slices;
      if ((rack.triggerMode !== undefined &&
          (rack.triggerMode !== "trigger" && rack.triggerMode !== "gate" && rack.triggerMode !== "loop"))
        || (rack.playbackBpm !== undefined && !isBpm(rack.playbackBpm))
        || (rack.stretch !== undefined && typeof rack.stretch !== "boolean")
        || (rack.padCount !== undefined && (typeof rack.padCount !== "number" || !Number.isInteger(rack.padCount) || rack.padCount < 1 || rack.padCount > maxDrumPads))
        || (slices !== undefined && (!isRecord(slices) || Object.entries(slices).some(([slot, slice]) => {
          const slotIndex = Number(slot);
          return String(slotIndex) !== slot || !Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= maxDrumPads
            || !isRecord(slice) || !isDrumSlice(slice, Number(item.duration)) || !validPadVoiceSettings(slice);
        })))
        || (samples !== undefined && (!isRecord(samples) || Object.entries(samples).some(([slot, padSample]) => {
          const slotIndex = Number(slot);
          return String(slotIndex) !== slot || !Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= maxDrumPads
            || !isRecord(padSample) || !isPadSample(padSample) || !validPadVoiceSettings(padSample);
        })))) throw new Error(`Sound thing ${index + 1} has invalid drum rack pads.`);
    }

    const stored = {
      ...item,
      mode,
      instrument,
      tempo,
      ...(mode === "drumRack" && { rack }),
      ...(mode === "pattern" && { pattern }),
      ...(mode === "sequencer" && { sequencer }),
      sampleStart: typeof item.sampleStart === "number" ? item.sampleStart : 0,
      sampleEnd: typeof item.sampleEnd === "number" ? item.sampleEnd : item.duration,
      loopStart: typeof item.loopStart === "number" ? item.loopStart : 0,
      loopEnd: typeof item.loopEnd === "number" ? item.loopEnd : item.duration,
    } as unknown as StoredSoundThing;

    return normalizeStoredSoundThing(stored);
  });
}

function validateRoutingForCards(value: unknown, cards: StoredSoundThing[]) {
  const extraTargets = new Map<string, "morph" | "macroXy" | "device" | "chain">();
  for (const card of cards) {
    if (card.morph) extraTargets.set(card.id, "morph");
    else if (card.macroXy) extraTargets.set(card.id, "macroXy");
    else if (card.device) extraTargets.set(card.id, "device");
    else if (card.pattern) extraTargets.set(card.id, "chain");
  }
  const soundIds = new Set(cards.filter((card) => card.sourceId || card.live).map((card) => card.id));
  return validateRouting(value, soundIds, new Set(cards.map((card) => card.id)), soundIds, extraTargets);
}

function validateLoopLinks(cards: StoredSoundThing[]) {
  const links = cards.filter((card) => card.tempo?.linkReferenceId);
  if (!links.length) return false;
  const loops = new Map(cards.filter((card) => card.sourceId && card.loop && card.tempo
    && card.mode === "sound").map((card) => [card.id, card]));
  const references = new Set<string>();
  const followers = new Set<string>();
  let hasGroups = false;
  for (const follower of links) {
    const referenceId = follower.tempo!.linkReferenceId!;
    const reference = loops.get(referenceId);
    const sharedReference = references.has(referenceId);
    if (!loops.has(follower.id) || follower.tempo?.sync !== "off" || !reference || reference.tempo?.linkReferenceId
      || referenceId === follower.id || followers.has(follower.id)) {
      throw new Error("This project has an invalid loop sync link.");
    }
    hasGroups ||= sharedReference;
    followers.add(follower.id);
    references.add(referenceId);
  }
  return hasGroups;
}

function validatePatternReferences(cards: StoredSoundThing[]) {
  validateChainGraph(cards);
}

function validateSequencerReferences(cards: StoredSoundThing[]) {
  const blocked = new Set(cards.filter((card) => card.mode === "pattern" || card.mode === "sequencer").map((card) => card.id));
  for (const card of cards) {
    if (card.sequencer?.rows.some((row) => blocked.has(row.cardId))) {
      throw new Error("A sequencer row cannot reference a pattern or sequencer card.");
    }
  }
}

function validateDevices(cards: StoredSoundThing[], routing?: RoutingGraph) {
  const all = [
    ...cards.map((card) => ({ id: card.id, device: card.device, deviceParentId: card.deviceParentId })),
    ...routingEffects(routing).map((card) => ({ id: card.id, device: undefined, deviceParentId: card.deviceParentId })),
    ...(routing?.modulators ?? []).map((card) => ({ id: card.id, device: undefined, deviceParentId: card.deviceParentId })),
  ];
  const error = validateDeviceTree(all);
  if (error) throw new Error(error);
  return all.some((card) => card.device || card.deviceParentId);
}

export async function createProjectFile(
  soundThings: StoredSoundThing[],
  availableSources: AudioSourceRecord[],
  masterBpm = defaultBpm,
  routing?: RoutingGraph,
  masterLimiter: MasterLimiterSettings = defaultMasterLimiter,
  colorGroups?: ColorGroups,
  masterEq: EqSettings = defaultMasterEq,
  scenes?: Scene[],
  theme?: PortableTheme,
  timeSignature?: TimeSignature,
  performWidgets?: PerformWidget[],
): Promise<Blob> {
  const embeddedTheme = theme ? parsePortableTheme(theme) : undefined;
  const normalized = soundThings.map(normalizeStoredSoundThing);
  validatePatternReferences(normalized);
  validateSequencerReferences(normalized);
  const graph = routing && (routing.filters.length || routing.delays?.length || routing.reverbs?.length
    || routing.duckers?.length || routing.dynamics?.length || routing.eqs?.length || routing.resonators?.length || routing.tapes?.length || routing.synths?.length || routing.shufflers?.length || routing.granulators?.length || routing.multitaps?.length || routing.bitcrushes?.length || routing.noisifies?.length || routing.noteEchoes?.length || routing.noteFxs?.length || routing.vocoders?.length || routing.spectrals?.length || routing.wavefolders?.length || routing.repeaters?.length || routing.freqShifters?.length || routing.granularDelays?.length || routing.crossSynths?.length || routing.physicals?.length || routing.buses?.length || routing.liveInputs?.length || routing.utilityFxs?.length || routing.midiCcBindings?.length || routing.routes.length || routing.controls?.length || routing.noteLinks?.length || routing.eventLinks?.length || routing.modulators?.length || routing.modulations?.length || routing.bypassedWires?.length)
    ? validateRoutingForCards(routing, normalized) : undefined;
  validateDevices(normalized, graph);
  const usedSourceIds = referencedSourceIds(soundThings, graph);
  const sources = availableSources.filter((source) => usedSourceIds.has(source.id));

  for (const sourceId of usedSourceIds) {
    if (!sources.some((source) => source.id === sourceId)) {
      throw new Error("A card is missing its audio source. The project could not be exported.");
    }
  }

  const audioSources: ProjectAudioSource[] = [];
  const archive: Zippable = {};

  for (const [index, source] of sources.entries()) {
    const archivePath = `audio/source-${index + 1}.bin`;
    audioSources.push({
      id: source.id,
      name: source.name,
      mimeType: source.mimeType,
      size: source.size,
      duration: source.duration,
      waveform: source.waveform,
      archivePath,
    });
    archive[archivePath] = [new Uint8Array(await source.blob.arrayBuffer()), { level: 0 }];
  }

  validateLoopLinks(normalized);
  const groups = normalizeColorGroups(colorGroups);
  const hasMasterEq = !masterEqIsDefault(masterEq);
  const savedScenes = readScenes(scenes, normalized);
  const hasLimiter = graph?.dynamics?.some(card => card.settings.type === "limiter")
    || masterLimiter.enabled !== defaultMasterLimiter.enabled
    || masterLimiter.ceiling !== defaultMasterLimiter.ceiling
    || (masterLimiter.volumeDb ?? 0) !== 0;
  const manifest: ProjectManifest = {
    format: PROJECT_FORMAT,
    version: CURRENT_PROJECT_VERSION,
    createdAt: new Date().toISOString(),
    soundThings: normalized,
    audioSources,
    masterBpm,
    ...(timeSignature && normalizeTimeSignature(timeSignature).beats !== defaultTimeSignature.beats
      || timeSignature && normalizeTimeSignature(timeSignature).unit !== defaultTimeSignature.unit
      ? { timeSignature: normalizeTimeSignature(timeSignature) } : {}),
    ...(hasLimiter && { masterLimiter }),
    ...(graph && { routing: graph }),
    ...(groups && { colorGroups: groups }),
    ...(savedScenes.length && { scenes: savedScenes }),
    ...(normalizePerformWidgets(performWidgets) && { performWidgets: normalizePerformWidgets(performWidgets) }),
    ...(hasMasterEq && { masterEq }),
    ...(embeddedTheme && { theme: embeddedTheme }),
  };

  archive[MANIFEST_PATH] = strToU8(JSON.stringify(manifest, null, 2));
  const zipped = zipSync(archive, { level: 6 });
  const bytes = zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength) as ArrayBuffer;
  return new Blob([bytes], { type: "application/zip" });
}

export async function readProjectFile(file: File): Promise<ImportedProject> {
  let archive: Record<string, Uint8Array>;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Async unzip decompresses entries in parallel workers where available;
    // sync inflate of a many-source project blocked open for seconds.
    archive = await new Promise((resolve, reject) => {
      unzip(bytes, (error, data) => error ? reject(error) : resolve(data));
    });
  } catch {
    throw new Error("This file is not a valid soundThing project archive.");
  }

  const manifestBytes = archive[MANIFEST_PATH];
  if (!manifestBytes) throw new Error("This project is missing its manifest.");

  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(manifestBytes));
  } catch {
    throw new Error("The project manifest could not be read.");
  }

  if (!isRecord(parsed) || parsed.format !== PROJECT_FORMAT) {
    throw new Error("This is not a soundThing project file.");
  }
  if (!Number.isInteger(parsed.version) || (parsed.version as number) < 1
    || (parsed.version as number) > CURRENT_PROJECT_VERSION) {
    throw new Error(`This project uses an unsupported format version (${String(parsed.version)}).`);
  }
  if (parsed.timeSignature !== undefined && !isTimeSignature(parsed.timeSignature)) {
    throw new Error("The project manifest has an invalid time signature.");
  }
  if (parsed.masterBpm !== undefined && !isBpm(parsed.masterBpm)) {
    throw new Error("This project has an invalid master tempo.");
  }
  if (parsed.colorGroups !== undefined && !normalizeColorGroups(parsed.colorGroups)) {
    throw new Error("This project has invalid color groups.");
  }
  if (parsed.masterEq !== undefined && !isEqSettings(parsed.masterEq)) {
    throw new Error("This project has invalid master EQ settings.");
  }

  // A malformed embedded theme never bricks the project: the snapshot is
  // cosmetic, so drop it and open with the local appearance instead.
  let embeddedTheme: PortableTheme | undefined;
  if (parsed.theme !== undefined) {
    try { embeddedTheme = parsePortableTheme(parsed.theme); } catch { embeddedTheme = undefined; }
  }
  const soundThings = validateSoundThings(parsed.soundThings);
  if (new Set(soundThings.map((thing) => thing.id)).size !== soundThings.length) {
    throw new Error("This project contains duplicate sound-thing IDs.");
  }
  validateLoopLinks(soundThings);
  validatePatternReferences(soundThings);
  validateSequencerReferences(soundThings);
  const bindings = soundThings.flatMap((thing) => Object.values(thing.midiBindings ?? {}).map(midiTriggerKey));
  if (new Set(bindings).size !== bindings.length) throw new Error("This project contains duplicate loop MIDI bindings.");
  const routing = parsed.routing !== undefined
    ? validateRoutingForCards(parsed.routing, soundThings) : undefined;
  validateDevices(soundThings, routing);
  if (parsed.masterLimiter !== undefined && !isMasterLimiterSettings(parsed.masterLimiter)) {
    throw new Error("This project has invalid master limiter settings.");
  }
  if (!Array.isArray(parsed.audioSources)) {
    throw new Error("The project manifest has no valid audio-source list.");
  }

  const audioSources: AudioSourceRecord[] = parsed.audioSources.map((item, index) => {
    if (!isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      typeof item.mimeType !== "string" ||
      typeof item.size !== "number" ||
      typeof item.duration !== "number" ||
      !Array.isArray(item.waveform) ||
      !item.waveform.every((point) => typeof point === "number" && Number.isFinite(point)) ||
      typeof item.archivePath !== "string" ||
      !item.archivePath.startsWith("audio/")) {
      throw new Error(`Audio source ${index + 1} in this project is invalid.`);
    }

    const bytes = archive[item.archivePath];
    if (!bytes || bytes.byteLength !== item.size) {
      throw new Error(`Audio data for "${item.name}" is missing or incomplete.`);
    }
    // Lazy decode means open no longer proves decodability; a cheap
    // container-signature check still rejects non-audio payloads before
    // the workspace is replaced. Deep corruption surfaces on first play.
    if (!hasAudioSignature(bytes)) {
      throw new Error(`Audio in "${item.name}" could not be decoded.`);
    }

    return {
      id: item.id,
      name: item.name,
      mimeType: item.mimeType,
      size: item.size,
      duration: item.duration,
      waveform: item.waveform as number[],
      blob: new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: item.mimeType,
      }),
    };
  });

  const sourceIds = new Set(audioSources.map((source) => source.id));
  if (sourceIds.size !== audioSources.length) throw new Error("This project contains duplicate audio-source IDs.");
  if ([...referencedSourceIds(soundThings, routing)].some((sourceId) => !sourceIds.has(sourceId))) {
    throw new Error("One or more cards refer to missing audio sources.");
  }

  return { soundThings, audioSources,
    ...(parsed.masterBpm !== undefined && { masterBpm: parsed.masterBpm as number }),
    ...(parsed.timeSignature !== undefined && { timeSignature: parsed.timeSignature as TimeSignature }),
    ...(parsed.masterLimiter !== undefined && { masterLimiter: parsed.masterLimiter as MasterLimiterSettings }),
    ...(routing && { routing }),
    ...(parsed.scenes !== undefined && { scenes: readScenes(parsed.scenes, soundThings) }),
    ...(validPerformWidgets(parsed.performWidgets) && normalizePerformWidgets(parsed.performWidgets)
      && { performWidgets: normalizePerformWidgets(parsed.performWidgets) }),
    ...(parsed.colorGroups !== undefined && { colorGroups: normalizeColorGroups(parsed.colorGroups) }),
    ...(parsed.masterEq !== undefined && { masterEq: parsed.masterEq as EqSettings }),
    ...(embeddedTheme && { theme: embeddedTheme }),
  };
}
