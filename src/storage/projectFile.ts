import { readScenes, type Scene } from "../audio/scenes";
import { strFromU8, strToU8, unzip, zipSync, type Zippable } from "fflate";
import { instrumentRanges, maxTransposeSemitones, validGateLength } from "../audio/instrumentSettings";
import { defaultBpm, isBeatOffset, isBeatOrigin, isBpm, isLinkRatio } from "../audio/tempo";
import { hasPadVoiceSettings, isDrumSlice, isPadSample, legacyMaxDrumPads, maxDrumPads, padsPerPage, rackPadCount, visibleDrumPads, validPadVoiceSettings } from "../audio/drumRack";
import { hasFadeCurves, validLoopCrossfade, validSampleFades } from "../audio/playback";
import { validPlayheads } from "../audio/playheads";
import { referencedSourceIds } from "./sourceReferences";
import { isAudioRegion, maxParts } from "../audio/sampleEditing";
import { isOverdubMode, isOverdubSource, isOverdubVersion, maxOverdubs } from "../audio/overdub";
import { isLoopMidiBindings, loopMidiActions, midiTriggerKey, recordMidiActions } from "../audio/loopMidi";
import { isBlankLoopSettings } from "../audio/loopRecordingSettings";
import { legacyFilterTypes, usesExpandedModulation, usesMultiRouting, validateRouting, type RoutingGraph } from "../audio/routing";
import { legacyLfoShapes, patternSteps } from "../audio/modulation";
import { isCardColor, normalizeColorGroups, validCardMix, validBookmarks, validSamplePitch, validStereoWidth, type ColorGroups } from "../audio/cardPresentation";
import { hasNestedChain, validateChainGraph } from "../audio/chainGraph";
import { isPatternSettings, patternNeedsColumnsFormat, patternSettingsForProject, patternUsesClipLaunch, patternUsesControls, patternUsesChainV2, patternUsesLocksCue } from "../audio/patternCard";
import { duckerUsesRhythm, eventLinkIsV2, routingEffects } from "../audio/routing";
import { defaultMasterLimiter, isMasterLimiterSettings, type MasterLimiterSettings } from "../audio/dynamics";
import {
  normalizeStoredSoundThing,
  type AudioSourceRecord,
  type StoredSoundThing,
} from "./workspace";
import { isCreationState } from "../audio/creationState";
import { defaultMasterEq, isEqSettings, masterEqIsDefault, type EqSettings } from "../audio/eq";
import { isRackSequence, isSequencerSettings } from "../audio/sequencer";
import { normalizeImageSound } from "../audio/imageSound";
import { isDeviceSettings, validateDeviceTree } from "../audio/device";
import { parsePortableTheme, type PortableTheme } from "../themes";
import { synthUsesLayers } from "../audio/synth";
import { validMorph } from "../audio/morph";
import { validSectionAutomation } from "../audio/sectionAutomation";
import { validSpectralEdits } from "../audio/spectralEdit";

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
const SAMPLER_VERSION = 1;
const INSTRUMENT_VERSION = 2;
const TEMPO_VERSION = 3;
const RACK_VERSION = 4;
const SOURCE_SLOTS_VERSION = 5;
const ROUTING_VERSION = 6;
const OVERDUB_VERSION = 7;
const LOOP_MIDI_VERSION = 8;
const MIDI_RECORD_VERSION = 9;
const SAMPLE_FADES_VERSION = 10;
const NOTE_VOICE_VERSION = 11;
const RACK_DEFAULTS_VERSION = 12;
const BEAT_OFFSET_VERSION = 13;
const LINK_SYNC_VERSION = 14;
const BEAT_ORIGIN_VERSION = 15;
const SYNC_GROUP_VERSION = 16;
const FILTER_CHAIN_VERSION = 17;
const INDEPENDENT_SLICES_VERSION = 18;
const DELAY_VERSION = 19;
const REVERB_VERSION = 20;
const CONTROL_VERSION = 21;
const MODULATION_VERSION = 22;
const PAD_LOOP_VERSION = 23;
const VARIABLE_PATTERN_VERSION = 24;
const CARD_MIX_VERSION = 25;
const INDEPENDENT_REVERB_VERSION = 26;
const BOOKMARK_VERSION = 27;
const MODULATION_AMOUNT_VERSION = 28;
const FADE_CURVE_VERSION = 29;
const SAMPLE_PITCH_VERSION = 30;
const STEREO_WIDTH_VERSION = 31;
const DYNAMICS_VERSION = 32;
const LOOP_CROSSFADE_VERSION = 33;
const STEREO_MODULATION_VERSION = 34;
const PAD_MIX_VERSION = 35;
const EXTENDED_FILTER_LFO_VERSION = 36;
const CREATIVE_FILTER_VERSION = 37;
const PATTERN_CARD_VERSION = 38;
const PATTERN_ROWS_VERSION = 39;
const PATTERN_COLUMNS_VERSION = 40;
const EFFECT_GAIN_VERSION = 41;
const LIMITER_VERSION = 42;
const MULTI_ROUTING_VERSION = 43;
const EXPANDED_MODULATION_VERSION = 44;
const CREATION_CARD_VERSION = 45;
const CREATION_STATE_VERSION = 46;
const MASTER_VOLUME_VERSION = 47;
const NOTE_WIRES_VERSION = 48;
const GATE_LENGTH_VERSION = 49;
const EQ_VERSION = 50;
const SEQUENCER_VERSION = 51;
const DJ_SYNC_VERSION = 52;
const COLOR_GROUPS_VERSION = 53;
const MASTER_EQ_VERSION = 54;
const LONG_SEQUENCE_VERSION = 55;
const IMAGE_SOUND_VERSION = 56;
const MERGED_SOUND_VERSION = 57;
const SCENE_VERSION = 58;
const PERFORMANCE_VERSION = 59;
const CHAIN_VERSION = 60;
const ARRANGEMENT_VERSION = 61;
const RESONATOR_VERSION = 62;
const EFFECT_SEQUENCER_VERSION = 63;
const TAPE_VERSION = 64;
const PLAYHEADS_VERSION = 65;
const RECORDER_VERSION = 66;
const RHYTHM_DUCKER_VERSION = 67;
const SYNTH_VERSION = 68;
const SCENE_PIN_VERSION = 69;
const OVERDUB_LAYERS_VERSION = 70;
const SHUFFLER_VERSION = 71;
const GRANULATOR_VERSION = 72;
const EUCLIDEAN_VERSION = 73;
const BESPOKE_EFFECTS_VERSION = 74;
const PERFORMANCE_CONTROLS_VERSION = 75;
const DEVICE_VERSION = 76;
const PANEL_VERSION = 77;
const CAPTURED_ROW_VERSION = 78;
const SYNTH_LAYERS_VERSION = 79;
const NOTE_FX_VOCODER_VERSION = 80;
const GROOVE_VERSION = 81;
const HEAD_PHASE_VERSION = 82;
const PLAYHEAD_MODULATION_VERSION = 83;
const EVENT_ENVELOPE_VERSION = 84;
const EXPERIMENTAL_VERSION = 85;
const MORPH_VERSION = 86;
const NOTE_PLAYER_VERSION = 87;
const SECTION_AUTOMATION_VERSION = 88;
const PLAYHEAD_START_VERSION = 89;
const LOOPER_GRANULATOR_VERSION = 90;
const SEND_TIMING_EVENT_VERSION = 91;
const MORPH_SYNTH_HEAD_VERSION = 92;
const REVERSE_FREQ_GRAIN_VERSION = 93;
const SPECTRAL_EDIT_VERSION = 94;
const CHAIN_CONTROLS_VERSION = 95;
const CHAIN_REGION_VERSION = 96;
const FREQ_HOLD_VERSION = 97;
const WIRE_BYPASS_VERSION = 98;
const NOTE_HOLD_VERSION = 99;
const CARRIER_ENVELOPE_LFO_VERSION = 100;
const CHAIN_LOCKS_CUE_SPECTRAL_VERSION = 101;
const CROSS_PHYSICAL_VERSION = 102;
const REMAINDERS_VERSION = 103;
const CLIP_DRAW_VERSION = 104;
const PIANO_ROLL_VERSION = 105;
function continuousCurve(value: { fadeInCurve?: unknown; fadeOutCurve?: unknown }) {
  return typeof value.fadeInCurve === "number" || typeof value.fadeOutCurve === "number";
}
function usesCreativeFilters(graph?: RoutingGraph) {
  return Boolean(graph?.filters.some(({settings}) => settings.type === "comb" || settings.type === "formant" || settings.comb !== undefined || settings.formant !== undefined));
}
function usesExtendedFilterLfo(graph?: RoutingGraph) {
  return Boolean(graph?.filters.some(({ settings }) => settings.gainDb !== undefined || !legacyFilterTypes.some(type => type === settings.type))
    || graph?.modulators?.some(({ settings }) => settings.type === "lfo" && !legacyLfoShapes.some(shape => shape === settings.shape)));
}
const MANIFEST_PATH = "manifest.json";

type ProjectAudioSource = Omit<AudioSourceRecord, "blob" | "contentHash"> & {
  archivePath: string;
};

type ProjectManifest = {
  format: typeof PROJECT_FORMAT;
  version: typeof SAMPLER_VERSION | typeof INSTRUMENT_VERSION | typeof TEMPO_VERSION | typeof RACK_VERSION
    | typeof SOURCE_SLOTS_VERSION | typeof ROUTING_VERSION | typeof OVERDUB_VERSION | typeof LOOP_MIDI_VERSION | typeof MIDI_RECORD_VERSION
    | typeof SAMPLE_FADES_VERSION | typeof NOTE_VOICE_VERSION | typeof RACK_DEFAULTS_VERSION | typeof BEAT_OFFSET_VERSION
    | typeof LINK_SYNC_VERSION | typeof BEAT_ORIGIN_VERSION | typeof SYNC_GROUP_VERSION | typeof FILTER_CHAIN_VERSION
    | typeof INDEPENDENT_SLICES_VERSION | typeof DELAY_VERSION | typeof REVERB_VERSION | typeof CONTROL_VERSION | typeof MODULATION_VERSION
    | typeof PAD_LOOP_VERSION | typeof VARIABLE_PATTERN_VERSION | typeof CARD_MIX_VERSION | typeof INDEPENDENT_REVERB_VERSION | typeof BOOKMARK_VERSION | typeof MODULATION_AMOUNT_VERSION | typeof FADE_CURVE_VERSION | typeof SAMPLE_PITCH_VERSION
    | typeof STEREO_WIDTH_VERSION | typeof DYNAMICS_VERSION | typeof LOOP_CROSSFADE_VERSION | typeof STEREO_MODULATION_VERSION | typeof PAD_MIX_VERSION | typeof EXTENDED_FILTER_LFO_VERSION | typeof CREATIVE_FILTER_VERSION | typeof PATTERN_CARD_VERSION | typeof PATTERN_ROWS_VERSION | typeof PATTERN_COLUMNS_VERSION | typeof EFFECT_GAIN_VERSION | typeof LIMITER_VERSION | typeof MULTI_ROUTING_VERSION | typeof EXPANDED_MODULATION_VERSION | typeof CREATION_CARD_VERSION | typeof CREATION_STATE_VERSION | typeof MASTER_VOLUME_VERSION | typeof NOTE_WIRES_VERSION | typeof GATE_LENGTH_VERSION | typeof EQ_VERSION | typeof SEQUENCER_VERSION | typeof DJ_SYNC_VERSION | typeof COLOR_GROUPS_VERSION | typeof MASTER_EQ_VERSION | typeof LONG_SEQUENCE_VERSION | typeof IMAGE_SOUND_VERSION | typeof MERGED_SOUND_VERSION | typeof SCENE_VERSION | typeof PERFORMANCE_VERSION | typeof CHAIN_VERSION | typeof ARRANGEMENT_VERSION | typeof RESONATOR_VERSION | typeof EFFECT_SEQUENCER_VERSION | typeof TAPE_VERSION | typeof PLAYHEADS_VERSION | typeof RECORDER_VERSION | typeof RHYTHM_DUCKER_VERSION | typeof SYNTH_VERSION | typeof SCENE_PIN_VERSION | typeof OVERDUB_LAYERS_VERSION | typeof SHUFFLER_VERSION | typeof GRANULATOR_VERSION | typeof EUCLIDEAN_VERSION | typeof BESPOKE_EFFECTS_VERSION | typeof PERFORMANCE_CONTROLS_VERSION | typeof DEVICE_VERSION | typeof PANEL_VERSION | typeof CAPTURED_ROW_VERSION | typeof SYNTH_LAYERS_VERSION | typeof NOTE_FX_VOCODER_VERSION | typeof GROOVE_VERSION | typeof HEAD_PHASE_VERSION | typeof PLAYHEAD_MODULATION_VERSION | typeof EVENT_ENVELOPE_VERSION | typeof EXPERIMENTAL_VERSION | typeof MORPH_VERSION | typeof NOTE_PLAYER_VERSION | typeof SECTION_AUTOMATION_VERSION | typeof PLAYHEAD_START_VERSION | typeof LOOPER_GRANULATOR_VERSION | typeof SEND_TIMING_EVENT_VERSION | typeof MORPH_SYNTH_HEAD_VERSION | typeof REVERSE_FREQ_GRAIN_VERSION | typeof SPECTRAL_EDIT_VERSION | typeof CHAIN_CONTROLS_VERSION | typeof CHAIN_REGION_VERSION | typeof FREQ_HOLD_VERSION | typeof WIRE_BYPASS_VERSION | typeof NOTE_HOLD_VERSION | typeof CARRIER_ENVELOPE_LFO_VERSION | typeof CHAIN_LOCKS_CUE_SPECTRAL_VERSION | typeof CROSS_PHYSICAL_VERSION | typeof REMAINDERS_VERSION | typeof CLIP_DRAW_VERSION | typeof PIANO_ROLL_VERSION;
  createdAt: string;
  soundThings: StoredSoundThing[];
  audioSources: ProjectAudioSource[];
  masterBpm?: number;
  masterLimiter?: MasterLimiterSettings;
  masterEq?: EqSettings;
  routing?: RoutingGraph;
  colorGroups?: ColorGroups;
  scenes?: Scene[];
  // Advisory appearance snapshot: no format bump, so older builds open the
  // project and simply ignore the theme (see readProjectFile).
  theme?: PortableTheme;
};

export type ImportedProject = {
  soundThings: StoredSoundThing[];
  audioSources: AudioSourceRecord[];
  masterBpm?: number;
  masterLimiter?: MasterLimiterSettings;
  masterEq?: EqSettings;
  routing?: RoutingGraph;
  colorGroups?: ColorGroups;
  scenes?: Scene[];
  theme?: PortableTheme;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateSoundThings(value: unknown, version: ProjectManifest["version"]): StoredSoundThing[] {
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

    const hasCardMix = item.color !== undefined || item.pan !== undefined || item.muted !== undefined || item.solo !== undefined || item.scenePinned !== undefined;
    if (hasCardMix && (version < CARD_MIX_VERSION || (item.color !== undefined && !isCardColor(item.color)) || !validCardMix(item))) {
      throw new Error(`Sound thing ${index + 1} has invalid card mix or color settings.`);
    }
    if (item.bookmarks !== undefined && (version < BOOKMARK_VERSION || !validBookmarks(item.bookmarks))) {
      throw new Error("Invalid knob bookmarks.");
    }
    if (item.morph !== undefined && (version < MORPH_VERSION || !validMorph(item.morph))) {
      throw new Error("Preset morph and musical mutation require project format 86.");
    }
    const mode = version >= INSTRUMENT_VERSION ? item.mode : undefined;
    const pattern = version >= PATTERN_CARD_VERSION && mode === "pattern" ? item.pattern : undefined;
    const sequencer = version >= SEQUENCER_VERSION && mode === "sequencer" ? item.sequencer : undefined;
    const instrument = mode === "instrument" || mode === "sound" ? item.instrument : undefined;
    if (item.instrument !== undefined && mode !== "instrument" && mode !== "sound") {
      throw new Error(`Sound thing ${index + 1} has instrument settings requiring format 57.`);
    }
    const tempo = version >= TEMPO_VERSION ? item.tempo : undefined;
    const rack = version >= RACK_VERSION && mode === "drumRack" ? item.rack : undefined;
    if (mode !== undefined && mode !== "sample" && mode !== "instrument" && !(version >= MERGED_SOUND_VERSION && mode === "sound") && !(version >= RACK_VERSION && mode === "drumRack")
      && !(version >= SOURCE_SLOTS_VERSION && mode === "empty") && !(version >= PATTERN_CARD_VERSION && mode === "pattern")
      && !(version >= SEQUENCER_VERSION && mode === "sequencer") && !(version >= DEVICE_VERSION && mode === "device")) {
      throw new Error(`Sound thing ${index + 1} uses an unsupported mode.`);
    }
    if ((mode === "empty" || mode === "pattern" || mode === "sequencer" || mode === "device") !== (item.sourceId === "")) throw new Error(`Sound thing ${index + 1} has an invalid source.`);
    const rawPattern: unknown = pattern;
    if (mode === "pattern" && (!isPatternSettings(pattern)
      || (version < PATTERN_ROWS_VERSION && isRecord(rawPattern) && Array.isArray(rawPattern.rows))
      || (version < PATTERN_COLUMNS_VERSION && isRecord(rawPattern) && Array.isArray(rawPattern.columns)))) {
      throw new Error(`Sound thing ${index + 1} has invalid pattern entries.`);
    }
    if (version < PIANO_ROLL_VERSION && isRecord(sequencer) && Array.isArray(sequencer.rows)
      && sequencer.rows.some((row) => isRecord(row) && row.roll !== undefined)) {
      throw new Error("Sequencer piano roll requires project format 105.");
    }
    if (version < CLIP_DRAW_VERSION && isRecord(pattern)
      && patternUsesClipLaunch(pattern as never)) {
      throw new Error("Chain per-lane clip ranges require project format 104.");
    }
    if (version < CHAIN_LOCKS_CUE_SPECTRAL_VERSION && isRecord(pattern)
      && patternUsesLocksCue(pattern as never)) {
      throw new Error("Chain p-locks and wait-for-cue require project format 101.");
    }
    if (version < CHAIN_REGION_VERSION && isRecord(pattern)
      && patternUsesChainV2(pattern as never)) {
      throw new Error("Chain step regions, Start/End/Playhead and seeded Chance require project format 96.");
    }
    if (version < CHAIN_CONTROLS_VERSION && isRecord(pattern)
      && patternUsesControls(pattern as never)) {
      throw new Error("Chain controls and step conditionals require project format 95.");
    }
    if (version < DJ_SYNC_VERSION && ((isRecord(pattern) && pattern.djSync !== undefined)
      || (isRecord(sequencer) && sequencer.djSync !== undefined)
      || (isRecord(item.rack) && isRecord(item.rack.sequence) && item.rack.sequence.djSync !== undefined))) {
      throw new Error(`Sound thing ${index + 1} has DJ sync settings requiring format 52.`);
    }
    if (version < LONG_SEQUENCE_VERSION && ((isRecord(sequencer) && Number(sequencer.length) > 32)
      || (isRecord(item.rack) && isRecord(item.rack.sequence) && Number(item.rack.sequence.length) > 32))) {
      throw new Error(`Sound thing ${index + 1} has a sequence over 32 steps requiring format 55.`);
    }
    if (item.pattern !== undefined && mode !== "pattern") {
      throw new Error(`Sound thing ${index + 1} has pattern entries but is not a pattern card.`);
    }
    if (mode === "sequencer" && !isSequencerSettings(sequencer)) {
      throw new Error(`Sound thing ${index + 1} has invalid sequencer rows.`);
    }
    if (version < EFFECT_SEQUENCER_VERSION && isRecord(sequencer) && Array.isArray(sequencer.rows)
      && sequencer.rows.some((row) => isRecord(row) && row.effect !== undefined)) {
      throw new Error("Effect Sequencer rows require project format 63.");
    }
    if (version < CAPTURED_ROW_VERSION && isRecord(sequencer) && Array.isArray(sequencer.rows)
      && sequencer.rows.some((row) => isRecord(row) && (row.note !== undefined || row.pad !== undefined))) {
      throw new Error("Captured Sequencer rows require project format 78.");
    }
    if (version < GROOVE_VERSION && ((isRecord(sequencer)
      && (sequencer.groove !== undefined || (Array.isArray(sequencer.rows)
        && sequencer.rows.some((row) => isRecord(row) && row.velocities !== undefined))))
      || (isRecord(item.rack) && isRecord(item.rack.sequence)
        && item.rack.sequence.groove !== undefined))) {
      throw new Error("Extracted grooves require project format 81.");
    }
    if (version < EUCLIDEAN_VERSION && ((isRecord(sequencer) && Array.isArray(sequencer.rows)
      && sequencer.rows.some((row) => isRecord(row) && row.euclid !== undefined))
      || (isRecord(item.rack) && isRecord(item.rack.sequence) && item.rack.sequence.euclid !== undefined))) {
      throw new Error("Euclidean sequencing requires project format 73.");
    }
    if (item.sequencer !== undefined && mode !== "sequencer") {
      throw new Error(`Sound thing ${index + 1} has sequencer rows but is not a sequencer card.`);
    }
    if ((item.device !== undefined || item.deviceParentId !== undefined) && version < DEVICE_VERSION) {
      throw new Error("Nested devices require project format 76.");
    }
    if (version < PANEL_VERSION && isDeviceSettings(item.device) && item.device.panel) {
      throw new Error("Custom device panels require format 77.");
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
    if (item.parts !== undefined && (version < SOURCE_SLOTS_VERSION || (mode !== undefined && mode !== "sample" && mode !== "sound")
      || !Array.isArray(item.parts) || item.parts.length > maxParts || !item.parts.every(isAudioRegion))) {
      throw new Error(`Sound thing ${index + 1} has invalid combined regions.`);
    }
    if (item.overdubs !== undefined && (version < OVERDUB_VERSION || (mode !== undefined && mode !== "sample" && mode !== "sound")
      || !Array.isArray(item.overdubs) || item.overdubs.length > maxOverdubs || !item.overdubs.every(isOverdubVersion))) {
      throw new Error(`Sound thing ${index + 1} has invalid overdub history.`);
    }
    const sample = mode === undefined || mode === "sample" || mode === "sound";
    if (item.samplePitch !== undefined && (version < SAMPLE_PITCH_VERSION || !(sample || (mode === "empty" && version >= CREATION_CARD_VERSION)) || !validSamplePitch(item.samplePitch))) {
      throw new Error("Invalid sample pitch settings.");
    }
    if (item.width !== undefined && (version < STEREO_WIDTH_VERSION || (mode === "empty" && version < CREATION_CARD_VERSION) || mode === "pattern" || mode === "sequencer" || mode === "device" || !validStereoWidth(item.width))) {
      throw new Error("This project contains invalid stereo width settings.");
    }
    if (item.loopCrossfadeMs !== undefined && (version < LOOP_CROSSFADE_VERSION || !sample || !validLoopCrossfade(item.loopCrossfadeMs))) {
      throw new Error("This project contains an invalid loop crossfade.");
    }
    if (item.playheads !== undefined && (version < PLAYHEADS_VERSION || !sample || !validPlayheads(item.playheads))) {
      throw new Error("Multi-playhead requires project format 65.");
    }
    if (Array.isArray(item.playheads) && item.playheads.some((head) =>
      head && typeof head === "object" && (head as { phase?: unknown }).phase !== undefined)
      && version < HEAD_PHASE_VERSION) {
      throw new Error("Playhead position requires project format 82.");
    }
    if (item.sectionAutomation !== undefined && (version < SECTION_AUTOMATION_VERSION || !sample || !validSectionAutomation(item.sectionAutomation))) {
      throw new Error("Section automation requires project format 88.");
    }
    if (item.playheadStart !== undefined && (version < PLAYHEAD_START_VERSION || !sample
      || typeof item.playheadStart !== "number" || !Number.isFinite(item.playheadStart)
      || item.playheadStart < 0 || item.playheadStart > item.duration)) {
      throw new Error("Saved playhead start requires project format 89.");
    }
    if (item.reversePlayback !== undefined && (version < REVERSE_FREQ_GRAIN_VERSION || !sample
      || item.reversePlayback !== true)) {
      throw new Error("Reverse playback requires project format 93.");
    }
    if (item.spectralEdits !== undefined && (version < SPECTRAL_EDIT_VERSION || !sample
      || !validSpectralEdits(item.spectralEdits))) {
      throw new Error("Spectral edits require project format 94.");
    }
    if (version < CHAIN_LOCKS_CUE_SPECTRAL_VERSION && Array.isArray(item.spectralEdits)
      && item.spectralEdits.some((edit) => isRecord(edit) && (edit.kind === "stretch" || edit.kind === "morph"))) {
      throw new Error("Spectral stretch/morph require project format 101.");
    }
    const hasCurves = hasFadeCurves(item);
    if (hasCurves && version < FADE_CURVE_VERSION) throw new Error("Fade curves require project format 29.");
    const hasFades = item.fadeIn !== undefined || item.fadeOut !== undefined || hasCurves;
    const noteVoices = version >= NOTE_VOICE_VERSION;
    const rackDefaults = version >= RACK_DEFAULTS_VERSION;
    const padLoops = version >= PAD_LOOP_VERSION;
    const padLimit = rackDefaults ? maxDrumPads : version >= SOURCE_SLOTS_VERSION ? legacyMaxDrumPads : padsPerPage;
    if (hasFades && (!(sample && version >= SAMPLE_FADES_VERSION || mode === "instrument" && noteVoices) || !validSampleFades(item))) {
      throw new Error(`Sound thing ${index + 1} has invalid sample fades.`);
    }
    const midiRecord = mode === "empty" && version >= MIDI_RECORD_VERSION;
    if (item.midiBindings !== undefined && (version < LOOP_MIDI_VERSION || (!sample && !midiRecord)
      || !isLoopMidiBindings(item.midiBindings, midiRecord ? recordMidiActions : loopMidiActions))) {
      throw new Error(`Sound thing ${index + 1} has invalid loop controls.`);
    }
    if (item.overdubSource !== undefined && (version < LOOP_MIDI_VERSION || !sample || !isOverdubSource(item.overdubSource))) {
      throw new Error(`Sound thing ${index + 1} has invalid loop controls.`);
    }
    if (item.overdubMode !== undefined && (version < OVERDUB_LAYERS_VERSION || !sample || !isOverdubMode(item.overdubMode))) {
      throw new Error("Overdub layer modes require project format 70.");
    }
    if (version < OVERDUB_LAYERS_VERSION && Array.isArray(item.overdubs)
      && item.overdubs.some((entry) => isRecord(entry) && (entry.layerSourceId !== undefined || entry.layerMode !== undefined))) {
      throw new Error("Extractable overdub layers require project format 70.");
    }
    if (item.loopRecording !== undefined && (!midiRecord || !isBlankLoopSettings(item.loopRecording))) {
      throw new Error(`Sound thing ${index + 1} has invalid loop recording settings.`);
    }
    if (item.creation !== undefined && (version < CREATION_STATE_VERSION || mode !== "empty" || !isCreationState(item.creation))) {
      throw new Error(`Sound thing ${index + 1} has invalid un-made creation state.`);
    }
    if (item.imageSound !== undefined && (version < IMAGE_SOUND_VERSION || !(sample || mode === "instrument" || mode === "drumRack") || !normalizeImageSound(item.imageSound))) {
      throw new Error(`Sound thing ${index + 1} has invalid image sound settings requiring format 56.`);
    }
    if ((mode === "instrument" || mode === "sound") && (!isRecord(instrument)
      || (instrument.hold !== "play-through" && instrument.hold !== "loop" && !(noteVoices && instrument.hold === "gate"))
      || (instrument.tune !== undefined && (!rackDefaults || typeof instrument.tune !== "number"
        || !Number.isFinite(instrument.tune) || Math.abs(instrument.tune) > maxTransposeSemitones))
      || (instrument.gateLength !== undefined && (version < GATE_LENGTH_VERSION || !validGateLength(instrument.gateLength)))
      || Object.keys(instrumentRanges).some((key) => !Number.isFinite(instrument[key])))) {
      throw new Error(`Sound thing ${index + 1} has invalid instrument settings.`);
    }
    if (tempo !== undefined && (!isRecord(tempo) || mode === "instrument" || mode === "drumRack" || mode === "pattern" || mode === "sequencer" || mode === "device" || !isBpm(tempo.originalBpm)
      || (tempo.sync !== "off" && tempo.sync !== "repitch")
      || (tempo.quantize !== "none" && tempo.quantize !== "beat" && tempo.quantize !== "bar")
      || (tempo.phaseBeat !== undefined && !Number.isFinite(tempo.phaseBeat))
      || (tempo.offsetBeats !== undefined && (version < BEAT_OFFSET_VERSION || !isBeatOffset(tempo.offsetBeats)))
      || (tempo.beatOrigin !== undefined && (version < BEAT_ORIGIN_VERSION || !sample || !isBeatOrigin(tempo.beatOrigin, item.duration)))
      || (tempo.linkReferenceId !== undefined && (version < LINK_SYNC_VERSION || !sample || !item.loop || tempo.sync !== "off"
        || typeof tempo.linkReferenceId !== "string" || !tempo.linkReferenceId))
      || (tempo.linkRatio !== undefined && (version < TAPE_VERSION || tempo.linkReferenceId === undefined
        || !isLinkRatio(tempo.linkRatio) || tempo.linkRatio === 1)))) {
      throw new Error(`Sound thing ${index + 1} has invalid tempo settings.`);
    }
    if (mode === "drumRack" && (!isRecord(rack)
      || !["transient", "beat", "region", "manual"].includes(String(rack.mode))
      || !isBpm(rack.bpm) || typeof rack.sensitivity !== "number" || !Number.isFinite(rack.sensitivity)
      || !Number.isInteger(rack.regions) || ![0.25, 0.5, 1, 2, 4].includes(Number(rack.beatDivision))
      || !Array.isArray(rack.pads) || rack.pads.length > padLimit
      || (rack.slices === undefined ? rack.pads.length === 0 : rack.pads.length !== 0)
      || rack.pads.some((pad) => !isRecord(pad) || !Number.isFinite(pad.start) || !Number.isFinite(pad.volumeDb) || !Number.isInteger(pad.choke)
        || !validPadVoiceSettings(pad, noteVoices, padLoops, version >= FADE_CURVE_VERSION, version >= STEREO_WIDTH_VERSION, version >= PAD_MIX_VERSION, version >= GATE_LENGTH_VERSION)))) {
      throw new Error(`Sound thing ${index + 1} has invalid drum rack settings.`);
    }
    if (isRecord(rack)) {
      if (rack.sequence !== undefined && (version < SEQUENCER_VERSION || !isRackSequence(rack.sequence))) {
        throw new Error(`Sound thing ${index + 1} has an invalid rack sequence.`);
      }
      const samples = rack.samples;
      const slices = rack.slices;
      if ((version < SOURCE_SLOTS_VERSION && (rack.padCount !== undefined || samples !== undefined))
        || (rack.triggerMode !== undefined && (!rackDefaults ||
          (rack.triggerMode !== "trigger" && rack.triggerMode !== "gate" && !(padLoops && rack.triggerMode === "loop"))))
        || (rack.padCount !== undefined && (typeof rack.padCount !== "number" || !Number.isInteger(rack.padCount) || rack.padCount < 1 || rack.padCount > padLimit))
        || (slices !== undefined && (version < INDEPENDENT_SLICES_VERSION || !isRecord(slices) || Object.entries(slices).some(([slot, slice]) => {
          const index = Number(slot);
          return String(index) !== slot || !Number.isInteger(index) || index < 0 || index >= padLimit
            || !isRecord(slice) || !isDrumSlice(slice, Number(item.duration)) || !validPadVoiceSettings(slice, noteVoices, padLoops, version >= FADE_CURVE_VERSION, version >= STEREO_WIDTH_VERSION, version >= PAD_MIX_VERSION, version >= GATE_LENGTH_VERSION);
        })))
        || (samples !== undefined && (!isRecord(samples) || Object.entries(samples).some(([slot, sample]) => {
          const index = Number(slot);
          return String(index) !== slot || !Number.isInteger(index) || index < 0 || index >= padLimit
            || !isRecord(sample) || !isPadSample(sample) || !validPadVoiceSettings(sample, noteVoices, padLoops, version >= FADE_CURVE_VERSION, version >= STEREO_WIDTH_VERSION, version >= PAD_MIX_VERSION, version >= GATE_LENGTH_VERSION);
        })))) throw new Error(`Sound thing ${index + 1} has invalid drum rack pads.`);
    }

    const legacyCompatible = {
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

    return normalizeStoredSoundThing(legacyCompatible);
  });
}

function validateRoutingForCards(value: unknown, cards: StoredSoundThing[], allowEffectRoutes = true, allowDelays = true, allowReverbs = true,
  allowControls = true, allowModulation = true, allowDynamics = true, allowMultiRouting = true, allowExpandedModulation = true,
  allowNoteLinks = true, allowEq = true, allowResonators = true, allowTapes = true, allowRecorders = true, allowSynths = true, allowShufflers = true, allowGranulators = true, allowBespoke = true, allowPerformance = true, allowNoteFxVocoder = true, allowPlayheadModulation = true, allowEventEnvelope = true, allowExperimental = true, allowCrossPhysical = true, allowBus = true) {
  const extraTargets = new Map<string, "morph" | "device">();
  for (const card of cards) {
    if (card.morph) extraTargets.set(card.id, "morph");
    else if (card.device) extraTargets.set(card.id, "device");
  }
  return validateRouting(value, new Set(cards.filter((card) => card.sourceId).map((card) => card.id)),
    new Set(cards.map((card) => card.id)), allowEffectRoutes, allowDelays, allowReverbs, allowControls, allowModulation, allowDynamics, allowMultiRouting, allowExpandedModulation,
    allowNoteLinks, new Set(cards.filter((card) => card.sourceId).map((card) => card.id)), allowEq, allowResonators, allowTapes, allowRecorders, allowSynths, allowShufflers, allowGranulators, allowBespoke, allowPerformance, allowNoteFxVocoder, allowPlayheadModulation, allowEventEnvelope, allowExperimental, allowCrossPhysical, allowBus, extraTargets);
}

function validateLoopLinks(cards: StoredSoundThing[], allowGroups = true) {
  const links = cards.filter((card) => card.tempo?.linkReferenceId);
  if (!links.length) return false;
  const loops = new Map(cards.filter((card) => card.sourceId && card.loop && card.tempo
    && (card.mode === undefined || card.mode === "sample" || card.mode === "sound")).map((card) => [card.id, card]));
  const references = new Set<string>();
  const followers = new Set<string>();
  let hasGroups = false;
  for (const follower of links) {
    const referenceId = follower.tempo!.linkReferenceId!;
    const reference = loops.get(referenceId);
    const sharedReference = references.has(referenceId);
    if (!loops.has(follower.id) || follower.tempo?.sync !== "off" || !reference || reference.tempo?.linkReferenceId
      || referenceId === follower.id || followers.has(follower.id) || (sharedReference && !allowGroups)) {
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
): Promise<Blob> {
  const embeddedTheme = theme ? parsePortableTheme(theme) : undefined;
  const normalized = soundThings.map(normalizeStoredSoundThing);
  validatePatternReferences(normalized);
  validateSequencerReferences(normalized);
  const graph = routing && (routing.filters.length || routing.delays?.length || routing.reverbs?.length
    || routing.duckers?.length || routing.dynamics?.length || routing.eqs?.length || routing.resonators?.length || routing.tapes?.length || routing.recorders?.length || routing.synths?.length || routing.shufflers?.length || routing.granulators?.length || routing.multitaps?.length || routing.bitcrushes?.length || routing.noisifies?.length || routing.noteEchoes?.length || routing.noteFxs?.length || routing.vocoders?.length || routing.spectrals?.length || routing.wavefolders?.length || routing.repeaters?.length || routing.freqShifters?.length || routing.granularDelays?.length || routing.crossSynths?.length || routing.physicals?.length || routing.buses?.length || routing.midiCcBindings?.length || routing.routes.length || routing.controls?.length || routing.noteLinks?.length || routing.eventLinks?.length || routing.modulators?.length || routing.modulations?.length || routing.bypassedWires?.length)
    ? validateRoutingForCards(routing, normalized) : undefined;
  const hasDevices = validateDevices(normalized, graph);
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

  const hasSyncGroups = validateLoopLinks(normalized);
  const filterIds = new Set(graph?.filters.map(({ id }) => id));
  const hasFilterChains = graph?.routes.some(({ soundId }) => filterIds.has(soundId));
  const hasTempo = masterBpm !== defaultBpm || normalized.some((thing) => thing.tempo);
  const hasRack = normalized.some((thing) => thing.mode === "drumRack");
  // 32 pads is the rack default now and needs no padCount field; only racks
  // using slots past the first bank (or a larger page) need the slots format.
  const hasSlots = normalized.some((thing) => thing.mode === "empty" || thing.parts || (thing.rack && (rackPadCount(thing.rack) !== visibleDrumPads || thing.rack.samples
    || thing.rack.pads.length > padsPerPage || Object.keys(thing.rack.slices ?? {}).some((slot) => Number(slot) >= padsPerPage))));
  const hasOverdubs = normalized.some((thing) => thing.overdubs);
  const hasLoopControls = normalized.some((thing) => thing.midiBindings || thing.overdubSource);
  const hasMidiRecord = normalized.some((thing) => thing.midiBindings?.record || thing.loopRecording);
  const hasSampleFades = normalized.some((thing) => thing.fadeIn || thing.fadeOut);
  const hasNoteVoices = normalized.some((thing) => (thing.mode === "instrument" || thing.mode === "sound") && (thing.fadeIn || thing.fadeOut || thing.instrument?.hold === "gate")
    || thing.rack && (thing.rack.pads[0]?.start !== thing.sampleStart || thing.rack.pads.some(hasPadVoiceSettings)
      || Object.values(thing.rack.samples ?? {}).some(hasPadVoiceSettings)));
  const hasRackDefaults = normalized.some(({ rack, instrument }) => instrument?.tune !== undefined || rack && (
    rack.triggerMode || rackPadCount(rack) > legacyMaxDrumPads || rack.regions > legacyMaxDrumPads
    || rack.pads.some((pad) => pad.gate === false) || Object.values(rack.samples ?? {}).some((pad) => pad.gate === false)));
  const hasPadLoops = normalized.some(({ rack }) => rack && (rack.triggerMode === "loop"
    || rack.pads.some((pad) => pad.gate === "loop") || Object.values(rack.slices ?? {}).some((pad) => pad.gate === "loop")
    || Object.values(rack.samples ?? {}).some((pad) => pad.gate === "loop")));
  const variablePatterns = graph?.modulators?.some(({ settings }) => settings.type === "pattern" && settings.steps.length !== patternSteps);
  const hasCardMix = normalized.some(card => card.color || card.pan || card.muted || card.solo)
    || routingEffects(graph).some(card => card.color) || graph?.modulators?.some(card => card.color);
  const hasBookmarks = normalized.some(card => card.bookmarks) || routingEffects(graph).some(card => card.bookmarks)
    || graph?.modulators?.some(card => card.bookmarks);
  const hasCurves = normalized.some(card => hasFadeCurves(card) || (card.rack && [
    ...card.rack.pads, ...Object.values(card.rack.slices ?? {}), ...Object.values(card.rack.samples ?? {})
  ].some(hasFadeCurves))) || graph?.reverbs?.some(card => typeof card.settings.impulse !== "string" && hasFadeCurves(card.settings.impulse));
  const hasPadBookmarks = normalized.some(({ rack }) => rack && [
    ...rack.pads, ...Object.values(rack.slices ?? {}), ...Object.values(rack.samples ?? {}),
  ].some(pad => pad.bookmarks !== undefined));
  const hasPadMix = normalized.some(({ rack }) => rack && [
    ...rack.pads, ...Object.values(rack.slices ?? {}), ...Object.values(rack.samples ?? {})
  ].some(pad => pad.muted || pad.solo));
  const hasMasterVolume = (masterLimiter.volumeDb ?? 0) !== 0;
  const hasLimiter = graph?.dynamics?.some(card => card.settings.type === "limiter")
    || masterLimiter.enabled !== defaultMasterLimiter.enabled || masterLimiter.ceiling !== defaultMasterLimiter.ceiling
    || hasMasterVolume;
  const hasCreationKnobs = normalized.some(card => card.mode === "empty" && (card.samplePitch !== undefined || card.width !== undefined));
  const hasCreationState = normalized.some(card => card.creation !== undefined);
  const hasGateLength = normalized.some(card => card.instrument?.gateLength !== undefined
    || (card.rack && [...card.rack.pads, ...Object.values(card.rack.slices ?? {}), ...Object.values(card.rack.samples ?? {})]
      .some(pad => pad.gateLength !== undefined)))
    || graph?.modulations?.some(link => link.parameter === "gateLength");
  const hasSequencer = normalized.some((thing) => thing.mode === "sequencer" || thing.rack?.sequence);
  const hasEffectRows = normalized.some((thing) => thing.sequencer?.rows.some((row) => row.effect));
  const hasCapturedRows = normalized.some((thing) => thing.sequencer?.rows.some((row) => row.note !== undefined || row.pad !== undefined));
  const hasGroove = normalized.some((thing) => thing.sequencer?.groove
    || thing.sequencer?.rows.some((row) => row.velocities)
    || thing.rack?.sequence?.groove);
  const hasImageSound = normalized.some((thing) => thing.imageSound);
  const hasMergedSound = normalized.some((thing) => thing.mode === "sound");
  const hasLongSequence = normalized.some((thing) => (thing.sequencer?.length ?? 0) > 32 || (thing.rack?.sequence?.length ?? 0) > 32);
  const hasDjSync = normalized.some((thing) => thing.pattern?.djSync || thing.sequencer?.djSync || thing.rack?.sequence?.djSync);
  const groups = normalizeColorGroups(colorGroups);
  const hasMasterEq = !masterEqIsDefault(masterEq);
  const savedScenes = readScenes(scenes, normalized);
  const performance = savedScenes.some(s => s.trigger || s.color || s.quantize)
    || normalized.some(card => card.crossfader || card.stretch || card.loopRecording?.source === "resample"
      || continuousCurve(card) || (card.rack && [
        ...card.rack.pads, ...Object.values(card.rack.slices ?? {}), ...Object.values(card.rack.samples ?? {})
      ].some(continuousCurve)))
    || graph?.reverbs?.some(card => typeof card.settings.impulse !== "string" && continuousCurve(card.settings.impulse));
  const usesChain = hasNestedChain(normalized) || savedScenes.some(scene => scene.bars)
    || normalized.some(card => card.pattern?.columns.some(lane => lane.cells.some(cell => cell.repeats)));
  const extended = savedScenes.some(scene => scene.loopSize) || normalized.some(card => card.pattern?.columns.some(lane => lane.lengthBeats > 64 || lane.cells.some(cell => cell.beats > 64)));
  const hasEuclid = normalized.some((thing) =>
    thing.sequencer?.rows.some((row) => row.euclid) || thing.rack?.sequence?.euclid);
  const modulatorIdSet = new Set(graph?.modulators?.map(({ id }) => id));
  const hasPlayheadModulation = graph?.modulations?.some((link) => !modulatorIdSet.has(link.sourceId));
  const hasExperimental = Boolean(graph?.spectrals?.length || graph?.wavefolders?.length || graph?.repeaters?.length);
  const hasReverseFreqGrain = Boolean(normalized.some((thing) => thing.reversePlayback)
    || graph?.freqShifters?.length || graph?.granularDelays?.length);
  const vocoderIdSet = new Set(graph?.vocoders?.map(({ id }) => id));
  const envelopeIdSet = new Set(graph?.modulators?.filter(({ settings }) => settings.type === "envelope").map(({ id }) => id));
  const hasCarrierEnvelopeLfo = Boolean(graph?.controls?.some(({ targetId }) => vocoderIdSet.has(targetId))
    || graph?.modulations?.some((link) => envelopeIdSet.has(link.sourceId)
      && (link.parameter === "lfoRate" || link.parameter === "lfoDepth")));
  const hasEventEnvelope = Boolean(graph?.eventLinks?.length
    || graph?.modulators?.some(({ settings }) => settings.type === "envelope"));
  const hasSendTimingEvent = normalized.some((thing) => thing.sequencer?.timing
    || thing.rack?.sequence?.timing
    || thing.sequencer?.rows.some((row) => row.effect?.mode === "send" || row.offsets || row.durations))
    || graph?.eventLinks?.some((link) => eventLinkIsV2(link));
  const hasMorphSynthHead = normalized.some((thing) => thing.morph?.autoMutate
    || thing.playheads?.some((head) => head.pitch !== undefined || head.hold || head.speedEnd !== undefined)
    || [thing.morph?.original, ...(thing.morph?.states ?? [])].some((state) => state
      && Object.values(state).some((card) => Object.keys(card.params).some((parameter) => /^macro[1-4]$/.test(parameter)))))
    || graph?.synths?.some(({ settings }) => settings.origin)
    || graph?.modulations?.some((link) => ["morphX", "morphY", "macro1", "macro2", "macro3", "macro4"].includes(link.parameter))
    || graph?.midiCcBindings?.some((binding) => ["morphX", "morphY", "macro1", "macro2", "macro3", "macro4"].includes(binding.parameter));
  const hasLocksCueSpectral = normalized.some((thing) => thing.pattern && patternUsesLocksCue(thing.pattern))
    || normalized.some((thing) => thing.spectralEdits?.some((edit) => edit.kind === "stretch" || edit.kind === "morph"));
  const hasCrossPhysical = Boolean(graph?.crossSynths?.length || graph?.physicals?.length);
  const hasRemainders = Boolean(graph?.buses?.length
    || graph?.noteFxs?.some(({ settings }) => settings.mode === "strum" || settings.strumMs !== undefined || settings.velocityCurve !== undefined)
    || graph?.modulators?.some(({ settings }) => settings.type === "lfo" && (settings.shape === "envelope" || settings.smooth !== undefined)));
  const hasClipDraw = normalized.some((thing) => thing.pattern && patternUsesClipLaunch(thing.pattern))
    || Boolean(graph?.filters.some(({ settings }) => settings.type === "draw" || settings.draw !== undefined))
    || Boolean(graph?.modulations?.some((link) => link.parameter === "drawMorph"));
  const hasPianoRoll = normalized.some((thing) => thing.sequencer?.rows.some((row) => row.roll?.length));
  const version = hasPianoRoll ? PIANO_ROLL_VERSION : hasClipDraw ? CLIP_DRAW_VERSION : hasRemainders ? REMAINDERS_VERSION : hasCrossPhysical ? CROSS_PHYSICAL_VERSION : hasLocksCueSpectral ? CHAIN_LOCKS_CUE_SPECTRAL_VERSION : hasCarrierEnvelopeLfo ? CARRIER_ENVELOPE_LFO_VERSION : graph?.noteFxs?.some(({ settings }) => settings.hold) ? NOTE_HOLD_VERSION : graph?.bypassedWires?.length ? WIRE_BYPASS_VERSION : graph?.freqShifters?.some(({ settings }) => settings.hold) ? FREQ_HOLD_VERSION : normalized.some((thing) => thing.pattern && patternUsesChainV2(thing.pattern)) ? CHAIN_REGION_VERSION : normalized.some((thing) => thing.pattern && patternUsesControls(thing.pattern)) ? CHAIN_CONTROLS_VERSION : normalized.some((thing) => thing.spectralEdits?.length) ? SPECTRAL_EDIT_VERSION : hasReverseFreqGrain ? REVERSE_FREQ_GRAIN_VERSION : hasMorphSynthHead ? MORPH_SYNTH_HEAD_VERSION : hasSendTimingEvent ? SEND_TIMING_EVENT_VERSION : graph?.granulators?.some(({ settings }) => settings.looper || settings.feedback !== undefined) ? LOOPER_GRANULATOR_VERSION : normalized.some((thing) => thing.playheadStart !== undefined) ? PLAYHEAD_START_VERSION : normalized.some((thing) => thing.sectionAutomation) ? SECTION_AUTOMATION_VERSION : graph?.noteFxs?.some(({ settings }) => settings.note !== undefined) ? NOTE_PLAYER_VERSION : normalized.some((thing) => thing.morph) ? MORPH_VERSION : hasExperimental ? EXPERIMENTAL_VERSION : hasEventEnvelope ? EVENT_ENVELOPE_VERSION : hasPlayheadModulation ? PLAYHEAD_MODULATION_VERSION : normalized.some((thing) => thing.playheads?.some((head) => head.phase !== undefined)) ? HEAD_PHASE_VERSION : hasGroove ? GROOVE_VERSION : graph?.noteFxs?.length || graph?.vocoders?.length || graph?.granulators?.some(({ settings }) => settings.sea || settings.swell !== undefined) ? NOTE_FX_VOCODER_VERSION : graph?.synths?.some(({ settings }) => synthUsesLayers(settings)) ? SYNTH_LAYERS_VERSION : hasCapturedRows ? CAPTURED_ROW_VERSION : normalized.some(card => card.device?.panel) ? PANEL_VERSION : hasDevices ? DEVICE_VERSION : graph?.noteEchoes?.length || graph?.midiCcBindings?.length ? PERFORMANCE_CONTROLS_VERSION : graph?.multitaps?.length || graph?.bitcrushes?.length || graph?.noisifies?.length ? BESPOKE_EFFECTS_VERSION : hasEuclid ? EUCLIDEAN_VERSION : graph?.granulators?.length ? GRANULATOR_VERSION : graph?.shufflers?.length ? SHUFFLER_VERSION : normalized.some((thing) => thing.overdubMode || thing.overdubs?.some((entry) => entry.layerSourceId || entry.layerMode)) ? OVERDUB_LAYERS_VERSION : normalized.some((thing) => thing.scenePinned) ? SCENE_PIN_VERSION : graph?.synths?.length ? SYNTH_VERSION : graph?.duckers?.some(({ settings }) => duckerUsesRhythm(settings)) ? RHYTHM_DUCKER_VERSION : graph?.recorders?.length ? RECORDER_VERSION : normalized.some((thing) => thing.playheads?.length) ? PLAYHEADS_VERSION : graph?.tapes?.length || normalized.some((thing) => thing.tempo?.linkRatio !== undefined) ? TAPE_VERSION : hasEffectRows ? EFFECT_SEQUENCER_VERSION : graph?.resonators?.length ? RESONATOR_VERSION : extended ? ARRANGEMENT_VERSION : usesChain ? CHAIN_VERSION : performance ? PERFORMANCE_VERSION : savedScenes.length ? SCENE_VERSION : hasMergedSound ? MERGED_SOUND_VERSION
    : hasImageSound ? IMAGE_SOUND_VERSION
    : hasLongSequence ? LONG_SEQUENCE_VERSION
    : hasMasterEq ? MASTER_EQ_VERSION
    : groups ? COLOR_GROUPS_VERSION
    : hasDjSync ? DJ_SYNC_VERSION
    : hasSequencer ? SEQUENCER_VERSION
    : graph?.eqs?.length ? EQ_VERSION
    : hasGateLength ? GATE_LENGTH_VERSION
    : graph?.noteLinks?.length ? NOTE_WIRES_VERSION
    : hasMasterVolume ? MASTER_VOLUME_VERSION
    : hasCreationState ? CREATION_STATE_VERSION
    : hasCreationKnobs ? CREATION_CARD_VERSION
    : usesExpandedModulation(graph) ? EXPANDED_MODULATION_VERSION
    : usesMultiRouting(graph) ? MULTI_ROUTING_VERSION
    : hasLimiter ? LIMITER_VERSION
    : routingEffects(graph).some(card => card.settings.outputGainDb !== undefined) ? EFFECT_GAIN_VERSION
    : normalized.some((thing) => thing.pattern && patternNeedsColumnsFormat(thing.pattern)) ? PATTERN_COLUMNS_VERSION
    : normalized.some((thing) => thing.mode === "pattern") ? PATTERN_CARD_VERSION
    : usesCreativeFilters(graph) ? CREATIVE_FILTER_VERSION
    : usesExtendedFilterLfo(graph) ? EXTENDED_FILTER_LFO_VERSION
    : hasPadMix ? PAD_MIX_VERSION
    : graph?.modulations?.some(link => link.parameter === "pan" || link.parameter === "width") ? STEREO_MODULATION_VERSION
    : normalized.some(card => card.loopCrossfadeMs !== undefined) ? LOOP_CROSSFADE_VERSION
    : graph?.dynamics?.length ? DYNAMICS_VERSION
    : (hasPadBookmarks || normalized.some(card => card.width !== undefined)) ? STEREO_WIDTH_VERSION
    : normalized.some(card => card.samplePitch !== undefined) ? SAMPLE_PITCH_VERSION
    : hasCurves ? FADE_CURVE_VERSION
    : graph?.modulations?.some(link => link.strength !== undefined || link.inverted !== undefined) ? MODULATION_AMOUNT_VERSION
    : hasBookmarks ? BOOKMARK_VERSION
    : graph?.reverbs?.some(card => card.settings.dry !== undefined) ? INDEPENDENT_REVERB_VERSION
    : hasCardMix ? CARD_MIX_VERSION
    : variablePatterns ? VARIABLE_PATTERN_VERSION
    : hasPadLoops ? PAD_LOOP_VERSION
    : graph?.modulators?.length ? MODULATION_VERSION
    : graph?.duckers?.length ? CONTROL_VERSION
    : graph?.reverbs?.length ? REVERB_VERSION
    : graph?.delays?.length ? DELAY_VERSION
    : normalized.some(({ rack }) => rack?.slices !== undefined) ? INDEPENDENT_SLICES_VERSION
    : hasFilterChains ? FILTER_CHAIN_VERSION
    : hasSyncGroups ? SYNC_GROUP_VERSION
    : normalized.some((thing) => thing.tempo?.beatOrigin !== undefined) ? BEAT_ORIGIN_VERSION
    : normalized.some((thing) => thing.tempo?.linkReferenceId) ? LINK_SYNC_VERSION
    : normalized.some((thing) => thing.tempo?.offsetBeats) ? BEAT_OFFSET_VERSION
    : hasRackDefaults ? RACK_DEFAULTS_VERSION : hasNoteVoices ? NOTE_VOICE_VERSION : hasSampleFades ? SAMPLE_FADES_VERSION
    : hasMidiRecord ? MIDI_RECORD_VERSION : hasLoopControls ? LOOP_MIDI_VERSION : hasOverdubs ? OVERDUB_VERSION : graph ? ROUTING_VERSION
    : hasSlots ? SOURCE_SLOTS_VERSION : hasRack ? RACK_VERSION : hasTempo ? TEMPO_VERSION
    : normalized.some((thing) => thing.mode === "instrument") ? INSTRUMENT_VERSION : SAMPLER_VERSION;
  const manifest: ProjectManifest = {
    format: PROJECT_FORMAT,
    version,
    createdAt: new Date().toISOString(),
    // Pattern columns write the columns shape (format 40); older shapes
    // (38 flat entries, 39 rows) still load and migrate.
    soundThings: normalized.map((thing) => thing.pattern
      ? { ...thing, pattern: patternSettingsForProject(thing.pattern) as StoredSoundThing["pattern"] }
      : thing),
    audioSources,
    ...(version >= TEMPO_VERSION && { masterBpm }),
    ...(version >= LIMITER_VERSION && hasLimiter && { masterLimiter }),
    ...(graph && { routing: graph }),
    ...(groups && { colorGroups: groups }),
    ...(savedScenes.length && { scenes: savedScenes }),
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
  if (parsed.version !== SAMPLER_VERSION && parsed.version !== INSTRUMENT_VERSION && parsed.version !== TEMPO_VERSION && parsed.version !== RACK_VERSION
    && parsed.version !== SOURCE_SLOTS_VERSION && parsed.version !== ROUTING_VERSION && parsed.version !== OVERDUB_VERSION
    && parsed.version !== LOOP_MIDI_VERSION && parsed.version !== MIDI_RECORD_VERSION && parsed.version !== SAMPLE_FADES_VERSION
    && parsed.version !== NOTE_VOICE_VERSION && parsed.version !== RACK_DEFAULTS_VERSION && parsed.version !== BEAT_OFFSET_VERSION
    && parsed.version !== LINK_SYNC_VERSION && parsed.version !== BEAT_ORIGIN_VERSION && parsed.version !== SYNC_GROUP_VERSION
    && parsed.version !== FILTER_CHAIN_VERSION && parsed.version !== INDEPENDENT_SLICES_VERSION && parsed.version !== DELAY_VERSION
    && parsed.version !== REVERB_VERSION && parsed.version !== CONTROL_VERSION && parsed.version !== MODULATION_VERSION
    && parsed.version !== PAD_LOOP_VERSION && parsed.version !== VARIABLE_PATTERN_VERSION && parsed.version !== CARD_MIX_VERSION && parsed.version !== INDEPENDENT_REVERB_VERSION && parsed.version !== BOOKMARK_VERSION && parsed.version !== MODULATION_AMOUNT_VERSION && parsed.version !== FADE_CURVE_VERSION && parsed.version !== SAMPLE_PITCH_VERSION
    && parsed.version !== STEREO_WIDTH_VERSION && parsed.version !== DYNAMICS_VERSION && parsed.version !== LOOP_CROSSFADE_VERSION && parsed.version !== STEREO_MODULATION_VERSION && parsed.version !== PAD_MIX_VERSION && parsed.version !== EXTENDED_FILTER_LFO_VERSION && parsed.version !== CREATIVE_FILTER_VERSION && parsed.version !== PATTERN_CARD_VERSION && parsed.version !== PATTERN_ROWS_VERSION && parsed.version !== PATTERN_COLUMNS_VERSION && parsed.version !== EFFECT_GAIN_VERSION && parsed.version !== LIMITER_VERSION && parsed.version !== MULTI_ROUTING_VERSION && parsed.version !== EXPANDED_MODULATION_VERSION && parsed.version !== CREATION_CARD_VERSION && parsed.version !== CREATION_STATE_VERSION && parsed.version !== MASTER_VOLUME_VERSION && parsed.version !== NOTE_WIRES_VERSION && parsed.version !== GATE_LENGTH_VERSION && parsed.version !== EQ_VERSION && parsed.version !== SEQUENCER_VERSION && parsed.version !== DJ_SYNC_VERSION && parsed.version !== COLOR_GROUPS_VERSION && parsed.version !== MASTER_EQ_VERSION && parsed.version !== LONG_SEQUENCE_VERSION && parsed.version !== IMAGE_SOUND_VERSION && parsed.version !== MERGED_SOUND_VERSION && parsed.version !== SCENE_VERSION && parsed.version !== PERFORMANCE_VERSION && parsed.version !== CHAIN_VERSION && parsed.version !== ARRANGEMENT_VERSION && parsed.version !== RESONATOR_VERSION && parsed.version !== EFFECT_SEQUENCER_VERSION && parsed.version !== TAPE_VERSION && parsed.version !== PLAYHEADS_VERSION && parsed.version !== RECORDER_VERSION && parsed.version !== RHYTHM_DUCKER_VERSION && parsed.version !== SYNTH_VERSION && parsed.version !== SCENE_PIN_VERSION && parsed.version !== OVERDUB_LAYERS_VERSION && parsed.version !== SHUFFLER_VERSION && parsed.version !== GRANULATOR_VERSION && parsed.version !== EUCLIDEAN_VERSION && parsed.version !== BESPOKE_EFFECTS_VERSION && parsed.version !== PERFORMANCE_CONTROLS_VERSION && parsed.version !== DEVICE_VERSION && parsed.version !== PANEL_VERSION && parsed.version !== CAPTURED_ROW_VERSION && parsed.version !== SYNTH_LAYERS_VERSION && parsed.version !== NOTE_FX_VOCODER_VERSION && parsed.version !== GROOVE_VERSION && parsed.version !== HEAD_PHASE_VERSION && parsed.version !== PLAYHEAD_MODULATION_VERSION && parsed.version !== EVENT_ENVELOPE_VERSION && parsed.version !== EXPERIMENTAL_VERSION && parsed.version !== MORPH_VERSION && parsed.version !== NOTE_PLAYER_VERSION && parsed.version !== SECTION_AUTOMATION_VERSION && parsed.version !== PLAYHEAD_START_VERSION && parsed.version !== LOOPER_GRANULATOR_VERSION && parsed.version !== SEND_TIMING_EVENT_VERSION && parsed.version !== MORPH_SYNTH_HEAD_VERSION && parsed.version !== REVERSE_FREQ_GRAIN_VERSION && parsed.version !== SPECTRAL_EDIT_VERSION && parsed.version !== CHAIN_CONTROLS_VERSION && parsed.version !== CHAIN_REGION_VERSION && parsed.version !== FREQ_HOLD_VERSION && parsed.version !== WIRE_BYPASS_VERSION && parsed.version !== NOTE_HOLD_VERSION && parsed.version !== CARRIER_ENVELOPE_LFO_VERSION && parsed.version !== CHAIN_LOCKS_CUE_SPECTRAL_VERSION && parsed.version !== CROSS_PHYSICAL_VERSION && parsed.version !== REMAINDERS_VERSION && parsed.version !== CLIP_DRAW_VERSION && parsed.version !== PIANO_ROLL_VERSION) {
    throw new Error(`This project uses an unsupported format version (${String(parsed.version)}).`);
  }
  if (parsed.version >= TEMPO_VERSION && !isBpm(parsed.masterBpm)) throw new Error("This project has an invalid master tempo.");
  if (parsed.colorGroups !== undefined && (parsed.version < COLOR_GROUPS_VERSION || !normalizeColorGroups(parsed.colorGroups))) {
    throw new Error("Named color groups require project format 53.");
  }
  if (parsed.masterEq !== undefined && parsed.version < MASTER_EQ_VERSION) {
    throw new Error("Master EQ requires project format 54.");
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
  const soundThings = validateSoundThings(parsed.soundThings, parsed.version);
  if (new Set(soundThings.map((thing) => thing.id)).size !== soundThings.length) {
    throw new Error("This project contains duplicate sound-thing IDs.");
  }
  validateLoopLinks(soundThings, parsed.version >= SYNC_GROUP_VERSION);
  validatePatternReferences(soundThings);
  validateSequencerReferences(soundThings);
  const bindings = soundThings.flatMap((thing) => Object.values(thing.midiBindings ?? {}).map(midiTriggerKey));
  if (new Set(bindings).size !== bindings.length) throw new Error("This project contains duplicate loop MIDI bindings.");
  const routing = parsed.version === ROUTING_VERSION || (parsed.version > ROUTING_VERSION && parsed.routing !== undefined)
    ? validateRoutingForCards(parsed.routing, soundThings, parsed.version >= FILTER_CHAIN_VERSION, parsed.version >= DELAY_VERSION,
      parsed.version >= REVERB_VERSION, parsed.version >= CONTROL_VERSION, parsed.version >= MODULATION_VERSION, parsed.version >= DYNAMICS_VERSION,
      parsed.version >= MULTI_ROUTING_VERSION, parsed.version >= EXPANDED_MODULATION_VERSION, parsed.version >= NOTE_WIRES_VERSION,
      parsed.version >= EQ_VERSION, parsed.version >= RESONATOR_VERSION, parsed.version >= TAPE_VERSION, parsed.version >= RECORDER_VERSION, parsed.version >= SYNTH_VERSION, parsed.version >= SHUFFLER_VERSION, parsed.version >= GRANULATOR_VERSION, parsed.version >= BESPOKE_EFFECTS_VERSION, parsed.version >= PERFORMANCE_CONTROLS_VERSION, parsed.version >= NOTE_FX_VOCODER_VERSION, parsed.version >= PLAYHEAD_MODULATION_VERSION, parsed.version >= EVENT_ENVELOPE_VERSION, parsed.version >= EXPERIMENTAL_VERSION, parsed.version >= CROSS_PHYSICAL_VERSION, parsed.version >= REMAINDERS_VERSION) : undefined;
  // Effect rows may reference a deleted effect (shown as missing,
  // like sound rows); only the format gate above applies.
  if (parsed.version < NOTE_PLAYER_VERSION && routing?.noteFxs?.some(({ settings }) => settings.note !== undefined)) {
    throw new Error("Note Player root note requires project format 87.");
  }
  if (parsed.version < EXPERIMENTAL_VERSION && (routing?.spectrals?.length || routing?.wavefolders?.length || routing?.repeaters?.length)) {
    throw new Error("Spectral delay, Wavefolder and Buffer repeater require project format 85.");
  }
  if (parsed.version < CARRIER_ENVELOPE_LFO_VERSION) {
    const vocoderIds = new Set(routing?.vocoders?.map(({ id }) => id));
    const envelopeIds = new Set(routing?.modulators?.filter(({ settings }) => settings.type === "envelope").map(({ id }) => id));
    if (routing?.controls?.some(({ targetId }) => vocoderIds.has(targetId))
      || routing?.modulations?.some((link) => envelopeIds.has(link.sourceId)
        && (link.parameter === "lfoRate" || link.parameter === "lfoDepth"))) {
      throw new Error("Vocoder external carrier and Envelope to LFO require project format 100.");
    }
  }
  if (parsed.version < CLIP_DRAW_VERSION && (routing?.filters.some(({ settings }) =>
      settings.type === "draw" || settings.draw !== undefined)
    || routing?.modulations?.some((link) => link.parameter === "drawMorph"))) {
    throw new Error("Draw freeform filter requires project format 104.");
  }
  if (parsed.version < REMAINDERS_VERSION && (routing?.buses?.length
    || routing?.noteFxs?.some(({ settings }) => settings.mode === "strum" || settings.strumMs !== undefined || settings.velocityCurve !== undefined)
    || routing?.modulators?.some(({ settings }) => settings.type === "lfo" && (settings.shape === "envelope" || settings.smooth !== undefined)))) {
    throw new Error("Bus, Strum/velocity and LFO envelope/smooth require project format 103.");
  }
  if (parsed.version < CROSS_PHYSICAL_VERSION && (routing?.crossSynths?.length || routing?.physicals?.length)) {
    throw new Error("Cross-synthesis and Physical modeling require project format 102.");
  }
  if (parsed.version < NOTE_HOLD_VERSION && routing?.noteFxs?.some(({ settings }) => settings.hold)) {
    throw new Error("Note Player Hold requires project format 99.");
  }
  if (parsed.version < WIRE_BYPASS_VERSION && routing?.bypassedWires?.length) {
    throw new Error("Bypassed wires require project format 98.");
  }
  if (parsed.version < FREQ_HOLD_VERSION && routing?.freqShifters?.some(({ settings }) => settings.hold)) {
    throw new Error("Frequency shifter Hold requires project format 97.");
  }
  if (parsed.version < REVERSE_FREQ_GRAIN_VERSION
    && (routing?.freqShifters?.length || routing?.granularDelays?.length)) {
    throw new Error("Frequency shifter and Granular delay require project format 93.");
  }
  if (parsed.version < EVENT_ENVELOPE_VERSION && (routing?.eventLinks?.length
    || routing?.modulators?.some(({ settings }) => settings.type === "envelope"))) {
    throw new Error("Envelope followers and event wires require project format 84.");
  }
  if (parsed.version < DEVICE_VERSION && (soundThings.some((card) => card.device || card.deviceParentId)
    || routingEffects(routing).some((card) => card.deviceParentId)
    || routing?.modulators?.some((card) => card.deviceParentId))) {
    throw new Error("Nested devices require project format 76.");
  }
  validateDevices(soundThings, routing);
  if (parsed.version < PERFORMANCE_CONTROLS_VERSION && (routing?.noteEchoes?.length || routing?.midiCcBindings?.length)) {
    throw new Error("NoteEcho and MIDI CC bindings require project format 75.");
  }
  if (parsed.version < BESPOKE_EFFECTS_VERSION && (routing?.multitaps?.length || routing?.bitcrushes?.length || routing?.noisifies?.length)) {
    throw new Error("Multitap, Bitcrush and Noisify require project format 74.");
  }
  if (parsed.version < GRANULATOR_VERSION && routing?.granulators?.length) {
    throw new Error("Granulator requires project format 72.");
  }
  if (parsed.version < SHUFFLER_VERSION && routing?.shufflers?.length) {
    throw new Error("BufferShuffler requires project format 71.");
  }
  if (parsed.version < SYNTH_VERSION && routing?.synths?.length) {
    throw new Error("Synth requires project format 68.");
  }
  if (parsed.version < MORPH_SYNTH_HEAD_VERSION && (soundThings.some((thing) => thing.morph?.autoMutate
    || thing.playheads?.some((head) => head.pitch !== undefined || head.hold || head.speedEnd !== undefined)
    || [thing.morph?.original, ...(thing.morph?.states ?? [])].some((state) => state
      && Object.values(state).some((card) => Object.keys(card.params).some((parameter) => /^macro[1-4]$/.test(parameter)))))
    || routing?.synths?.some(({ settings }) => settings.origin)
    || routing?.modulations?.some((link) => ["morphX", "morphY", "macro1", "macro2", "macro3", "macro4"].includes(link.parameter))
    || routing?.midiCcBindings?.some((binding) => ["morphX", "morphY", "macro1", "macro2", "macro3", "macro4"].includes(binding.parameter)))) {
    throw new Error("Morph XY/macros, synth origin and head pitch/hold require project format 92.");
  }
  if (parsed.version < SEND_TIMING_EVENT_VERSION && (soundThings.some((thing) => thing.sequencer?.timing
    || thing.rack?.sequence?.timing
    || thing.sequencer?.rows.some((row) => row.effect?.mode === "send" || row.offsets || row.durations))
    || routing?.eventLinks?.some((link) => eventLinkIsV2(link)))) {
    throw new Error("Send rows, timing feel and event wires v2 require project format 91.");
  }
  if (parsed.version < LOOPER_GRANULATOR_VERSION
    && routing?.granulators?.some(({ settings }) => settings.looper || settings.feedback !== undefined)) {
    throw new Error("LooperGranulator requires project format 90.");
  }
  if (parsed.version < NOTE_FX_VOCODER_VERSION && (routing?.noteFxs?.length || routing?.vocoders?.length
    || routing?.granulators?.some(({ settings }) => settings.sea || settings.swell !== undefined))) {
    throw new Error("Arpeggiator, Vocoder and SeaOfGrains require project format 80.");
  }
  if (parsed.version < SYNTH_LAYERS_VERSION && routing?.synths?.some(({ settings }) => synthUsesLayers(settings))) {
    throw new Error("Synth noise/transient layers require project format 79.");
  }
  if (parsed.version < SCENE_PIN_VERSION && soundThings.some((thing) => thing.scenePinned)) {
    throw new Error("Scene-pinned cards require project format 69.");
  }
  if (parsed.version < RHYTHM_DUCKER_VERSION && routing?.duckers?.some(({ settings }) => duckerUsesRhythm(settings))) {
    throw new Error("Rhythm ducker requires project format 67.");
  }
  if (parsed.version < RECORDER_VERSION && routing?.recorders?.length) {
    throw new Error("Recorder requires project format 66.");
  }
  if (parsed.version < TAPE_VERSION && routing?.tapes?.length) {
    throw new Error("Tape requires project format 64.");
  }
  if (parsed.version < RESONATOR_VERSION && routing?.resonators?.length) {
    throw new Error("Resonator requires project format 62.");
  }
  if (parsed.version < EQ_VERSION && routing?.eqs?.length) {
    throw new Error("EQ requires project format 50.");
  }
  if (parsed.version < GATE_LENGTH_VERSION && routing?.modulations?.some(link => link.parameter === "gateLength")) {
    throw new Error("Gate length requires project format 49.");
  }
  if (parsed.version < NOTE_WIRES_VERSION && routing?.noteLinks?.length) {
    throw new Error("Note wires require project format 48.");
  }
  if (parsed.version < EXPANDED_MODULATION_VERSION && usesExpandedModulation(routing)) {
    throw new Error("Expanded modulation requires project format 44.");
  }
  if (parsed.version < MULTI_ROUTING_VERSION && usesMultiRouting(routing)) {
    throw new Error("Multiple outputs and feedback require project format 43.");
  }
  if (parsed.version < LIMITER_VERSION && (routing?.dynamics?.some(card => card.settings.type === "limiter") || parsed.masterLimiter !== undefined)) {
    throw new Error("Limiter requires project format 42.");
  }
  if (parsed.version < MASTER_VOLUME_VERSION && (parsed.masterLimiter as MasterLimiterSettings | undefined)?.volumeDb !== undefined) {
    throw new Error("Master volume requires project format 47.");
  }
  if (parsed.masterLimiter !== undefined && !isMasterLimiterSettings(parsed.masterLimiter)) {
    throw new Error("This project has invalid master limiter settings.");
  }
  if (parsed.version < EFFECT_GAIN_VERSION && routingEffects(routing).some(card => card.settings.outputGainDb !== undefined)) {
    throw new Error("Effect gain requires project format 41.");
  }
  if (parsed.version < CREATIVE_FILTER_VERSION && usesCreativeFilters(routing)) throw new Error("Creative filters require project format 37.");
  if (parsed.version < EXTENDED_FILTER_LFO_VERSION && usesExtendedFilterLfo(routing)) {
    throw new Error("Extended filters and random LFO shapes require project format 36.");
  }
  if (parsed.version < STEREO_MODULATION_VERSION && routing?.modulations?.some(link => link.parameter === "pan" || link.parameter === "width")) {
    throw new Error("Stereo modulation requires project format 34.");
  }
  if (parsed.version < FADE_CURVE_VERSION && routing?.reverbs?.some(card => typeof card.settings.impulse !== "string" && hasFadeCurves(card.settings.impulse))) {
    throw new Error("Fade curves require project format 29.");
  }
  if (parsed.version < MODULATION_AMOUNT_VERSION && routing?.modulations?.some(link => link.strength !== undefined || link.inverted !== undefined)) {
    throw new Error("Modulation strength and direction require project format 28.");
  }
  if (parsed.version < BOOKMARK_VERSION && (routingEffects(routing).some(card => card.bookmarks)
    || routing?.modulators?.some(card => card.bookmarks))) {
    throw new Error("Knob bookmarks require project format 27.");
  }
  if (parsed.version < INDEPENDENT_REVERB_VERSION && routing?.reverbs?.some(card => card.settings.dry !== undefined)) {
    throw new Error("Independent reverb gains require project format 26.");
  }
  if (parsed.version < CARD_MIX_VERSION && (routingEffects(routing).some(card => card.color) || routing?.modulators?.some(card => card.color))) {
    throw new Error("Card colors require project format 25.");
  }
  if (parsed.version < VARIABLE_PATTERN_VERSION && routing?.modulators?.some(({ settings }) =>
    settings.type === "pattern" && settings.steps.length !== patternSteps)) {
    throw new Error("Variable automation resolution requires project format 24.");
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
    ...(parsed.version >= TEMPO_VERSION && { masterBpm: parsed.masterBpm as number }),
    ...(parsed.masterLimiter !== undefined && { masterLimiter: parsed.masterLimiter as MasterLimiterSettings }),
    ...(routing && { routing }),
    ...(parsed.version >= SCENE_VERSION && parsed.scenes !== undefined && { scenes: readScenes(parsed.scenes, soundThings) }),
    ...(parsed.colorGroups !== undefined && { colorGroups: normalizeColorGroups(parsed.colorGroups) }),
    ...(parsed.masterEq !== undefined && { masterEq: parsed.masterEq as EqSettings }),
    ...(embeddedTheme && { theme: embeddedTheme }),
  };
}
