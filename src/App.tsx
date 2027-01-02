import { useCardMeasurement } from "./components/useCardMeasurement";
import { applyDeviceMacro, changeMacroTarget, changePanel, editDeviceMacro, withMacroTarget, type TargetEdit } from "./deviceControls";
import { useCanvasMixer } from "./useCanvasMixer";
import type { SoundThingData, SoundThingNode } from "./cardTypes";
import { parameterTarget, availableTargetParameters, applyParameterPositionToData, currentParameterPosition, captureMorphState, morphCaptureCard, applyMorphCardState, macroRangeFor } from "./cardParameters";
import { sameTempoClock, changedBeatPlacement, sampleLoopTempo, runningLoopTempo, loopPlaybackBpm,
  cardTempoRate, proposedSyncLink, reconcileLinkedLoops } from "./audio/loopTiming";
import { CrossfaderCard } from "./components/CrossfaderCard";
import { blendGains, deckForCard, type DeckSettings } from "./audio/crossfader";
import { MorphCard } from "./components/MorphCard";
import { MacroXyCard } from "./components/MacroXyCard";
import { defaultMacroXy, macroAssignments, normalizeMacroXy, remapMacroXy, type MacroTarget, type MacroXyAction, type MacroXySettings } from "./audio/macroXy";
import { blendMorphStates, defaultMorph, morphStateStats, mutateMorphState, remapMorph, type MorphAction, type MorphSettings, type MorphState } from "./audio/morph";
import DeviceCard from "./components/DeviceCard";
import { canvasRouting, snapshotKey, storedSoundThings } from "./storage/canvasSnapshot";
import { cleanDeviceRefs, playingDevices, sameCardContent } from "./canvasState";
import { isCanvasOnlyChange } from "./stateBoundary";
import { timerScheduler as scheduler } from "./audio/scheduler";
import { panelKinds, panelSlots, type PanelSlot, defaultDevice, deviceDescendants, deviceRepresentative, remapDevice, type MacroParameter } from "./audio/device";
import { blockedChildren, chainEdges, reachable } from "./audio/chainGraph";
import { ScenePanel } from "./components/ScenePanel";
import { nextScene, sceneRange, variationOffset, withSceneRange, readScenes, type Scene } from "./audio/scenes";
import { activeThemeName, importPortableTheme, includeThemeInProject, portableTheme, readThemes, themeEvent, themeStorageKey, writeThemes, type CanvasBackground, type PortableTheme } from "./themes";
import CardOverview, { noteGestureViewportMove, noteViewportMoveEnd, noteViewportMoveStart, OverviewContext, useOverview } from "./components/CardOverview";
import RangeSlider from "./components/RangeSlider";
import CanvasPoles from "./components/CanvasPoles";
import CanvasTiles from "./components/CanvasTiles";
import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  SelectionMode,
  ReactFlowProvider,
  useReactFlow,
  useNodesInitialized,
  type Connection,
  type Edge,
  type NodeChange,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import { createContext, lazy, memo, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from "react";
import {
  describeAudio,
  disposeAudioEngine,
  ensureAudioSource,
  fadeOutSoundThing,
  prefetchAudioSource,
  registerLazyAudioSource,
  subscribeToDecodedAudio,
  getDecodedAudio,
  getFreeLoopPlaybackRate,
  getSoundThingPlayhead,
  getSoundThingPlayheads,
  masterBeatPhase,
  masterTimeAtBeat,
  msUntilQuantizedLaunch,
  setLoopBend,
  setLoopDrift,
  hasAudioInUse,
  normalizePlaybackSettings,
  stopAllAudioEngine,
  pauseSoundThing,
  playSoundThing,
  seekSoundThing,
  prepareAudioSource,
  readBeatAlignment,
  readInstrumentPlaying,
  releaseAudioSources,
  resumeAudioEngine,
  retainAudioSource,
  setMasterTempo,
  setMasterMeter,
  setRecordingLatencyMs,
  measuredOutputLatencyMs,
  startMetronome,
  setMetronomeVolume,
  stopMetronome,
  updateDrumRackMix,
  stopDrumRack,
  stopSoundThing,
  subscribeToNoteActivity,
  swapLoopAudio,
  synchronizeLinkedLoop,
  transitionLoopSync,
  readSyncPhase,
  triggerDrumPad,
  updateSoundThingBeatTiming,
  updateSoundThingSettings,
  type LazyAudioSource,
  type PlaybackSettings,
  type PreparedAudioSource,
} from "./audio/engine";
import { largeAudioSize } from "./audio/importSize";
import { maxCardRate, maxLoopCrossfadeMs, maxPlaybackRate, minCardRate, minPlaybackRate, normalizeSampleFades, type SampleFades } from "./audio/playback";
import { prepareLoopBuffer } from "./audio/loopBuffer";
import { defaultPlayhead, maxExtraPlayheads, playheadColors, type ExtraPlayhead } from "./audio/playheads";
import { reverseSectionAutomation, shiftSectionAutomation } from "./audio/sectionAutomation";
import { reverseSpectralEdits, shiftSpectralEdits, shiftSpectralEditsAfter } from "./audio/spectralEdit";
import { extractLayerDifference, maxOverdubs, renderOverdub, type OverdubMode, type OverdubSource } from "./audio/overdub";
import { allLoopMidiActions, loopMidiActions, midiTriggerKey, recordMidiActions, type LoopMidiAction, type MidiTrigger } from "./audio/loopMidi";
import { defaultBlankLoop, type BlankLoopSettings } from "./audio/loopRecordingSettings";
import { auditionRegion, clearCardParameterLocks, clearRouteSendGates, muteMasterSends, readCardLevel, setCardParameterLock, setResonatorNotes, setRouteSendGate, synthNote, effectNote } from "./audio/cardMixer";
import { cardColorHex, cardColors, defaultStereoWidth, maxSamplePitch, maxStereoWidth, normalizeColorGroups, type CardColor, type CardMix, type ColorGroups, type KnobBookmarks } from "./audio/cardPresentation";
import CardHeading, { CardIdentity } from "./components/CardHeading";
import { canConnectSignal, defaultDelay, defaultDucker, defaultFilter, eventLinkKey, eventTriggerLabel, normalizeEventLink, noteLinkTargets, routingEffects, signalOutputs,
  type EffectSettings, type EventLink, type RoutingGraph, type StoredEffect } from "./audio/routing";
import { acceptsModulation, defaultEnvelope, defaultLfo, defaultPattern, modulationRouteKey, modulationTargetKey, parameterRegistry,
  type ModulationTarget, type ModulatorSettings, type ParameterId, type StoredModulator } from "./audio/modulation";
import { defaultReverb, type ReverbImpulse } from "./audio/reverb";
import { appendCard, canvasDotOffset, canvasDotSize, canvasGridPitch, constrainCardMoves, defaultCardWidth, rackCardWidth, wideCardWidth, resolveArrangeOverlaps, separateMeasuredCards, snapCardsToGrid, snapCardsToPoles, snapToGrid, snapToPoles, canvasPolePitch, chainCardWidth } from "./cardLayout";
import { EditHistory, type HistoryDirection } from "./editHistory";
import { defaultInstrument, normalizeInstrumentSettings, type InstrumentSettings } from "./audio/instrumentSettings";
import { normalizeDrumRack, padsPerPage, padStepAction, padTriggerMode, padVoiceSettings, rackPadCount, rackPadSequence, rackSlice, rackTempoRate, sameRackVoiceSettings, sliceRack, type DrumRackSettings, type PadTriggerMode } from "./audio/drumRack";
import { createSilence, encodeWave, generateWave, joinWithSilence, maxParts, rebaseAudioParts, renderAudioRange, renderParts,
  renderNormalizedAudio, renderSequence, renderDrawnAudio, renderSilencedAudio, rangeAfterGap, splitSequenceForSilence, trimSilenceRange,
  type AudioEdit, type AudioRegion, type WaveShape } from "./audio/sampleEditing";
import { applyModulatedVoice, openInstrumentBank, useInstrumentPlayer, type PlayTarget } from "./audio/useInstrumentPlayer";
import { readModulationFeedback } from "./audio/modulationEngine";
import { useMidiInput } from "./audio/useMidiInput";
import { isMidiFileName, midiNotesToRoll, parseMidiFile, writeMidiFile, type MidiExportTrack, type MidiFileNote } from "./audio/midiFile";
import { detectTempo, tempoDetectThreshold, type DetectedTempo } from "./audio/tempoDetect";
import { knownTempo, type KnownTempo } from "./audio/knownTempo";
import { bpmFromLoopLength, defaultBpm, defaultTimeSignature, deriveLoopTempo, isBeatOrigin, linkRatios, loopBeatsFor, meterBeatsPerBar, normalizeTimeSignature, playbackBpmsMatch, resolveBeatOrigin, tapTempoBpm, tapTempoResetMs, timeSignatureLabel, timeSignatures, type SampleTempo, type TimeSignature } from "./audio/tempo";
import InstrumentControls from "./components/InstrumentControls";
import DrumRack from "./components/DrumRack";
import PatternCard, { patternSourcesContext, type PatternSource } from "./components/PatternCard";
import DjSyncStrip, { SyncPhaseMeter } from "./components/DjSyncStrip";
import SequencerCard from "./components/SequencerCard";
import EmbeddedSequence from "./components/EmbeddedSequence";
import { normalizeSequencerSettings, rackPadHasRoll, rackRollNotePad, rackRollNotePitch, rackPadLength, rackPadsAtStep, sequencerRowAudible, sequencerRowLength, sequencerRowStepSounds, advanceSequencerStep, stepSeconds, timingStepDelayMs, type SequencerRow, type SequencerSettings } from "./audio/sequencer";
import { extractGroove } from "./audio/groove";
import { analyzeSound, type SoundFeatures } from "./audio/similarSounds";
import { applyEffectLock, defaultEffectParameter } from "./audio/effectSequencer";
import { addPatternColumn, updatePatternCellBeats, expandPatternColumn, normalizePatternSettings, patternBpm, patternEverySounds, patternStepSeconds, patternStructure, patternTotalBeats, chainRange, seededChanceRoll, type PatternSettings } from "./audio/patternCard";
import { capturePrintedOutput, printChainIds, printTailSeconds, printTerminalIds } from "./audio/printToSound";
import { nextBranch, remapLinkedTransform, type LinkedTransformAction } from "./audio/linkedTransform";
import { encodeExport, exportFileName, type ExportFormat } from "./audio/exportAudio";
import { offlineUnsupported, renderOffline, type OfflineCard } from "./audio/offlineExport";
import { planOfflineEvents } from "./audio/offlineEvents";
import { zipSync } from "fflate";
import EmptySound from "./components/EmptySound";
import { buildDemoWorkspace } from "./demoProject";
import { defaultCreationState, normalizeCreationState, type CreationState } from "./audio/creationState";
import { randomizedCard, type RandomizeMode } from "./audio/randomize";
import { canClearCard, clearedCard } from "./audio/clearCard";
import { imageSoundModes, imageToSound, isImageFile, regenerateImageSound, type ImageSoundMode, type ImageSoundSettings } from "./audio/imageSound";
import CardKnob, { knobMenuEvent, type KnobMenuDetail } from "./components/CardKnob";
import FadeControls from "./components/FadeControls";
import { OverdubControl } from "./components/LoopCaptureControl";
import LoopMidiControl, { loopMidiContext } from "./components/LoopMidiControl";
import { loopCaptureContext } from "./components/loopCaptureContext";
import { useLoopCapture } from "./components/useLoopCapture";
import type { LoopTake } from "./audio/loopCapture";
import FilterCard from "./components/FilterCard";
import { DelayCard, OutputPicker } from "./components/EffectCard";
import ReverbCard from "./components/ReverbCard";
import DuckerCard from "./components/DuckerCard";
import DynamicsCard from "./components/DynamicsCard";
import EqCard from "./components/EqCard";
import ResonatorCard from "./components/ResonatorCard";
import { defaultResonator } from "./audio/resonator";
import TapeCard from "./components/TapeCard";
import { defaultTape } from "./audio/tape";
import ShufflerCard from "./components/ShufflerCard";
import { defaultShuffler } from "./audio/shuffler";
import GranulatorCard from "./components/GranulatorCard";
import { defaultGranulator } from "./audio/granulator";
import { BitcrushCard, MultitapCard, NoisifyCard } from "./components/BespokeEffectCards";
import NoteEchoCard from "./components/NoteEchoCard";
import { combineNoteEcho, defaultNoteEcho, noteEchoSpec, type NoteEchoSpec } from "./audio/noteEcho";
import NoteFxCard from "./components/NoteFxCard";
import { defaultPlayerNote, noteFxPresets, noteFxSpec, playTransformedNote, stopHeldNoteFx, type NoteFxSpec } from "./audio/noteFx";
import VocoderCard from "./components/VocoderCard";
import { defaultVocoder } from "./audio/vocoder";
import { BusCard, CrossSynthCard, FreqShiftCard, GranularDelayCard, PhysicalCard, RepeaterCard, SpectralCard, WavefolderCard } from "./components/ExperimentalEffectCards";
import { defaultFreqShift } from "./audio/experimentalEffects";
import { defaultCrossSynth, defaultPhysical } from "./audio/crossPhysical";
import { defaultBus } from "./audio/bus";
import LiveInputCard from "./components/LiveInputCard";
import LiveStrip from "./components/LiveStrip";
import TakeLanes from "./components/TakeLanes";
import MultisampleControls from "./components/MultisampleControls";
import { assignMultisampleRanges, maxMultisampleZones, noteName as multisampleNoteName, rootNoteFromName, type MultisampleZone } from "./audio/multisample";
import { defaultLoopDrift, type LoopDrift } from "./audio/drift";
import type { PerformWidget } from "./performWidgets";
import { appendTake, compWholeTake, maxTakes, nextTakeName, renderComp, type TakeLane, type TakesState } from "./audio/takes";
import UtilityFxCard from "./components/UtilityFxCard";
import { defaultLiveInput } from "./audio/liveInput";
import { defaultGate, defaultModulationFx, defaultPitchShift, defaultTransient } from "./audio/utilityFx";
import { beginLiveCapture, endLiveCapture, isLiveInputRunning, killLiveMonitors } from "./audio/liveInputEngine";

// Note-graph processors (no audio ports): NoteEcho repeats, Note FX
// arp/chord/scale transforms.
const isNoteProcessor = (type: string | undefined) => type === "noteEcho" || type === "noteFx";
// Effects you can play with notes: Synth/Resonator, plus
// Cross-synthesis (carrier through the shape) and Physical
// (retune + excite the body).
type PlayableEffectKind = "synth" | "resonator" | "crossSynth" | "physical";
const isPlayableEffect = (type: string | undefined): type is PlayableEffectKind =>
  type === "synth" || type === "resonator" || type === "crossSynth" || type === "physical";
// Live Input is a source: wires leave it, nothing wires into it.
const acceptsAudioInput = (type: string | undefined) =>
  type !== undefined && !isNoteProcessor(type) && type !== "liveInput";
import { gestureBars, gestureSteps, gestureToSteps, parameterPosition, softTakeover, type MidiCcBinding, type SoftTakeoverState } from "./audio/performanceControls";
import { defaultBitcrush } from "./audio/bespokeEffects";
import SynthCard from "./components/SynthCard";
import { analyzeSampleToSynth, defaultSynth } from "./audio/synth";
import { noteName } from "./audio/resonator";
import { firstTakeCandidates, inferFirstTakeTempo, startTempoAudition } from "./audio/firstTakeTempo";
import { defaultEq, defaultMasterEq, type EqSettings } from "./audio/eq";
import { defaultCompressor, defaultDistortion, defaultLimiter, defaultMasterLimiter, type MasterLimiterSettings } from "./audio/dynamics";
import { emergencyMuteState, setEmergencyMute, setMasterLimiter, subscribeEmergencyMute } from "./audio/masterLimiter";
import ModulationCard, { type ModulationDestination } from "./components/ModulationCard";
import MasterMeter from "./components/MasterMeter";
import WireEdge, { wireActions } from "./components/WireEdge";
import MixHistoryPanel, { captureMix } from "./components/MixHistoryPanel";
import { mixHistory } from "./audio/mixHistory";
import { pairedAudioSilent, pairedWindow, slicePairedAudio } from "./audio/pairedCapture";
import EventHistoryPanel from "./components/EventHistoryPanel";
import { actionsToSequencer, actionsToSequencerWindow, clearRecentActions, deleteRecentAction, finishRecentAction, recentActions,
  recentActionsWindow, recordRecentAction, shiftRecentAction } from "./audio/recentActions";
import { compressorToLimiter, convertDelayMode, degradeToCrush, degradeToDrive, degradeToNoise, delayToMultitap, driveToClip, driveToCrush, driveToFold, driveToNoise,
  duckerToGate, eqToFilter, filterToEq, freqToPitch, gateToDucker, limiterToCompressor, multitapToDelay, noteEchoToPlayer, notePlayerToEcho, pitchToFreq, slicerToShuffle, slicerToStutter } from "./audio/effectConsolidation";
import RecordingControl from "./components/RecordingControl";
import AudioInputsPanel from "./components/AudioInputsPanel";
import SilenceControls from "./components/SilenceControls";
import { cardAudioType, carriesAudio, carriesPadSequence, deviceDragType, dragCardAudio, folderAudioType, readDraggedPad } from "./components/audioDrop";
import { BeatOffsetControl, BpmInput, PlaybackTempoControl, type BeatReference } from "./components/TempoControls";
import SamplerWaveform from "./components/SamplerWaveform";
import StorageStatus, { useStorageProtection } from "./components/StorageStatus";
import { setAdaptiveMode, startAdaptivePerformance, tierLabels, useAdaptiveMode, usePerformanceTier } from "./adaptivePerformance";
import { PerformanceInspector } from "./components/PerformanceInspector";
import {
  backfillSourceHashes,
  findAudioSourceByHash,
  listAudioSourceIds,
  deleteProjectSnapshot,
  deleteUnusedAudioSources,
  hashAudioBytes,
  listProjectSnapshots,
  saveProjectSnapshot,
  listUnusedAudioSources,
  loadAudioSources,
  loadWorkspaces,
  normalizeStoredSoundThing,
  replaceWorkspace,
  saveWorkspace,
  storeAudioSource,
  summarizeAudioStorage,
  type AudioStorageSummary,
  type AudioSourceRecord,
  type ProjectSnapshot,
  type StoredSoundThing,
  type WorkspaceSnapshot,
} from "./storage/workspace";
import { createProjectFile, readProjectFile } from "./storage/projectFile";
import { canOpenProjectFile, chooseProjectToOpen, chooseProjectToSave,
  projectBaseName, requestProjectReadAccess, requestProjectWriteAccess, suggestedProjectName } from "./storage/projectLocation";
import { clearRecentProjects, loadRecentProjects, recordRecentProject, type RecentProject } from "./storage/recentProjects";
import { cardPresetExtension, downloadFile, exportName, isAudioFile, isCardPreset, writeFile, type FileExport } from "./storage/fileAccess";
import { largeImportWarning } from "./storage/importWarning";
import { openWorkspaceAccess } from "./storage/workspaceAccess";
import { referencedSourceIds, remapRoutingSources, remapSources } from "./storage/sourceReferences";

type CanvasEdit = { nodes: SoundThingNode[]; bpm: number };

const playbackFields = ["playbackRate", "volumeDb", "loop", "sampleStart", "sampleEnd", "loopStart", "loopEnd",
  "fadeIn", "fadeOut", "fadeInCurve", "fadeOutCurve", "loopCrossfadeMs", "playheads", "sectionAutomation", "playheadStart", "reversePlayback", "spectralEdits"] as const;

// Live modulation override for knobs read at trigger/step time (Chain,
// Note Player): feedback wins over the saved setting, which is never
// rewritten by automation.
function liveKnobValue(id: string, parameter: ParameterId, fallback: number): number {
  return readModulationFeedback(modulationTargetKey({ targetId: id, parameter })) ?? fallback;
}
function liveNoteFxSpec(settings: Parameters<typeof noteFxSpec>[0], bpm: number, id: string) {
  return noteFxSpec({ ...settings,
    octaves: Math.round(liveKnobValue(id, "noteFxOctaves", settings.octaves)),
    gate: liveKnobValue(id, "noteFxGate", settings.gate),
    strumMs: liveKnobValue(id, "noteFxStrum", settings.strumMs ?? 45),
    velocityCurve: liveKnobValue(id, "noteFxVelocity", settings.velocityCurve ?? 0) || undefined,
  }, bpm, id);
}

function changedPlayback(current: PlaybackSettings, next: PlaybackSettings): Partial<PlaybackSettings> {
  return Object.fromEntries(playbackFields.filter((key) => current[key] !== next[key]).map((key) => [key, next[key]]));
}

export type SynthHeldChange = { note: number; on: boolean; velocity?: number; capture?: boolean };
export const instrumentRouting = createContext<{ armedId: string | null; receiverId?: string; midiInput: boolean;
  resonatorHeld: ReadonlyMap<string, readonly number[]>; setResonatorHeld: (id: string, notes: number[], captureNotes?: number[]) => void;
  effectHeld: ReadonlyMap<string, readonly number[]>; setEffectHeldNote: (id: string, note: number, on: boolean) => void;
  captureEvent: (cardId: string, played: { note?: number; pad?: number; velocity?: number }) => void;
  synthHeld: ReadonlyMap<string, readonly number[]>;
  setSynthHeld: (id: string, notes: number[], changed: SynthHeldChange) => void;
  // A sound card's own piano keys also play whatever its note wires
  // reach (Synth/Resonator, through NoteEcho/devices), like keys/MIDI.
  playNoteWire: (sourceId: string, note: number, on: boolean) => void;
  notePlayers: ReadonlySet<string>; toggleNotePlayer: (id: string) => void }>({
  armedId: null, midiInput: false, resonatorHeld: new Map(), setResonatorHeld: () => {}, effectHeld: new Map(), setEffectHeldNote: () => {},
  synthHeld: new Map(), setSynthHeld: () => {}, playNoteWire: () => {}, captureEvent: () => {},
  notePlayers: new Set(), toggleNotePlayer: () => {},
});
const tempoPanel = createContext<{ masterBpm: number; references: readonly BeatReference[]; labels: ReadonlyMap<string, string>;
  followerCounts: ReadonlyMap<string, number>; align: (targetId: string, referenceId: string) => void;
  link: (targetId: string, referenceId: string) => void; unlink: (targetId: string) => void }>({
  masterBpm: defaultBpm, references: [], labels: new Map(), followerCounts: new Map(), align: () => {}, link: () => {}, unlink: () => {},
});
const noEffects: StoredEffect[] = [];
export const routingControls = createContext<{ effects: StoredEffect[]; outputs: ReturnType<typeof signalOutputs>; bpm: number;
  signalSources: readonly { id: string; name: string; kind: string }[];
  hasModulators: boolean;
  hasEnvelope?: boolean;
  destinations: ModulationDestination[];
  mapped: ReadonlySet<string>;
  pending?: { sourceId: string; targetId: string };
  cancelMapping: () => void;
  mapParameter: (id: string, target: ModulationTarget) => void;
  unmapParameter: (id: string, target: ModulationTarget) => void;
  updateMapping: (id: string, target: ModulationTarget) => void;
  updateModulator: (id: string, settings: ModulatorSettings) => void;
  setOutputs: (id: string, effectIds: string[], masterOutput: boolean | undefined) => void;
  addOutput: (id: string, effectId: string) => void;
  removeOutput: (id: string, effectId: string) => void;
  noteDestinations: readonly { id: string; name: string }[];
  setNoteOutputs: (id: string, targetIds: string[]) => void;
  setControlSource: (id: string, sourceId: string | undefined) => void }>({
  effects: noEffects,
  outputs: new Map(),
  bpm: defaultBpm,
  signalSources: [],
  hasModulators: false,
  destinations: [],
  mapped: new Set(),
  cancelMapping: () => {},
  mapParameter: () => {},
  unmapParameter: () => {},
  updateMapping: () => {},
  updateModulator: () => {},
  setOutputs: () => {},
  addOutput: () => {},
  removeOutput: () => {},
  noteDestinations: [],
  setNoteOutputs: () => {},
  setControlSource: () => {},
});

export const deviceControls = createContext<{
  playing: ReadonlySet<string>;
  open: (id: string) => void;
  ungroup: (id: string) => void;
  macro: (id: string, index: number, value: number) => void;
  macroName: (id: string, index: number, name: string) => void;
  play: (id: string) => void;
  stop: (id: string) => void;
}>({ playing: new Set(), open: () => {}, ungroup: () => {}, macro: () => {}, macroName: () => {}, play: () => {}, stop: () => {} });

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60).toString().padStart(2, "0");
  return minutes + ":" + remainder;
}

function formatSampleTime(seconds: number): string {
  if (seconds > 0 && seconds < 0.01) return `${(seconds * 1000).toFixed(3)}ms`;
  return `${Math.max(0, seconds).toFixed(2)}s`;
}

// Note-wire picker: play other instruments/racks from this card.
function NotePicker({ selfId, destinations, targetIds, onTargets }: {
  selfId: string;
  destinations: readonly { id: string; name: string }[];
  targetIds?: readonly string[];
  onTargets: (ids: string[]) => void;
}) {
  const selected = targetIds ?? [];
  const names = selected.length ? destinations.filter(({ id }) => selected.includes(id)).map(({ name }) => name) : [];
  const [open, setOpen] = useState(false);
  return <details className="card-output nodrag nopan nowheel" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary aria-label="Note output" title="Choose instruments and drum racks this card plays">
      Notes · {names.join(" + ") || "None"}
    </summary>
    {open && <div className="output-options">
      {destinations.filter(({ id }) => id !== selfId).map(({ id, name }) => <label key={id}>
        <input type="checkbox" checked={selected.includes(id)}
          onChange={(event) => onTargets(event.target.checked
            ? [...selected, id] : selected.filter((entry) => entry !== id))} />
        {name}
      </label>)}
    </div>}
  </details>;
}

function SoundThing({ id, data }: NodeProps<SoundThingNode>) {
  const { compact } = useContext(CardIdentity);
  const { deleteElements } = useReactFlow();
  const updateNodeInternals = useCardMeasurement();
  const readPlayhead = useCallback(() => getSoundThingPlayhead(id), [id]);
  const readPlayheads = useCallback(() => getSoundThingPlayheads(id), [id]);
  const [foldHeads, setFoldHeads] = useState(false);
  // Live strip (compact, under the waveform) and Live tool (takes
  // the waveform area, capture lands on this card) share one live
  // source/settings; only one view is open at a time.
  const [liveView, setLiveView] = useState<"strip" | "tool" | null>(
    () => data.live ? "strip" : null);
  const [takesOpen, setTakesOpen] = useState(false);
  const toggleLiveView = (view: "strip" | "tool") => {
    if (!data.live) data.onCardChange(id, { live: defaultLiveInput });
    setLiveView((open) => open === view ? null : view);
  };
  // Blank Live take lands on the card: it becomes a sample card with
  // the strip still open for playing over the take.
  const wasEmpty = useRef(!data.sourceId);
  useEffect(() => {
    const emptyNow = !data.sourceId;
    if (wasEmpty.current && !emptyNow && data.live) setLiveView("strip");
    // Takes/comp live on the blank sound card (testing ground): the
    // first Live capture turns it into a sound card with take lanes,
    // shown straight away. Sample cards never get Takes.
    if (wasEmpty.current && !emptyNow && data.takes) setTakesOpen(true);
    wasEmpty.current = emptyNow;
  }, [data.sourceId, data.live, data.takes]);
  // Playhead knob: where the sample starts, inside the Start..End
  // selection. Start/End only bound the selection/loop; turning
  // Playhead jumps running playback there and Stop returns to it,
  // without moving the selection boundaries.
  const [seekPosition, setSeekPosition] = useState<number>();
  const effectivePlayhead = Math.max(data.sampleStart,
    Math.min(Math.max(data.sampleStart, data.sampleEnd - 0.01), seekPosition ?? data.playheadStart ?? data.sampleStart));
  const setPlayheads = (playheads: ExtraPlayhead[]) =>
    data.onSettingsChange(id, { playheads: playheads.length ? playheads : undefined });
  const patchHead = (index: number, change: Partial<ExtraPlayhead>) =>
    setPlayheads((data.playheads ?? []).map((head, i) => i === index ? { ...head, ...change } : head));
  const { armedId, receiverId, midiInput, playNoteWire, captureEvent } = useContext(instrumentRouting);
  const { masterBpm } = useContext(tempoPanel);
  const { effects, hasModulators, hasEnvelope, setOutputs, noteDestinations, setNoteOutputs } = useContext(routingControls);
  const { status: capture } = useContext(loopCaptureContext);
  const { instrument, rack } = data;
  const isInstrument = Boolean(instrument);
  const subscribe = useCallback((listener: () => void) => isInstrument ? subscribeToNoteActivity(id, listener) : () => {}, [id, isInstrument]);
  const instrumentPlaying = useSyncExternalStore(subscribe, useCallback(() => isInstrument && readInstrumentPlaying(id), [id, isInstrument]));
  const empty = !data.sourceId;
  const sampleRate = getDecodedAudio(data.sourceId)?.sampleRate ?? 48000;
  const frame = Math.min(1 / sampleRate, data.duration);
  const frameTime = (time: number) => Math.round(time * sampleRate) / sampleRate;
  const hasAudioOutput = (!empty || rack || Boolean(data.live)) && effects.length > 0;
  const hasControlOutput = (!empty || rack) && (effects.some(({ settings }) => settings.type === "ducker" || settings.type === "vocoder" || settings.type === "crossSynth" || (settings.type === "utilityFx" && settings.family === "gate")) || hasEnvelope);
  const hasModulationInput = (!empty || rack) && hasModulators;
  const hasModulationOutput = !empty && !rack;
  const playable = Boolean(instrument || rack);
  const hasNotePorts = playable && noteDestinations.some((destination) => destination.id !== id);
  const syncTempo = sampleLoopTempo(data);
  const hasSyncInput = syncTempo?.sync === "off";
  const hasSyncOutput = Boolean(syncTempo && !syncTempo.linkReferenceId);
  useLayoutEffect(() => { updateNodeInternals(id); },
    [id, hasAudioOutput, hasControlOutput, hasModulationInput, hasModulationOutput, hasNotePorts, hasSyncInput, hasSyncOutput, updateNodeInternals]);
  const takesDrop = !rack;
  const loopTempo = data.loop ? data.tempo : undefined;
  const referenceId = loopTempo?.linkReferenceId;
  const followsTempo = loopTempo?.sync === "repitch";
  const derivedTempo = data.loop ? deriveLoopTempo(data.sampleEnd - data.sampleStart, masterBpm) : undefined;
  const bpmOriginal = data.tempo?.originalBpm ?? derivedTempo?.originalBpm ?? masterBpm;
  const changePlaybackRate = (playbackRate: number) => {
    if (!data.tempo) data.onTempoChange(id, { originalBpm: bpmOriginal, sync: "off", quantize: "none" });
    else if (followsTempo) data.onTempoChange(id, { ...data.tempo, sync: "off", quantize: "none" });
    data.onSettingsChange(id, { playbackRate });
  };
  const updateRegion = (region: { sampleStart: number; sampleEnd: number }) => {
    data.onSettingsChange(id, region);
  };
  const level = <CardKnob label={rack ? "Rack level" : "Level"} title={rack ? "Volume of the entire drum rack" : undefined} modulationParameter="level" resetValue={-6} min={-30} max={parameterRegistry.level.max} step={1}
    value={data.volumeDb} display={`${data.volumeDb > 0 ? "+" : ""}${data.volumeDb} dB`}
    onChange={(volumeDb) => data.onSettingsChange(id, { volumeDb })} />;
  const muteSolo = <>
    <button type="button" className="card-action" aria-label="Mute" aria-pressed={Boolean(data.muted)}
      onClick={() => data.onCardChange(id, { muted: !data.muted })}>M</button>
    <button type="button" className="card-action" aria-label="Solo" aria-pressed={Boolean(data.solo)}
      onClick={() => data.onCardChange(id, { solo: !data.solo })}>S</button>
  </>;
  const panWidth = <>
    <CardKnob label="Pan" modulationParameter="pan" min={-1} max={1} step={0.01} value={data.pan ?? 0} resetValue={0}
      display={(value) => value === 0 ? "C" : `${Math.round(Math.abs(value) * 100)}${value < 0 ? "L" : "R"}`}
      onChange={(pan) => data.onCardChange(id, { pan })} />
    <CardKnob label="Width" modulationParameter="width" min={0} max={maxStereoWidth} step={1} value={data.width ?? defaultStereoWidth} resetValue={defaultStereoWidth}
      display={value => `${value}%`} title="Stereo width. 0% mono, 100% original width. Double-click to reset."
      onChange={(width) => data.onCardChange(id, { width: width === defaultStereoWidth ? undefined : width })} />
  </>;

  const bpmTools = !empty && !rack && (data.loop || data.tempo) ? (() => {
          const length = data.sampleEnd - data.sampleStart;
          const beats = loopBeatsFor(length, bpmOriginal);
          const setOriginal = (originalBpm: number | undefined) => {
            if (!originalBpm || originalBpm < 20 || originalBpm > 400) return;
            data.onTempoChange(id, { ...(data.tempo ?? { sync: "off" as const, quantize: "none" as const }), originalBpm });
          };
          return <div className="sync-info bpm-tools nodrag nopan nowheel" role="group" aria-label="BPM tools">
            {data.loop && <output className="sync-readout" aria-label="Loop beats">{beats} beats</output>}
            <button type="button" className="card-action"
              title={data.loop ? "SYNC this loop to the master BPM" : "Play at the master BPM (sets the BPM knob)"}
              onClick={() => data.loop
                ? data.onTempoChange(id, { originalBpm: bpmOriginal, sync: "repitch",
                    quantize: data.tempo?.quantize === "beat" ? "beat" : "bar",
                    beatOrigin: data.tempo?.beatOrigin, offsetBeats: data.tempo?.offsetBeats })
                : changePlaybackRate(masterBpm / bpmOriginal)}>Match master</button>
            {data.loop && <button type="button" className="card-action" aria-label="Fewer loop beats" title="Selection is fewer beats (original BPM down)"
              onClick={() => setOriginal(bpmFromLoopLength(length, Math.max(1, beats - 1), "beats"))}>−</button>}
            {data.loop && <button type="button" className="card-action" aria-label="More loop beats" title="Selection is more beats (original BPM up)"
              onClick={() => setOriginal(bpmFromLoopLength(length, beats + 1, "beats"))}>+</button>}
            <button type="button" className="card-action" title="Original BPM half (double-time feel)"
              onClick={() => setOriginal(bpmOriginal / 2)}>½×</button>
            <button type="button" className="card-action" title="Original BPM double (half-time feel)"
              onClick={() => setOriginal(bpmOriginal * 2)}>2×</button>
            <SyncPhaseMeter read={() => data.playing && data.tempo ? readSyncPhase(id, data.tempo) : undefined} />
            <button type="button" className="card-action" disabled={!data.playing || !data.tempo}
              title="Align this loop's beat to the master beat grid"
              onClick={() => {
                if (!data.tempo) return;
                const error = readSyncPhase(id, data.tempo);
                if (error === undefined) return;
                const offset = (data.tempo.offsetBeats ?? 0) + error;
                const centered = offset - Math.floor(offset + 0.5);
                data.onTempoChange(id, { ...data.tempo, offsetBeats: Math.abs(centered) < 1e-6 ? undefined : Number(centered.toFixed(6)) });
              }}>Align</button>
            <button type="button" className="card-action"
              title="Detect BPM and beat origin from the selection audio"
              onClick={() => void (async () => {
                const buffer = await ensureAudioSource(data.sourceId).catch(() => undefined);
                if (!buffer) return;
                const rate = buffer.sampleRate;
                const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) =>
                  buffer.getChannelData(i).subarray(Math.floor(data.sampleStart * rate), Math.ceil(data.sampleEnd * rate)));
                const found = detectTempo(channels, rate);
                if (!found || found.confidence < tempoDetectThreshold) {
                  data.onPianoError(found
                    ? `Detect was not confident (${found.bpm} BPM?) — original BPM unchanged. Type it in or use ½×/2×.`
                    : "No steady tempo found in the selection — original BPM unchanged.");
                  return;
                }
                data.onTempoChange(id, { ...(data.tempo ?? { sync: "off" as const, quantize: "none" as const }),
                  originalBpm: found.bpm,
                  beatOrigin: data.sampleStart + found.beatOrigin > data.sampleStart + 0.01
                    ? data.sampleStart + found.beatOrigin : undefined });
                data.onPianoError(`Detected ${found.bpm} BPM — SYNC will use it.`);
              })()}>Detect</button>
            {data.loop && <button type="button" className="card-action" aria-pressed={Boolean(data.drift?.enabled)}
              title="Drift: this loop's rate slowly wanders around its set rate, unsynchronized from the master and other loops (Cosmos-style loop memories). Each card drifts its own way."
              onClick={() => data.onDriftChange?.(id, data.drift?.enabled
                ? { ...data.drift, enabled: false }
                : { ...(data.drift ?? { ...defaultLoopDrift,
                    seed: [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) }), enabled: true })}>Drift</button>}
            {data.loop && data.drift?.enabled && <>
              <label className="drift-field">Amount
                <input type="range" aria-label="Drift amount" min={0.05} max={3} step={0.05}
                  value={data.drift.amountPercent}
                  onChange={(event) => data.onDriftChange?.(id,
                    { ...data.drift!, amountPercent: Number(event.target.value) })} />
                <output>{data.drift.amountPercent.toFixed(2)}%</output>
              </label>
              <label className="drift-field">Period
                <input type="range" aria-label="Drift period" min={4} max={120} step={1}
                  value={data.drift.periodSeconds}
                  onChange={(event) => data.onDriftChange?.(id,
                    { ...data.drift!, periodSeconds: Number(event.target.value) })} />
                <output>{Math.round(data.drift.periodSeconds)}s</output>
              </label>
              <button type="button" className="card-action" title="New drift seed: wander a different way"
                onClick={() => data.onDriftChange?.(id,
                  { ...data.drift!, seed: Math.floor(Math.random() * 999999) })}>New seed</button>
            </>}
          </div>;
  })() : null;

  // Bottom-of-card stack: routing/clips, then the Sequence strip whose
  // Roll opens directly above the piano keys (keys are the card bottom).
  const cardBottom = <>
      {(!empty || rack || data.live) && (effects.length > 0 || hasNotePorts) && <div className="card-utilities">
        {effects.length > 0 && <OutputPicker selfId={id} destinations={effects} outputIds={data.outputEffectIds}
          masterOutput={data.masterOutput} onOutputs={(ids, master) => setOutputs(id, ids, master)} />}
        {hasNotePorts && <NotePicker selfId={id} destinations={noteDestinations} targetIds={data.noteOutputIds}
          onTargets={(ids) => setNoteOutputs(id, ids)} />}
      </div>}
      {!empty && !rack && data.parts && <div className="card-details">
        {data.parts && <details className="combined-parts nodrag nopan nowheel">
          <summary>{data.parts.length} {data.parts.length === 1 ? "clip" : "clips"}</summary>
          <ol>{data.parts.map((part, index, parts) => <li key={index}>
            <span title={part.name}>{part.name}</span>
            <button type="button" className="card-action" aria-label={`Move clip ${index + 1} earlier`} disabled={index === 0} onClick={() => {
              const next = parts.slice();
              [next[index - 1], next[index]] = [next[index], next[index - 1]];
              data.onPartsChange(id, next);
            }}>↑</button>
            <button type="button" className="card-action" aria-label={`Remove clip ${index + 1}`} disabled={parts.length === 1}
              onClick={() => data.onPartsChange(id, parts.filter((_, i) => i !== index))}>×</button>
          </li>)}</ol>
        </details>}
      </div>}
      {!empty && !rack && !data.takes && <MultisampleControls zones={data.multisample}
        rootNote={instrument?.rootNote ?? 60}
        onChange={(zones) => data.onMultisampleChange?.(id, zones)}
        onAdd={(files) => data.onMultisampleAdd?.(id, files)}
        onUseCurrent={() => data.onMultisampleAdd?.(id, [])}
        onAudition={(zone) => data.onMultisampleAudition?.(id, zone)} />}
      {!empty && !rack && <EmbeddedSequence cardId={id} name={data.sourceName}
        settings={data.ownSequence} rootNote={instrument?.rootNote}
        playing={data.sequencePlaying} currentStep={data.sequenceStep}
        onChange={(settings) => data.onSequencerChange(id, settings)}
        onPlay={() => data.onSequencerPlay(id)} onStop={() => data.onSequencerStop(id)}
        onAudition={(midi, velocity) => data.onRollAudition?.(id, midi, velocity)} />}
  </>;


  return (
    <article
      data-narrow={data.narrowLayout || undefined}
      className={`sound-thing${rack ? " drum-rack" : empty ? " blank-card sound-card" : data.takes ? ` sound-card has-takes instrument-card${takesOpen ? " takes-open" : ""}` : " sample-card instrument-card"}${compact ? " card-compact" : ""}`}
      data-card-kind={rack ? "drum-rack" : empty || data.takes ? "sound" : "sample"}
      data-capture-phase={capture?.cardId === id ? capture.phase : undefined}
      aria-label={rack ? `Drum rack ${data.sourceName}` : data.takes ? `Sound card ${data.sourceName}` : data.sourceName}
      onDragOver={(event) => {
        if (!takesDrop || !carriesAudio(event.dataTransfer)) return;
        event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        if (!takesDrop || !carriesAudio(event.dataTransfer)) return;
        event.preventDefault(); event.stopPropagation(); data.onAudioDrop(event.dataTransfer, id);
      }}
      onPointerDown={(event) => {
        if (event.button !== 1 || !(event.target instanceof Element)) return;
        const control = event.target.closest(".nopan");
        // React Flow handles middle mousedown on nodes before checking nopan.
        if (control && event.currentTarget.contains(control)) event.preventDefault();
      }}
    >
      {hasAudioOutput && <Handle type="source" position={Position.Right} id="audio-out" className="audio-port"
        aria-label={`Audio output for ${data.sourceName}`} title="Drag audio output to an effect" />}
      {hasSyncInput && <Handle type="target" position={Position.Left} id="sync-in" className="sync-port"
        aria-label={`Sync input for ${data.sourceName}`} title="Follow another loop's tempo and phase" />}
      {hasSyncOutput && <Handle type="source" position={Position.Right} id="sync-out" className="sync-port"
        aria-label={`Sync output for ${data.sourceName}`} title="Make another loop follow this one" />}
      {hasControlOutput && <Handle type="source" position={Position.Right} id="control-out" className="control-port"
        aria-label={`Control output for ${data.sourceName}`} title="Send this output as a sidechain trigger" />}
      {hasModulationInput && <Handle type="target" position={Position.Left} id="modulation-in" className="modulation-port"
        aria-label={`Modulation input for ${data.sourceName}`} title="Connect an LFO, automation pattern, or a loop's playhead phase" />}
      {hasModulationOutput && <Handle type="source" position={Position.Right} id="modulation-out" className="modulation-port"
        aria-label={`Playhead modulation output for ${data.sourceName}`}
        title="Playhead phase (Start to End) modulates a knob on another card" />}
      {hasNotePorts && <Handle type="target" position={Position.Left} id="note-in" className="note-port"
        aria-label={`Note input for ${data.sourceName}`} title="Play this card from a linked instrument" />}
      {hasNotePorts && <Handle type="source" position={Position.Right} id="note-out" className="note-port"
        aria-label={`Note output for ${data.sourceName}`} title="Drag notes to another instrument or drum rack to layer them" />}
      {(!empty || rack) && <Handle type="target" position={Position.Left} id="event-in" className="event-port"
        aria-label={`Event input for ${data.sourceName}`} title="A loop event can play, stop, toggle or randomize this card" />}
      {!empty && !rack && <Handle type="source" position={Position.Right} id="event-out" className="event-port"
        aria-label={`Event output for ${data.sourceName}`} title="When this loop wraps or crosses halfway, trigger another card" />}
      <div className="sound-thing-top">
        <CardHeading name={data.sourceName}
          mode={!empty || rack ? (
            <>
              <span className={`instrument-receiver${receiverId === id ? " active" : ""}`} title={rack ? "Receives MIDI notes from 36 and keys in the selected pad bank" : "Receives MIDI and computer keys E F T G Y H U J K"}>{midiInput ? "MIDI" : "Keys"}</span>
              <button className="header-glyph header-mode arm-button nodrag nopan nowheel" aria-pressed={armedId === id} title="Arm MIDI / keys for this card" onClick={() => data.onArm(id)}>Arm</button>
            </>
          ) : undefined}
          actions={<>
            <button className="header-glyph nodrag nopan nowheel" title="Create another sound thing" aria-label="Create another sound thing" onClick={(event) => data.onDuplicate(id, event.shiftKey)}>+</button>
            <button type="button" className="header-glyph nodrag nopan nowheel" title="Duplicate with settings (includes other selected cards)" aria-label="Duplicate with settings"
              onClick={() => data.onDuplicate(id, true)}>⧉</button>
            <button type="button" className="header-glyph delete-card nodrag nopan nowheel" title="Delete card" aria-label="Delete card"
              onClick={() => void deleteElements({ nodes: [{ id }] })}>×</button>
          </>}>
          {!empty && (data.takes
            ? <small>Sound card · comp of {data.takes.lanes.length} {data.takes.lanes.length === 1 ? "take" : "takes"} · {formatTime(data.duration)}</small>
            : <small>{formatSampleTime(data.sampleEnd - data.sampleStart)} selected · {formatTime(data.duration)} source</small>)}
        </CardHeading>
      </div>

      {!empty && !rack && <div className="card-source-actions source-head nodrag nopan nowheel">
          {data.takes && <><span className="card-kind-badge" title="Sound card: the blank-card testing ground. Takes and comp live here, not on sample cards.">Sound card</span>
          <button type="button" className="card-action takes-toggle" aria-pressed={takesOpen}
            title="Take lanes and comp (sound card only): every Live-tool capture is a take; drag across a lane to comp that part into what the card plays"
            onClick={() => setTakesOpen((open) => !open)}>Takes {data.takes.lanes.length}</button></>}
          <button type="button" className="card-action" aria-pressed={liveView === "tool"}
            title={data.takes ? "Live tool: record the next take onto this sound card" : "Live tool: live controls take the waveform area, like the blank card — Record loop / Print to Sound land the capture on this card"}
            onClick={() => toggleLiveView("tool")}>Live tool</button>
          <button type="button" className="card-action" aria-pressed={liveView === "strip"}
            title="Live strip: compact live controls under the waveform — play a mic/line/tab source through this card, mixed with the sample and its wires; Record loop prints beside the card"
            onClick={() => toggleLiveView("strip")}>Live strip</button>
          {!(data.takes && takesOpen) && <>
          <button type="button" draggable className="card-action drag-region" title="Drag the selected audio to a card, pad, or the canvas"
            onDragStart={(event) => dragCardAudio(event.dataTransfer, id)}>Drag audio</button>
          <button type="button" className="card-action" onClick={() => data.onCreateRack(id)}>Make drum rack</button>
          <button type="button" className="card-action" title="Analyze this selection (root, cycle harmonics, envelope) and spawn an editable synth card; this card stays untouched"
            onClick={() => data.onMakeSynth?.(id)}>Make synth</button>
          {data.loop && <LoopMidiControl id={id} bindings={data.midiBindings} />}
          </>}
      </div>}
      {!empty && !rack && data.linkedTransform && <div className="linked-transform nodrag nopan nowheel" role="group" aria-label="Linked transform">
          <span className="linked-transform-label" title="This card was printed from a live card and remembers it. Rendered plays this loop; Live switches back to the editable source. Change the original, then Re-render.">
            Linked print · from {data.linkedTransform.sourceName}{data.linkedTransform.branch ? ` · branch ${data.linkedTransform.branch}` : ""}</span>
          <button type="button" className="card-action" aria-pressed={!data.linkedTransform.live}
            title="Play the rendered loop (source muted)"
            onClick={() => data.onLinkedTransform?.(id, "rendered")}>Rendered</button>
          <button type="button" className="card-action" aria-pressed={Boolean(data.linkedTransform.live)}
            title="Switch to the live editable source (this loop muted)"
            onClick={() => data.onLinkedTransform?.(id, "live")}>Live</button>
          <button type="button" className="card-action"
            title="Render the source again into this card, keeping its settings"
            onClick={() => data.onLinkedTransform?.(id, "rerender")}>Re-render</button>
          <button type="button" className="card-action"
            title="Branch a variation: copy this render, still linked to the same source"
            onClick={() => data.onLinkedTransform?.(id, "branch")}>Branch</button>
          <button type="button" className="card-action"
            title="Forget the source; this becomes a plain sound card"
            onClick={() => data.onLinkedTransform?.(id, "unlink")}>Unlink</button>
      </div>}
      {empty && !rack ? <EmptySound previewOnly={data.previewOnly} id={id} settings={data.loopRecording} bindings={data.midiBindings}
        knobs={{ pitch: data.samplePitch ?? 0, level: data.volumeDb, pan: data.pan ?? 0, width: data.width ?? defaultStereoWidth }}
        onKnobs={(changes) => {
          if (changes.level !== undefined) data.onSettingsChange(id, { volumeDb: changes.level });
          const mix: Partial<CardMix> = {};
          if (changes.pitch !== undefined) mix.samplePitch = changes.pitch || undefined;
          if (changes.pan !== undefined) mix.pan = changes.pan;
          if (changes.width !== undefined) mix.width = changes.width === defaultStereoWidth ? undefined : changes.width;
          if (Object.keys(mix).length) data.onCardChange(id, mix);
        }}
        creation={data.creation}
        live={data.live}
        onLiveChange={(changes) => data.onCardChange(id, { live: { ...(data.live ?? defaultLiveInput), ...changes } })}
        onLiveCapture={(bars) => data.onLiveCapture?.(id, bars, true)}
        takesOpen={takesOpen} onToggleTakes={() => setTakesOpen((open) => !open)}
        onCreation={(changes) => {
          if (changes.tool === "live" && !data.live) data.onCardChange(id, { live: defaultLiveInput });
          data.onCreationChange(id, changes);
        }}
        onSettingsChange={(settings) => data.onLoopRecordingChange(id, settings)}
        onStageFile={(file) => data.onStageFile(id, file)} onMakeStaged={() => data.onMakeStaged(id)}
        onGenerate={(shape, drawing, seconds, frequency) => data.onGenerate(id, shape, drawing, seconds, frequency)} /> : rack ? (
        <DrumRack key={data.sourceId} id={id} rack={rack} masterBpm={masterBpm} audio={getDecodedAudio(data.sourceId)} waveform={data.waveform}
          duration={data.duration} start={data.sampleStart} end={data.sampleEnd}
          page={data.padPage ?? 0} onPage={(page) => data.onPadPage(id, page)} onDropSample={(index, transfer) => data.onAudioDrop(transfer, id, index)}
          onChange={(next, bookmarksOnly) => data.onRackChange(id, next, bookmarksOnly)} onPlay={(index, pitch, velocity) => data.onPadPlay(id, index, pitch, velocity)}
          onAudioEdit={(slot, edit) => data.onAudioEdit(id, edit, slot)} onSequenceCard={() => data.onPadsToCard?.(id)} level={level} panWidth={panWidth} muteSolo={muteSolo}
          sequencePlaying={data.sequencePlaying} sequenceStep={data.sequenceStep}
          onSequencePlay={() => data.onRackSequencePlay(id)} onSequenceStop={() => data.onRackSequenceStop(id)}
          onDjNudge={(dir) => data.onDjNudge?.(id, dir)} onDjBend={(factor) => data.onDjBend?.(id, factor)}
          onRandomizeKnobs={data.onRandomize ? () => data.onRandomize!(id, "knobs") : undefined}
          onRandomizePads={data.onRandomize ? () => data.onRandomize!(id, "pads") : undefined} />
      ) : (
        <>
        {liveView === "tool" && data.live ? <div className="creation-live">
          <LiveStrip id={id} settings={data.live} previewOnly={data.previewOnly} tool
            onChange={(changes) => data.onCardChange(id, { live: { ...data.live!, ...changes } })}
            onCapture={(bars) => data.onLiveCapture?.(id, bars, true)} />
        </div> : <>
        <SamplerWaveform
          key={id}
          audio={getDecodedAudio(data.sourceId)}
          waveform={data.waveform}
          duration={data.duration}
          sampleStart={data.sampleStart}
          sampleEnd={data.sampleEnd}
          fades={data}
          gateLength={instrument?.gateLength}
          onFadesChange={(fades) => data.onSettingsChange(id, fades)}
          onDragRegion={(transfer) => dragCardAudio(transfer, id)}
          playing={data.playing}
          paused={data.paused}
          active={data.playing || instrumentPlaying}
          readPlayhead={readPlayhead}
          fallbackPlayhead={effectivePlayhead}
          playheads={data.playheads}
          readPlayheads={readPlayheads}
          onRegionChange={updateRegion}
          sectionAutomation={data.sectionAutomation}
          onSectionAutomationChange={(sectionAutomation) => data.onSettingsChange(id, { sectionAutomation })}
          spectralEdits={data.spectralEdits}
          onSpectralEditsChange={(spectralEdits) => data.onSettingsChange(id, { spectralEdits })}
          onMakeSynth={() => data.onMakeSynth?.(id)}
          onDrawAudio={(points) => data.onAudioEdit(id, { drawPoints: points })}
          scrubCardId={id}
          beatOrigin={loopTempo && {
            time: resolveBeatOrigin(loopTempo, data),
            onMove: (time) => data.onTempoChange(id, { ...loopTempo, beatOrigin: time === data.sampleStart ? undefined : time }),
          }}
          beatGrid={data.loop ? { origin: loopTempo ? resolveBeatOrigin(loopTempo, data) : data.sampleStart, bpm: bpmOriginal } : undefined}
        />

        {data.imageSound && <div className="image-sound-row nodrag nopan nowheel">
          <img className="image-sound-thumb" src={data.imageSound.image} alt="" />
          <label>Image sound
            <select aria-label="Image sound mode" value={data.imageSound.mode}
              onChange={(event) => data.onImageModeChange(id, event.target.value as ImageSoundMode)}>
              {imageSoundModes.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
            </select>
          </label>
        </div>}
        <div className="sampler-readout nodrag">
          <span title="Start and End bound the selection and loop">SELECTION {formatSampleTime(data.sampleStart)}–{formatSampleTime(data.sampleEnd)}</span>
          <span title="Where the sample starts when you press Play">PLAYHEAD {formatSampleTime(effectivePlayhead)}</span>
          <span>LENGTH {formatSampleTime(data.sampleEnd - data.sampleStart)}</span>
        </div>

        </>}
        {liveView === "strip" && data.live && <LiveStrip id={id} settings={data.live} previewOnly={data.previewOnly}
          onChange={(changes) => data.onCardChange(id, { live: { ...data.live!, ...changes } })}
          onCapture={(bars) => data.onLiveCapture?.(id, bars)} />}
        {takesOpen && data.takes && <TakeLanes state={data.takes} previewOnly={data.previewOnly}
          onChange={(next) => data.onTakesChange?.(id, next)}
          onAudition={(takeId) => data.onTakeAudition?.(id, takeId)} />}
        <div className="transport-strip nodrag nopan nowheel sampler-transport" role="group" aria-label="Transport">
          <button className={data.playing ? "transport-button active" : "transport-button"} onClick={() => data.playing ? data.onPause(id) : data.onPlay(id, data.sourceId, data, data.tempo)}>
            {data.playing ? "Pause" : data.paused ? "Resume" : "Play"}
          </button>
          <button className="stop-button" disabled={!data.playing && !data.paused} onClick={() => data.onStop(id)}>Stop</button>
          <label className="mode-control">
            <select aria-label="Mode" title="Mode: One-Shot or Loop" value={data.loop ? "loop" : "one-shot"} onChange={(event) => data.onSettingsChange(id, { loop: event.target.value === "loop" })}>
              <option value="one-shot">One-Shot</option>
              <option value="loop">Loop</option>
            </select>
          </label>
          <OverdubControl id={id} loop={data.loop} playing={data.playing} layerCount={data.overdubs?.length ?? 0}
            source={data.overdubSource} mode={data.overdubMode} onSourceChange={(source) => data.onOverdubSource(id, source)}
            onModeChange={(mode) => data.onOverdubMode?.(id, mode)}
            onRecord={() => data.onOverdub(id)} onUndo={() => data.onUndoOverdub(id)}
            onExtract={() => data.onExtractLayer?.(id)} />
          <DjSyncStrip sync={data.tempo?.sync === "repitch" ? { quantize: data.tempo.quantize === "beat" ? "beat" : "bar" } : undefined}
            disabled={!data.loop} title={data.loop ? undefined : "Set Mode to Loop for DJ sync"}
            onChange={(djSync) => data.onTempoChange(id, djSync
              ? { originalBpm: bpmOriginal, sync: "repitch", quantize: djSync.quantize, beatOrigin: data.tempo?.beatOrigin, offsetBeats: data.tempo?.offsetBeats }
              : data.tempo ? { ...data.tempo, sync: "off", quantize: "none" } : undefined)}
            onNudge={(dir) => { if (data.tempo) data.onTempoChange(id, { ...data.tempo,
              offsetBeats: Math.max(-0.5, Math.min(0.5, (data.tempo.offsetBeats ?? 0) + dir * 0.01)) || undefined }); }}
            onBend={(factor) => setLoopBend(id, factor)} />
        </div>

        <div className="card-source-actions source-edits nodrag nopan nowheel">
          <button type="button" className="card-action" aria-pressed={Boolean(data.reversePlayback)}
            title="Reverse playback: the selection plays End to Start (loop, one-shot and notes). The audio itself is not changed — toggle off to play forward again."
            onClick={() => data.onSettingsChange(id, { reversePlayback: data.reversePlayback ? undefined : true })}>Reverse</button>
          <button type="button" className="card-action" title="Normalize the selected audio to −1 dBFS"
            onClick={() => data.onAudioEdit(id, "normalize")}>Normalize</button>
          <button type="button" className="card-action" title="Trim silence from both ends of the selection"
            onClick={() => data.onAudioEdit(id, "trim-silence")}>Trim silence</button>
          <SilenceControls start={data.sampleStart} end={data.sampleEnd} duration={data.duration} parts={data.parts}
            onKeepSelection={() => data.onAudioEdit(id, "keep-selection")}
            readPlayhead={data.playing || data.paused ? readPlayhead : undefined}
            onApply={(edit) => data.onAudioEdit(id, edit)} />
          <span className="heads-tools" role="group" aria-label="Playheads">
          <span className="playheads-label" title="Head 1 is the region above. Extra heads loop their own slice at their own speed, direction and pan — and sound with every note: piano keys, computer keyboard, MIDI and note wires retrigger all heads.">
            Heads {(data.playheads?.length ?? 0) + 1}/4</span>
          {(data.playheads?.length ?? 0) < maxExtraPlayheads &&
            <button type="button" className="card-action" aria-label="Add playhead"
              onClick={() => { setFoldHeads(false); setPlayheads([...(data.playheads ?? []), defaultPlayhead(data.playheads ?? [])]); }}>
              + Head</button>}
            {!!data.playheads?.length && <button className="card-action" type="button" aria-expanded={!foldHeads}
              aria-label="Playhead controls" onClick={() => setFoldHeads(value => !value)}>{foldHeads ? "▸" : "▾"}</button>}
          </span>
        </div>
        <div className="sample-trim has-fades" role="group" aria-label="Selection and playhead">
          <CardKnob id={`start-${id}`} label="Start" modulationParameter="sampleStart" resetValue={0} min={0} max={data.duration} step={0.01} fineStep={frame} fineStepPerPixel title="Selection start. Ctrl + arrow or Ctrl-drag for single frames" value={data.sampleStart} exactValue
            display={formatSampleTime} valueText={`${Number(data.sampleStart.toFixed(6))} seconds`}
            onChange={(start) => updateRegion({
              sampleStart: Math.max(0, Math.min(frameTime(start), frameTime(data.sampleEnd - frame))), sampleEnd: data.sampleEnd,
            })} />
          <CardKnob id={`end-${id}`} label="End" modulationParameter="sampleEnd" resetValue={data.duration} min={0} max={data.duration} step={0.01} fineStep={frame} fineStepPerPixel title="Selection end. Ctrl + arrow or Ctrl-drag for single frames" value={data.sampleEnd} exactValue
            display={formatSampleTime} valueText={`${Number(data.sampleEnd.toFixed(6))} seconds`}
            onChange={(end) => updateRegion({
              sampleStart: data.sampleStart, sampleEnd: Math.min(data.duration, Math.max(frameTime(end), frameTime(data.sampleStart + frame))),
            })} />
          <CardKnob id={`playhead-${id}`} label="Playhead" modulationParameter="playheadStart" resetValue={data.sampleStart}
            min={data.sampleStart} max={Math.max(data.sampleStart, data.sampleEnd - frame)} step={0.01}
            fineStep={frame} fineStepPerPixel exactValue
            title="Where the sample starts, inside the Start–End selection. Dragging jumps playback there; Stop returns here and the next Play starts here. Double-click returns to the selection Start."
            value={effectivePlayhead}
            display={formatSampleTime}
            valueText={`${Number(effectivePlayhead.toFixed(6))} seconds`}
            onChange={(position) => { setSeekPosition(position); seekSoundThing(id, position);
              data.onSettingsChange(id, { playheadStart: position > data.sampleStart ? position : undefined }); }} />
          <FadeControls fades={data} length={data.sampleEnd - data.sampleStart} onChange={(fades) => data.onSettingsChange(id, fades)} />
        </div>
        <div className="playheads nodrag nopan nowheel" hidden={foldHeads || !data.playheads?.length}>
          {(data.playheads ?? []).map((head, index) => (
            <div key={index} className="playhead-row" role="group" aria-label={`Playhead ${index + 2}`}>
              <span className="playhead-dot" style={{ background: playheadColors[index] }} aria-hidden="true" />
              <span className="playhead-name">H{index + 2}</span>
              <CardKnob label="Start" ariaLabel={`H${index + 2} start`} modulationParameter={`head${index + 2}Start`} min={0} max={99} step={1} resetValue={50}
                value={Math.round(head.start * 100)} display={value => `${Math.round(value)}%`}
                title="Head region start (% of source)"
                onChange={(value) => patchHead(index, { start: Math.min(value / 100, head.end - 0.01) })} />
              <CardKnob label="End" ariaLabel={`H${index + 2} end`} modulationParameter={`head${index + 2}End`} min={1} max={100} step={1} resetValue={100}
                value={Math.round(head.end * 100)} display={value => `${Math.round(value)}%`}
                title="Head region end (% of source)"
                onChange={(value) => patchHead(index, { end: Math.max(value / 100, head.start + 0.01) })} />
              <CardKnob label="Head" ariaLabel={`H${index + 2} playhead`} modulationParameter={`head${index + 2}Phase`} min={0} max={99} step={1} resetValue={0}
                value={Math.round((head.phase ?? 0) * 100)} display={value => `${Math.round(value)}%`}
                title="Head playhead position (% through its region)"
                onChange={(value) => patchHead(index, { phase: value > 0 ? value / 100 : undefined })} />
              <CardKnob label="Speed" ariaLabel={`H${index + 2} speed`} modulationParameter={`head${index + 2}Speed`} min={0.25} max={2} step={0.01} resetValue={0.5}
                value={head.speed} display={value => `${value.toFixed(2)}×`}
                title="Head speed on top of the card tempo"
                onChange={(speed) => patchHead(index, { speed })} />
              <CardKnob label="Pan" ariaLabel={`H${index + 2} pan`} modulationParameter={`head${index + 2}Pan`} min={-100} max={100} step={1} resetValue={0}
                value={head.pan} display={value => value === 0 ? "C" : `${Math.abs(Math.round(value))}${value < 0 ? "L" : "R"}`}
                title="Head stereo pan"
                onChange={(pan) => patchHead(index, { pan })} />
              <CardKnob label="Pitch" ariaLabel={`H${index + 2} pitch`} modulationParameter={`head${index + 2}Pitch`} min={-24} max={24} step={1} resetValue={0}
                value={head.pitch ?? 0} display={value => `${value > 0 ? "+" : ""}${Math.round(value)} st`}
                title="Head pitch shift in semitones, independent of speed"
                onChange={(pitch) => patchHead(index, { pitch: Math.round(pitch) || undefined })} />
              <CardKnob label="→Speed" ariaLabel={`H${index + 2} speed end`} modulationParameter={`head${index + 2}SpeedEnd`} min={0.25} max={2} step={0.01} resetValue={head.speed}
                value={head.speedEnd ?? head.speed} display={value => `${value.toFixed(2)}×`}
                title="Speed envelope: head speed ramps to this over each cycle"
                onChange={(speedEnd) => patchHead(index, { speedEnd: Math.abs(speedEnd - head.speed) < 0.005 ? undefined : speedEnd })} />
              <button type="button" className="card-action" aria-label={`H${index + 2} hold`}
                aria-pressed={Boolean(head.hold)} title="Granular hold: freeze a short grain at the head playhead"
                onClick={() => patchHead(index, { hold: head.hold ? undefined : true })}>Hold</button>
              <button type="button" className="card-action" aria-label={`H${index + 2} reverse`}
                aria-pressed={head.direction === -1} title="Play this head backwards"
                onClick={() => patchHead(index, { direction: head.direction === 1 ? -1 : 1 })}>Rev</button>
              <button type="button" className="card-action" aria-label={`Remove playhead ${index + 2}`}
                onClick={() => setPlayheads((data.playheads ?? []).filter((_, i) => i !== index))}>×</button>
            </div>
          ))}
        </div>
        </>
      )}
      {!empty && <div className={!rack ? "sample-performance" : undefined}>
      {!rack && <div className="card-performance">
        {referenceId && loopTempo ? <span className="linked-tempo nodrag nopan nowheel">
          <output className="linked-playback-bpm" aria-label="Linked playback BPM">
            {Number((loopTempo.originalBpm * data.playbackRate).toFixed(2))} BPM
          </output>
          <label className="link-ratio">×
            <select aria-label="Timing link ratio" title="Rational timing link: follower BPM = reference BPM × ratio. Changing it resets phase."
              value={String(loopTempo.linkRatio ?? 1)}
              onChange={(event) => data.onTempoChange(id, { ...loopTempo,
                linkRatio: Number(event.currentTarget.value) === 1 ? undefined : Number(event.currentTarget.value),
                offsetBeats: undefined })}>
              {linkRatios.map(({ value, label }) => <option key={label} value={String(value)}>{label}</option>)}
            </select>
          </label>
        </span> : <PlaybackTempoControl originalBpm={bpmOriginal}
          rate={followsTempo ? masterBpm / bpmOriginal : data.playbackRate}
          {...(!loopTempo && { minRate: minCardRate, maxRate: maxCardRate })}
          onRateChange={changePlaybackRate}
          onOriginalBpmChange={(originalBpm) => data.onTempoChange(id, {
            ...(data.tempo ?? { sync: "off" as const, quantize: "none" as const }), originalBpm })} />}
        <button className="card-action nodrag" type="button" title="Keep sample pitch when changing playback tempo"
          aria-pressed={!!data.stretch} onClick={() => data.onCardChange(id, { stretch: !data.stretch })}>Stretch</button>
        <BeatOffsetControl value={data.tempo?.offsetBeats ?? 0}
          onChange={(offsetBeats) => data.onTempoChange(id, { ...(data.tempo ?? { originalBpm: masterBpm, sync: "off" as const, quantize: "none" as const }),
            offsetBeats: offsetBeats || undefined })} />
        <CardKnob label="Pitch" modulationParameter="samplePitch" min={-maxSamplePitch} max={maxSamplePitch} step={1} resetValue={0}
          value={data.samplePitch ?? 0} display={value => `${value > 0 ? "+" : ""}${value} st`}
          title="Shift pitch in semitones without changing Rate or BPM"
          onChange={samplePitch => data.onCardChange(id, { samplePitch: samplePitch || undefined })} />
        {instrument && <CardKnob label="Gate" modulationParameter="gateLength" resetValue={100} min={5} max={100} step={1} value={instrument.gateLength ?? 100}
          display={(value) => `${Math.round(value)}%`} valueText={`${instrument.gateLength ?? 100}% gate length`}
          onChange={(gateLength) => data.onInstrumentChange(id, { gateLength })} />}
        {panWidth}
        {level}
        <span className="card-mute-solo nodrag nopan nowheel">{muteSolo}</span>
        {data.loop && <CardKnob label="Loop crossfade" min={-1} max={maxLoopCrossfadeMs} step={1} resetValue={-1}
          value={data.loopCrossfadeMs ?? -1} display={value => value < 0 ? "Auto" : `${value} ms`}
          title="Blend the end and beginning at each wrap. Auto uses the original de-click. 0 ms turns it off."
          onChange={value => data.onSettingsChange(id, { loopCrossfadeMs: value < 0 ? undefined : value })} />}
      </div>}
      {bpmTools}
      {!rack && instrument && <InstrumentControls previewOnly={data.previewOnly} target={{ id, sourceId: data.sourceId, instrument, volumeDb: data.volumeDb,
        sampleStart: data.sampleStart, sampleEnd: data.sampleEnd, fadeIn: data.fadeIn, fadeOut: data.fadeOut, fadeInCurve: data.fadeInCurve, fadeOutCurve: data.fadeOutCurve, sectionAutomation: data.sectionAutomation, reversePlayback: data.reversePlayback, spectralEdits: data.spectralEdits, playheads: data.playheads, multisample: data.multisample,
        tempoRate: cardTempoRate(data, masterBpm) }}
        onError={data.onPianoError} onChange={(changes) => data.onInstrumentChange(id, changes)}
        onNoteWire={(note, on) => playNoteWire(id, note, on)}
        onPlayed={(note) => captureEvent(id, { note })}>{cardBottom}</InstrumentControls>}
      </div>}
      {(rack || !instrument) && cardBottom}
    </article>
  );
}

export const cardViewContext = createContext<{ locked: ReadonlySet<string>; toggleLock: (id: string) => void; colorGroups?: ColorGroups; renameColorGroup?: (color: CardColor, name: string) => void }>({
  locked: new Set(), toggleLock: () => {}, renameColorGroup: () => {},
});

export const CanvasCard = memo(function CanvasCard(props: NodeProps<SoundThingNode>) {
  const { id, data } = props;
  const [compact, setCompact] = useState(false);
  const overview = useOverview();
  const { armedId } = useContext(instrumentRouting);
  const { locked, toggleLock, colorGroups, renameColorGroup } = useContext(cardViewContext);
  return <CardIdentity.Provider value={{ cardId: id, playing: Boolean(data.playing || data.sequencePlaying), color: data.color, bookmarks: data.bookmarks, colorGroups, renameColorGroup,
    compact, toggleCompact: () => setCompact(value => !value),
    locked: locked.has(id), toggleLock: () => toggleLock(id),
    scenePinned: data.scenePinned,
    toggleScenePin: (data.pattern || data.sequencer || data.rack || (data.sourceId && data.loop))
      ? () => data.onCardChange(id, { scenePinned: !data.scenePinned }) : undefined,
    randomize: data.rack || data.morph || data.macroXy || !data.onRandomize ? undefined : () => data.onRandomize!(id),
    clearSettings: canClearCard(data) && data.onClearCard ? () => data.onClearCard!(id) : undefined,
    setBookmarks: bookmarks => data.onCardChange(id, { bookmarks: Object.keys(bookmarks).length ? bookmarks : undefined }),
    rename: sourceName => data.onCardChange(id, { sourceName }),
    recolor: color => data.onCardChange(id, { color }) }}>
    {/* The shell carries has-overview in React's own render: adding it
        to the React Flow node wrapper by hand lost it whenever React
        Flow rewrote the wrapper class (selecting/dragging a tile),
        leaving the full card showing through under the tile. */}
    <div className={overview ? "card-shell has-overview" : "card-shell"}>
      <OverviewContext.Provider value={overview}><CanvasCardBody {...props} /></OverviewContext.Provider>
      {overview && <CardOverview id={id} data={data} armed={armedId === id} />}
    </div>
  </CardIdentity.Provider>;
});

function CanvasCardBody(props: NodeProps<SoundThingNode>) {
  const { id, data } = props;
  const { effects, outputs, bpm, signalSources, hasModulators, hasEnvelope, destinations, mapped, pending, noteDestinations, setNoteOutputs,
    setOutputs, setControlSource, mapParameter, unmapParameter, updateMapping, updateModulator, cancelMapping } = useContext(routingControls);
  const { armedId, resonatorHeld, setResonatorHeld, synthHeld, setSynthHeld, effectHeld, setEffectHeldNote, notePlayers, toggleNotePlayer } = useContext(instrumentRouting);
  const device = useContext(deviceControls);
  if (data.device) return <DeviceCard id={id} name={data.sourceName} device={data.device}
    ports={{ audioIn: data.device.audioInputs.length > 0, audioOut: data.device.audioOutputs.length > 0,
      noteIn: data.device.noteInputs.length > 0, noteOut: data.device.noteOutputs.length > 0,
      modulationIn: true, modulationOut: data.device.modulationOutputs.length > 0 }}
    armed={armedId === id} playing={device.playing.has(id)}
    onArm={() => data.onArm(id)} onPlay={() => device.play(id)} onStop={() => device.stop(id)}
    onOpen={() => device.open(id)} onUngroup={() => device.ungroup(id)}
    onMacro={(index, value) => device.macro(id, index, value)}
    onMacroName={(index, name) => device.macroName(id, index, name)} />;
  const xyMode = data.xyMode ?? (data.macroXy && !data.morph ? "macro" : "morph");
  const switchXy = (mode: "morph" | "macro") => data.onCardChange(id, {
    xyMode: mode,
    morph: data.morph ?? structuredClone(defaultMorph),
    macroXy: data.macroXy ?? structuredClone(defaultMacroXy),
  });
  if ((data.morph || data.macroXy) && xyMode === "morph") return <MorphCard id={id} name={data.sourceName} value={data.morph ?? structuredClone(defaultMorph)}
    onMorph={action => data.onMorph?.(id, action)} onMode={switchXy} />;
  if (data.morph || data.macroXy) return <MacroXyCard id={id} name={data.sourceName} value={data.macroXy ?? structuredClone(defaultMacroXy)}
    destinations={destinations}
    onMacro={action => data.onMacroXy?.(id, action)} onMode={switchXy} />;
  if (data.crossfader) return <CrossfaderCard id={id} name={data.sourceName} value={data.crossfader}
    sources={signalSources.filter(source => !effects.some(effect => effect.id === source.id))}
    masterBpm={bpm}
    onDeckTempo={(side, deck) => data.onDeckTempo?.(id, side, deck)}
    onDeckNudge={(side, factor) => data.onDeckNudge?.(id, side, factor)}
    change={crossfader => data.onCardChange(id, { crossfader })} />;
  if (data.pattern) {
    return <PatternCard id={id} name={data.sourceName} settings={data.pattern} playing={data.playing}
      currentCells={data.patternCells} currentCycles={data.patternCycles} progress={data.stepProgress} bpm={bpm}
      onChange={(settings) => data.onPatternChange(id, settings)}
      cueState={data.patternCue} onCueExit={() => data.onPatternCue?.(id)}
      queuedLanes={data.patternQueued} onLaunchAll={() => data.onPatternLaunchAll?.(id)}
      onLaunchRow={(row) => data.onPatternLaunchRow?.(id, row)}
      onPlay={(startCell) => data.onPatternPlay(id, startCell)} onStop={() => data.onPatternStop(id)}
      onLaunchLane={(lane) => data.onPatternLaunchLane?.(id, lane)}
      onDuplicate={() => data.onDuplicate(id)} onDjNudge={(dir) => data.onDjNudge?.(id, dir)} onDjBend={(factor) => data.onDjBend?.(id, factor)} />;
  }
  if (data.sequencer) {
    return <SequencerCard id={id} name={data.sourceName} settings={data.sequencer}
      playing={Boolean(data.sequencePlaying)} currentStep={data.sequenceStep}
      armed={armedId === id} onArm={() => data.onArm(id)}
      onChange={(settings) => data.onSequencerChange(id, settings)}
      onPlay={() => data.onSequencerPlay(id)} onStop={() => data.onSequencerStop(id)}
      onAudition={(rowIndex, midi, velocity) => data.onSequencerAudition?.(id, rowIndex, midi, velocity)}
      onDuplicate={() => data.onDuplicate(id)} onDjNudge={(dir) => data.onDjNudge?.(id, dir)} onDjBend={(factor) => data.onDjBend?.(id, factor)} />;
  }
  if (data.modulator) {
    const available = destinations.map((target) => ({ ...target,
      parameters: target.parameters.filter((parameter) =>
        !mapped.has(modulationRouteKey({ sourceId: id, targetId: target.id, parameter }))),
    }));
    const pendingTarget = pending?.sourceId === id && available.some((target) => target.id === pending.targetId && target.parameters.length)
      ? pending.targetId : undefined;
    return <ModulationCard id={id} name={data.sourceName} settings={data.modulator} bpm={bpm}
      mappings={(data.modulationTargets ?? []).filter(({ targetId, parameter }) =>
        destinations.some((target) => target.id === targetId && target.parameters.includes(parameter)))}
      destinations={available} pending={pendingTarget} onCancel={cancelMapping}
      onMap={(target) => mapParameter(id, target)} onUnmap={(target) => unmapParameter(id, target)}
      onMappingChange={target => updateMapping(id, target)}
      onChange={(settings) => updateModulator(id, settings)} />;
  }
  if (!data.effect) return <SoundThing {...props} />;
  if (data.effect.type === "noteEcho") return <NoteEchoCard id={id} name={data.sourceName} settings={data.effect} bpm={bpm}
    armed={armedId === id} onArm={() => data.onArm(id)}
    onMode={(mode) => mode === "player" && data.onEffectChange(id, (current) => current.type === "noteEcho" ? noteEchoToPlayer(current) : current)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "noteEcho" ? { ...current, ...changes } : current)}>
    <NotePicker selfId={id} destinations={noteDestinations} targetIds={data.noteOutputIds}
      onTargets={(ids) => setNoteOutputs(id, ids)} />
  </NoteEchoCard>;
  if (data.effect.type === "noteFx") return <NoteFxCard id={id} name={data.sourceName} settings={data.effect} bpm={bpm}
    armed={armedId === id} playing={notePlayers.has(id)} onArm={() => data.onArm(id)}
    onTogglePlay={() => toggleNotePlayer(id)}
    onMode={(mode) => mode === "echo" && data.onEffectChange(id, (current) => current.type === "noteFx" ? notePlayerToEcho(current) : current)}
    onChange={(changes) => { if (changes.hold === undefined && "hold" in changes || changes.bypass) stopHeldNoteFx(id);
      data.onEffectChange(id, (current) => current.type === "noteFx" ? { ...current, ...changes } : current); }}>
    <NotePicker selfId={id} destinations={noteDestinations} targetIds={data.noteOutputIds}
      onTargets={(ids) => setNoteOutputs(id, ids)} />
  </NoteFxCard>;
  const ports = { id, name: data.sourceName, outputIds: data.outputEffectIds, masterOutput: data.masterOutput,
    controlOutput: effects.some((effect) => effect.id !== id && (effect.settings.type === "ducker" || effect.settings.type === "vocoder" || effect.settings.type === "crossSynth" || (effect.settings.type === "utilityFx" && effect.settings.family === "gate"))) || hasEnvelope,
    modulationInput: hasModulators,
    destinations: effects.filter((effect) => acceptsAudioInput(effect.settings.type)),
    onOutputs: (effectIds: string[], master: boolean | undefined) => setOutputs(id, effectIds, master) };
  if (data.effect.type === "delay") return <DelayCard {...ports} settings={data.effect} bpm={bpm}
    onMode={(mode) => data.onEffectChange(id, (current) => current.type === "delay" ? convertDelayMode(current, mode) : current)}
    onTaps={(taps) => data.onEffectChange(id, (current) => current.type === "delay" && taps > 1
      ? delayToMultitap(current, taps) : current)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "delay" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "reverb") return <ReverbCard {...ports} settings={data.effect}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "reverb" ? { ...current, ...changes } : current)}
    onLoad={(file) => data.onLoadImpulse(id, file)} onImpulseDrop={(transfer) => data.onAudioDrop(transfer, id)} />;
  if (data.effect.type === "ducker") return <DuckerCard {...ports} settings={data.effect} keyId={data.controlSourceId}
    keys={signalSources.filter((source) => canConnectSignal(outputs, source.id, id))}
    onKey={(sourceId) => setControlSource(id, sourceId)}
    onMode={(mode) => mode === "gate" && data.onEffectChange(id, (current) => current.type === "ducker" ? duckerToGate(current) : current)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "ducker" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "distortion" || data.effect.type === "compressor" || data.effect.type === "limiter") return <DynamicsCard {...ports} settings={data.effect}
    onDriveMode={data.effect.type === "distortion"
      ? (mode) => data.onEffectChange(id, (current) => current.type !== "distortion" ? current : mode === "fold" ? driveToFold(current) : mode === "crush" ? driveToCrush(current) : mode === "noise" ? driveToNoise(current) : { ...current, mode })
      : undefined}
    onDynamicsMode={(mode) => data.onEffectChange(id, (current) => current.type === "compressor" && mode === "limit" ? compressorToLimiter(current)
      : current.type === "limiter" && mode !== "limit" ? { ...limiterToCompressor(current), mode } : current)}
    onChange={(settings) => data.onEffectChange(id, (current) => current.type === settings.type ? settings : current)} />;
  if (data.effect.type === "resonator") return <ResonatorCard {...ports} settings={data.effect}
    armed={armedId === id} heldNotes={resonatorHeld.get(id) ?? []}
    onArm={() => data.onArm(id)} onHeldNotes={(notes) => setResonatorHeld(id, notes,
      notes.filter((note) => !(resonatorHeld.get(id) ?? []).includes(note)))}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "resonator" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "tape") return <TapeCard {...ports} settings={data.effect}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "tape" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "synth") return <SynthCard {...ports} settings={data.effect}
    armed={armedId === id} heldNotes={synthHeld.get(id) ?? []}
    onArm={() => data.onArm(id)} onHeldNotes={(notes, changed) => setSynthHeld(id, notes, changed)}
    onReanalyze={data.onSynthReanalyze ? () => data.onSynthReanalyze!(id) : undefined}
    onAudition={data.onSynthAudition ? (which) => data.onSynthAudition!(id, which) : undefined}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "synth" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "shuffler") return <ShufflerCard {...ports} settings={data.effect}
    onMode={() => data.onEffectChange(id, (current) => current.type === "shuffler" ? slicerToStutter(current) : current)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "shuffler" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "granulator") return <GranulatorCard {...ports} settings={data.effect}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "granulator" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "multitap") return <MultitapCard {...ports} settings={data.effect}
    onMode={(mode) => data.onEffectChange(id, (current) => current.type === "multitap" ? convertDelayMode(current, mode) : current)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type !== "multitap" ? current
      : changes.taps !== undefined && changes.taps <= 1 ? multitapToDelay(current)
      : { ...current, ...changes })} />;
  if (data.effect.type === "bitcrush") return <BitcrushCard {...ports} settings={data.effect}
    onMode={(mode) => data.onEffectChange(id, (current) => current.type !== "bitcrush" ? current : mode === "noise" ? degradeToNoise(current) : mode === "crush" ? current : mode === "fold" ? driveToFold(degradeToDrive(current)) : { ...degradeToDrive(current), mode })}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "bitcrush" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "noisify") return <NoisifyCard {...ports} settings={data.effect}
    onMode={(mode) => data.onEffectChange(id, (current) => current.type !== "noisify" ? current : mode === "crush" ? degradeToCrush(current) : mode === "noise" ? current : mode === "fold" ? driveToFold(degradeToDrive(current)) : { ...degradeToDrive(current), mode })}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "noisify" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "vocoder") return <VocoderCard {...ports} settings={data.effect}
    carrierId={data.controlSourceId}
    carriers={signalSources.filter((source) => source.id !== id && canConnectSignal(outputs, source.id, id))}
    onCarrier={(sourceId) => setControlSource(id, sourceId)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "vocoder" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "spectral") return <SpectralCard {...ports} settings={data.effect}
    onMode={(mode) => data.onEffectChange(id, (current) => current.type === "spectral" ? convertDelayMode(current, mode) : current)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "spectral" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "wavefolder") return <WavefolderCard {...ports} settings={data.effect}
    onMode={(mode) => data.onEffectChange(id, (current) => current.type !== "wavefolder" ? current : mode === "fold" ? current : mode === "crush" ? driveToCrush(driveToClip(current)) : mode === "noise" ? driveToNoise(driveToClip(current)) : { ...driveToClip(current), mode })}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "wavefolder" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "repeater") return <RepeaterCard {...ports} settings={data.effect}
    onMode={() => data.onEffectChange(id, (current) => current.type === "repeater" ? slicerToShuffle(current) : current)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "repeater" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "freqShift") return <FreqShiftCard {...ports} settings={data.effect}
    onMode={(mode) => mode === "pitch" && data.onEffectChange(id, (current) => current.type === "freqShift" ? freqToPitch(current) : current)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "freqShift" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "granularDelay") return <GranularDelayCard {...ports} settings={data.effect}
    onMode={(mode) => data.onEffectChange(id, (current) => current.type === "granularDelay" ? convertDelayMode(current, mode) : current)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "granularDelay" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "crossSynth") return <CrossSynthCard {...ports} settings={data.effect}
    armed={armedId === id} heldNotes={effectHeld.get(id) ?? []}
    onArm={() => data.onArm(id)} onHeldNote={(note, on) => setEffectHeldNote(id, note, on)}
    shapeId={data.controlSourceId}
    shapes={signalSources.filter((source) => source.id !== id && canConnectSignal(outputs, source.id, id))}
    onShape={(sourceId) => setControlSource(id, sourceId)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "crossSynth" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "physical") return <PhysicalCard {...ports} settings={data.effect}
    armed={armedId === id} heldNotes={effectHeld.get(id) ?? []}
    onArm={() => data.onArm(id)} onHeldNote={(note, on) => setEffectHeldNote(id, note, on)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "physical" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "bus") return <BusCard {...ports} settings={data.effect}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "bus" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "utilityFx") return <UtilityFxCard {...ports} settings={data.effect}
    keyId={data.controlSourceId}
    keys={signalSources.filter((source) => source.id !== id && canConnectSignal(outputs, source.id, id))}
    onKey={(sourceId) => setControlSource(id, sourceId)}
    onMode={(mode) => data.onEffectChange(id, (current) => current.type !== "utilityFx" ? current
      : mode === "frequency" && current.family === "pitch" ? pitchToFreq(current)
      : (mode === "duck" || mode === "rhythm") && current.family === "gate" ? gateToDucker(current, mode === "duck" ? "sidechain" : "rhythm") : current)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "utilityFx" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "liveInput") return <LiveInputCard {...ports} settings={data.effect}
    onCapture={(bars) => data.onLiveCapture?.(id, bars)}
    onChange={(changes) => data.onEffectChange(id, (current) => current.type === "liveInput" ? { ...current, ...changes } : current)} />;
  if (data.effect.type === "eq") return <EqCard {...ports} settings={data.effect}
    onMode={(mode) => mode === "filter" && data.onEffectChange(id, (current) => current.type === "eq" ? eqToFilter(current) : current)}
    onChange={(settings) => data.onEffectChange(id, (current) => current.type === "eq" ? settings : current)} />;
  return <FilterCard {...ports} settings={data.effect}
    onMode={(mode) => mode === "eq" && data.onEffectChange(id, (current) => "cutoff" in current ? filterToEq(current) : current)}
    onChange={(changes) => data.onEffectChange(id, (current) =>
      "cutoff" in current ? { ...current, ...changes } : current)} />;
}

// Panels that only appear on demand load as their own chunks.
const FilesPanel = lazy(() => import("./components/FilesPanel"));
const ThemeEditor = lazy(() => import("./components/ThemeEditor"));
const PerformancePage = lazy(() => import("./components/PerformancePage").then((m) => ({ default: m.PerformancePage })));

const nodeTypes: NodeTypes = { soundThing: CanvasCard };

function standaloneSound(card: StoredSoundThing): StoredSoundThing {
  return {
    ...card,
    solo: undefined,
    midiBindings: undefined,
    tempo: card.tempo && { ...card.tempo, linkReferenceId: undefined, linkRatio: undefined },
    overdubSource: card.overdubSource?.startsWith("card:") ? undefined : card.overdubSource,
    pattern: card.pattern && { columns: [] },
    sequencer: card.sequencer && { rows: [], length: card.sequencer.length },
  };
}

async function prepareWorkspaceAudio(snapshot: WorkspaceSnapshot) {
  const sources = await loadAudioSources([...referencedSourceIds(snapshot.soundThings, snapshot.routing)]);
  const audio = new Map<string, PreparedAudioSource>();
  // Decode a few sources at a time: restoring a many-source project was
  // serialized on decodeAudioData, but unbounded parallelism would spike
  // memory with encoded + decoded copies of every file at once. Decoded
  // buffers are shared per source id (imports dedupe by content hash), so
  // memory scales with distinct audio, not card count.
  let next = 0;
  const failures: { index: number; error: unknown }[] = [];
  await Promise.all(Array.from({ length: Math.min(4, sources.length) }, async () => {
    while (next < sources.length) {
      const index = next++;
      const source = sources[index];
      try {
        audio.set(source.id, await prepareAudioSource(await source.blob.arrayBuffer()));
      } catch (error) {
        failures.push({ index, error });
      }
    }
  }));
  if (failures.length) throw failures.sort((a, b) => a.index - b.index)[0].error;
  return audio;
}

// Lazy restore/open: cards render immediately from persisted duration +
// waveform peaks; each source decodes on first play/select/hover/edit.
// Existence is verified from IDs alone, without reading any audio blob.
async function lazyWorkspaceAudio(snapshot: WorkspaceSnapshot) {
  const referenced = [...referencedSourceIds(snapshot.soundThings, snapshot.routing)];
  const stored = new Set(await listAudioSourceIds());
  if (referenced.some((id) => !stored.has(id))) {
    throw new Error("A sound thing is missing its audio source.");
  }
  const meta = new Map<string, { duration: number; waveform: number[] }>();
  for (const card of snapshot.soundThings) {
    if (card.sourceId && !meta.has(card.sourceId)) {
      meta.set(card.sourceId, { duration: card.duration, waveform: card.waveform });
    }
  }
  return new Map<string, LazyAudioSource>(referenced.map((id) => [id, {
    duration: meta.get(id)?.duration ?? 0,
    waveform: meta.get(id)?.waveform ?? [],
    load: async () => {
      const [source] = await loadAudioSources([id]);
      return prepareAudioSource(await source.blob.arrayBuffer());
    },
  }]));
}

function confirmLargeAudio(name: string, source: PreparedAudioSource): boolean {
  const bytes = largeAudioSize(source.audio);
  return bytes === null || window.confirm(
    `"${name}" uses about ${Math.round(bytes / 1_000_000)} MB of decoded audio memory. Continue?`,
  );
}

// Import tempo: a BPM stated by the file (metadata, then filename) is
// exact and wins over audio detection, which can half/double-time.
// Detection still supplies the beat origin when it agrees with the
// known BPM (or its half/double). Short/long audio skips detection
// but a known BPM still seeds the card.
function importTempo(known: KnownTempo | undefined, duration: number,
  audio: AudioBuffer | undefined): DetectedTempo | undefined {
  const detected = audio && duration >= 2 && duration <= 180
    ? detectTempo(Array.from({ length: Math.min(2, audio.numberOfChannels) },
        (_, i) => audio.getChannelData(i)), audio.sampleRate)
    : undefined;
  const confident = detected && detected.confidence >= tempoDetectThreshold ? detected : undefined;
  if (!known) return confident && { ...confident, source: "detected" as const };
  const agrees = confident && [1, 2, 0.5].some((factor) =>
    Math.abs(confident.bpm * factor - known.bpm) / known.bpm < 0.03);
  return { bpm: known.bpm, beatOrigin: agrees ? confident.beatOrigin : 0,
    confidence: 1, source: known.source };
}

function tempoMessage(tempo: DetectedTempo, name?: string): string {
  const where = tempo.source === "filename" ? " from filename"
    : tempo.source === "metadata" ? " from file metadata" : "";
  const on = name ? ` on ${name}` : "";
  return `${tempo.source && tempo.source !== "detected" ? "" : "Detected "}${tempo.bpm} BPM${where}${on} — SYNC will use it.`;
}

async function manageAudio(blob: Blob, name: string) {
  const bytes = await blob.arrayBuffer();
  // Before decode: decodeAudioData detaches the buffer it is given.
  const known = knownTempo(name, bytes);
  const managed = new Blob([bytes], { type: blob.type });
  const contentHash = await hashAudioBytes(bytes);
  // Buffer sharing: identical audio already stored (duplicate import, slice
  // render, preset) reuses its sourceId/decoded buffer — no second copy
  // in memory or storage. Tempo still resolves: known BPM needs no
  // decode, and detection reuses the decoded buffer when present.
  const existing = await findAudioSourceByHash(contentHash).catch(() => undefined);
  if (existing) {
    registerLazyAudioSource(existing.id, {
      duration: existing.duration, waveform: existing.waveform,
      load: () => prepareAudioSource(bytes.slice(0)),
    });
    const decoded = getDecodedAudio(existing.id)
      ?? (known ? undefined
        : await prepareAudioSource(bytes.slice(0)).then((source) => source.audio).catch(() => undefined));
    const detectedTempo = importTempo(known, existing.duration, decoded);
    return { sourceId: existing.id, sourceName: name, duration: existing.duration, waveform: existing.waveform,
      ...(detectedTempo && { detectedTempo }) };
  }
  const decoded = await prepareAudioSource(bytes);
  if (!confirmLargeAudio(name, decoded)) return null;
  const sourceId = await storeAudioSource({
    id: crypto.randomUUID(), name, mimeType: managed.type, size: managed.size, blob: managed,
    contentHash, duration: decoded.duration, waveform: decoded.waveform,
  });
  retainAudioSource(sourceId, decoded);
  const detectedTempo = importTempo(known, decoded.duration, decoded.audio);
  return { sourceId, sourceName: name, duration: decoded.duration, waveform: decoded.waveform,
    ...(detectedTempo && { detectedTempo }) };
}

type ManagedAudio = NonNullable<Awaited<ReturnType<typeof manageAudio>>>;

async function silenceClips(parts: AudioRegion[], start: number, end: number, smoothEdges: boolean) {
  let offset = 0;
  const edited: AudioRegion[] = [];
  for (const part of parts) {
    const duration = part.end - part.start;
    const from = Math.max(0, start - offset);
    const to = Math.min(duration, end - offset);
    offset += duration;
    if (to <= from) {
      edited.push(part);
      continue;
    }
    const original = await ensureAudioSource(part.sourceId);
    if (!original) throw new Error("The clip source could not be loaded.");
    const audio = await manageAudio(renderSilencedAudio(original, part.start + from, part.start + to,
      smoothEdges, part.start, part.end), part.name);
    if (!audio) return;
    edited.push({ ...part, sourceId: audio.sourceId, start: 0, end: audio.duration });
  }
  return edited;
}

function wholeAudio(audio: ManagedAudio) {
  const { detectedTempo, ...rest } = audio;
  return { ...rest, ...normalizePlaybackSettings({}, audio.duration),
    ...(detectedTempo && { tempo: { originalBpm: detectedTempo.bpm, sync: "off" as const, quantize: "none" as const,
      ...(detectedTempo.beatOrigin > 0.01 && { beatOrigin: detectedTempo.beatOrigin }) } }) };
}

function selectedRegion(data: SoundThingData): Omit<AudioRegion, "fadeIn" | "fadeOut"> {
  return { sourceId: data.sourceId, name: data.sourceName, start: data.sampleStart, end: data.sampleEnd };
}

function draggedRegion(source: SoundThingData | undefined, transfer: DataTransfer) {
  if (!source?.sourceId) return undefined;
  if (!source.rack) return { part: selectedRegion(source), fades: normalizeSampleFades(source), duration: source.duration, waveform: source.waveform, playback: undefined };
  const index = readDraggedPad(transfer);
  if (index === undefined || index >= rackPadCount(source.rack)) return undefined;
  const sample = source.rack.samples?.[index];
  const pad = sample ?? rackSlice(source.rack, index, source.sampleEnd);
  if (!pad) return undefined;
  const sourceId = sample?.sourceId ?? source.sourceId;
  const sound = getDecodedAudio(sourceId);
  if (!sound) {
    // Lazy source not decoded yet (drag before hover prefetch finished):
    // the pad region is stored, so drag still works; decode in background.
    prefetchAudioSource(sourceId);
    if (pad.end <= pad.start) return undefined;
    return {
      part: { sourceId, name: sample?.name ?? source.sourceName, start: pad.start, end: pad.end },
      fades: normalizeSampleFades(pad),
      duration: sourceId === source.sourceId ? source.duration : pad.end,
      waveform: sourceId === source.sourceId ? source.waveform : [],
      playback: { playbackRate: 2 ** ((pad.tune ?? 0) / 12), volumeDb: source.volumeDb + pad.volumeDb },
    };
  }
  const metadata = sourceId === source.sourceId ? source : describeAudio(sound);
  const end = Math.min(sound.duration, pad.end);
  if (end <= pad.start) return undefined;
  return {
    part: { sourceId, name: sample?.name ?? source.sourceName, start: pad.start, end },
    fades: normalizeSampleFades(pad), duration: metadata.duration, waveform: metadata.waveform,
    playback: { playbackRate: 2 ** ((pad.tune ?? 0) / 12), volumeDb: source.volumeDb + pad.volumeDb },
  };
}

function selectionExport(source: SoundThingData | undefined, transfer?: DataTransfer): FileExport | undefined {
  const region = transfer ? draggedRegion(source, transfer)
    : source?.sourceId && !source.rack ? { part: selectedRegion(source), fades: normalizeSampleFades(source) } : undefined;
  if (!region) return;
  const { name, start, end, sourceId } = region.part;
  const audio = getDecodedAudio(sourceId);
  if (!audio) return;
  return {
    name: exportName(name, "-selection.wav"),
    contents() {
      const prepared = prepareLoopBuffer(audio, start, end, { ...region.fades, loop: false });
      const offset = prepared?.sourceOffset ?? 0;
      return renderAudioRange(prepared?.audio ?? audio, start - offset, end - offset);
    },
  };
}

async function renderDraggedFades(part: AudioRegion, fades: SampleFades): Promise<AudioRegion | null> {
  if (!fades.fadeIn && !fades.fadeOut) return part;
  const audio = getDecodedAudio(part.sourceId);
  if (!audio) throw new Error("The dragged audio source could not be loaded.");
  const prepared = prepareLoopBuffer(audio, part.start, part.end, { ...fades, loop: false });
  if (!prepared) return part;
  const channels = Array.from({ length: prepared.audio.numberOfChannels }, (_, index) => prepared.audio.getChannelData(index));
  const managed = await manageAudio(encodeWave(channels, prepared.audio.sampleRate, true), part.name);
  return managed && { ...part, sourceId: managed.sourceId, start: part.start - prepared.sourceOffset,
    end: Math.min(managed.duration, part.end - prepared.sourceOffset) };
}

function formatStorageBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ProjectDownloadDialog({ suggestion, onCancel, onDownload }: {
  suggestion: string;
  onCancel: () => void;
  onDownload: (filename: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(suggestion);
  const base = projectBaseName(name);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.querySelector("input")?.select();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} className="project-download" aria-labelledby="download-title" onCancel={onCancel}>
    <form onSubmit={(event) => {
      event.preventDefault();
      if (base) onDownload(`${base}.soundthing`);
    }}>
      <h2 id="download-title">Save As</h2>
      <label>File name <input value={name} onChange={(event) => setName(event.target.value)} /></label>
      <p>This browser downloads a new .soundthing file.</p>
      <div>
        <button type="button" className="toolbar-button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="toolbar-button primary" disabled={!base}>Download copy</button>
      </div>
    </form>
  </dialog>;
}

type ConnectEntry = { key: string; label: string; group: string; connected: boolean; run: () => void };

// Click a port: connect/disconnect menu (output lists compatible
// inputs, input lists compatible sources; search + filter chips).
// Checked = already wired; clicking a checked entry disconnects it.
function ConnectMenu({ entries, x, y, onClose }: {
  entries: ConnectEntry[];
  x: number; y: number; onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [chip, setChip] = useState("All");
  const [active, setActive] = useState(0);
  const shown = entries.filter((entry) =>
    (chip === "All" || (chip === "Connected" ? entry.connected : entry.group === chip))
    && entry.label.toLowerCase().includes(search.trim().toLowerCase()));
  const groups = [...new Set(shown.map((entry) => entry.group))];
  return <div className="port-wire-menu connect-menu" role="menu" aria-label="Connect"
    style={{ left: Math.max(8, Math.min(x + 14, window.innerWidth - 300)),
      top: Math.max(8, Math.min(y - 10, window.innerHeight - 430)) }}>
    <input className="connect-search" type="search" autoFocus placeholder="Search cards or parameters…"
      aria-label="Search connections" value={search}
      onChange={(event) => { setSearch(event.target.value); setActive(0); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
        else if (event.key === "ArrowDown") { event.preventDefault(); setActive((a) => Math.min(shown.length - 1, a + 1)); }
        else if (event.key === "ArrowUp") { event.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
        else if (event.key === "Enter" && shown[active]) { event.preventDefault(); shown[active].run(); }
      }} />
    <div className="connect-chips">
      {["All", "Connected", "Effects", "Other"].map((name) =>
        <button key={name} type="button" aria-pressed={chip === name}
          onClick={() => { setChip(name); setActive(0); }}>{name}</button>)}
    </div>
    <div className="connect-list">
      {groups.map((group) => <div key={group}>
        <div className="connect-group">{group}</div>
        {shown.filter((entry) => entry.group === group).map((entry) =>
          <button key={entry.key} type="button" role="menuitemcheckbox" aria-checked={entry.connected}
            className={`connect-entry${shown[active] === entry ? " active" : ""}`}
            onMouseEnter={() => setActive(shown.indexOf(entry))}
            onClick={entry.run}>
            <span aria-hidden="true">{entry.connected ? "✓" : "＋"}</span>{entry.label}
          </button>)}
      </div>)}
      {!shown.length && <p className="connect-empty">No compatible cards{search ? ` for “${search}”` : ""}.</p>}
    </div>
    <button type="button" className="port-wire-close" onClick={onClose}>Close</button>
  </div>;
}

function Canvas() {
  const [{ nodes, cardContents }, renderCanvas] = useState<{ nodes: SoundThingNode[]; cardContents: SoundThingNode[] }>(
    () => ({ nodes: [], cardContents: [] }),
  );
  const nodesRef = useRef<SoundThingNode[]>([]);
  // External MIDI output (Settings → MIDI): Sequencer/Chain/Note
  // Player/note-wire notes also go to the chosen synth. The hook is
  // created later; triggers read through this ref.
  const externalMidiRef = useRef<{ send: (note: number, velocity?: number) => (() => void) | undefined;
    allOff: () => void }>({ send: () => undefined, allOff: () => {} });
  const withExternalNote = useCallback((note: number, velocity: number,
    release: (() => void) | undefined): (() => void) | undefined => {
    const off = externalMidiRef.current.send(note, velocity);
    if (!off) return release;
    if (!release) {
      // One-shot voice with no release path: gate the external note
      // briefly so it never sticks.
      window.setTimeout(off, 300);
      return undefined;
    }
    let done = false;
    return () => { if (done) return; done = true; off(); release(); };
  }, []);
  const masterBpmRef = useRef(defaultBpm);
  const lastLinkBpm = useRef(defaultBpm);
  const linkRetries = useRef(new Map<string, number>());
  const syncTempoLink = useCallback(function sync(id: string) {
    window.clearTimeout(linkRetries.current.get(id));
    linkRetries.current.delete(id);
    const target = nodesRef.current.find((node) => node.id === id)?.data;
    const tempo = runningLoopTempo(target);
    const referenceId = tempo?.linkReferenceId;
    const referenceTempo = referenceId && runningLoopTempo(nodesRef.current.find((node) => node.id === referenceId)?.data);
    if (!tempo || !referenceId || !referenceTempo) return;
    const wait = synchronizeLinkedLoop(id, tempo, referenceId, referenceTempo);
    if (wait !== undefined) linkRetries.current.set(id, window.setTimeout(() => sync(id), Math.max(10, Math.ceil(wait * 1000))));
  }, []);
  const setNodes = useCallback((update: SoundThingNode[] | ((current: SoundThingNode[]) => SoundThingNode[])) => {
    const previous = nodesRef.current;
    const next = typeof update === "function" ? update(previous) : update;
    const bpm = masterBpmRef.current;
    if (next === previous && lastLinkBpm.current === bpm) return;
    const linked = reconcileLinkedLoops(previous, next, bpm, lastLinkBpm.current !== bpm, getFreeLoopPlaybackRate);
    lastLinkBpm.current = bpm;
    nodesRef.current = linked.nodes;
    // Keep data consumers stable when React Flow only changes layout, measurement or selection.
    const contentsChanged = previous.length !== linked.nodes.length || linked.nodes.some((node, index) =>
      node.id !== previous[index].id || !sameCardContent(node.data, previous[index].data));
    renderCanvas((current) => ({ nodes: linked.nodes, cardContents: contentsChanged ? linked.nodes : current.cardContents }));
    for (const id of linked.toSync) syncTempoLink(id);
  }, [syncTempoLink]);
  useEffect(() => {
    const retries = linkRetries.current;
    return () => { for (const timer of retries.values()) window.clearTimeout(timer); retries.clear(); };
  }, []);
  const [message, setMessageText] = useState("");
  const [messageSeq, setMessageSeq] = useState(0);
  // Toasts stack (max 3, oldest drops off); each expires on its own.
  const [toasts, setToasts] = useState<{ id: number; text: string; undoable: boolean }[]>([]);
  const setMessage = useCallback((text: string) => {
    setMessageText(text);
    setMessageSeq((seq) => seq + 1);
  }, []);
  // Idea 2: first take sets tempo. Offer state + audition click cleanup;
  // eligibility is decided when recording starts (empty transport, free
  // manual take, no count-in) so a running set is never re-clocked.
  const [tempoOffer, setTempoOffer] = useState<{ cardId: string; bpm: number; beats: number; audition?: number } | null>(null);
  const tempoAuditionStop = useRef<(() => void) | null>(null);
  const firstTakeEligible = useRef<string | null>(null);
  const stopTempoAudition = useCallback(() => {
    tempoAuditionStop.current?.();
    tempoAuditionStop.current = null;
  }, []);
  useEffect(() => stopTempoAudition, [stopTempoAudition]);
  // Bumped when a lazy source finishes decoding so its card re-renders with
  // the full waveform instead of the persisted peaks.
  const [decodedVersion, setDecodedVersion] = useState(0);
  useEffect(() => subscribeToDecodedAudio(() => setDecodedVersion((version) => version + 1)), []);
  // Selecting a card prefetches its lazy decode (keyboard play/edit next).
  const selectedSourceKey = nodes.filter((node) => node.selected && node.data.sourceId)
    .flatMap((node) => [node.data.sourceId,
      ...(node.data.multisample ?? []).map((zone) => zone.sourceId)]).join(",");
  useEffect(() => {
    for (const sourceId of selectedSourceKey.split(",")) prefetchAudioSource(sourceId);
  }, [selectedSourceKey]);
  // Drifting loops: card settings drive the engine wander registry.
  const driftKey = nodes.filter((node) => node.data.drift?.enabled)
    .map((node) => `${node.id}:${JSON.stringify(node.data.drift)}`).join("|");
  useEffect(() => {
    const seen = new Set<string>();
    for (const entry of driftKey ? driftKey.split("|") : []) {
      const split = entry.indexOf(":");
      const id = entry.slice(0, split);
      seen.add(id);
      setLoopDrift(id, JSON.parse(entry.slice(split + 1)) as LoopDrift);
    }
    for (const node of nodesRef.current) {
      if (!seen.has(node.id)) setLoopDrift(node.id, undefined);
    }
  }, [driftKey]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const perfTier = usePerformanceTier();
  const adaptiveMode = useAdaptiveMode();
  useEffect(() => { startAdaptivePerformance(); }, []);
  const storageProtection = useStorageProtection();
  const [autosaveFailed, setAutosaveFailed] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [demoDismissed, setDemoDismissed] = useState(false);
  // The demo banner overlays the bottom-center of the canvas; fits
  // reserve its height so bottom-row tiles (Morph's Mutate) are not
  // hidden behind it (Alex, 0.252.1 screenshot).
  const demoBannerVisible = !demoDismissed && nodes.some((node) => node.id.startsWith("demo-"));
  const fitPadding = demoBannerVisible
    ? { top: "24px", right: "24px", bottom: "84px", left: "24px" } as const : undefined;
  // The canvas overlay (grid/dots/poles/none) and the tiled-canvas layer
  // under it are both part of the theme: choosing a theme switches them,
  // and changing them here edits the current theme. Tiles are not an
  // overlay mode — Canvas tiled sits behind whichever overlay is chosen.
  const [canvasBackground, setCanvasBackground] = useState<CanvasBackground>(() => readThemes().colors.background);
  const [canvasTiled, setCanvasTiled] = useState(() => readThemes().colors.tiledCanvas);
  useEffect(() => {
    const sync = () => { const colors = readThemes().colors; setCanvasBackground(colors.background); setCanvasTiled(colors.tiledCanvas); };
    const storage = (event: StorageEvent) => { if (event.key === themeStorageKey) sync(); };
    window.addEventListener(themeEvent, sync); window.addEventListener("storage", storage);
    return () => { window.removeEventListener(themeEvent, sync); window.removeEventListener("storage", storage); };
  }, []);
  const canvasBackgroundRef = useRef(canvasBackground);
  canvasBackgroundRef.current = canvasBackground;
  const canvasTiledRef = useRef(canvasTiled);
  canvasTiledRef.current = canvasTiled;
  // Theme snapshot carried by the open project (embedded on save, offered
  // on open). Kept in a ref + the workspace snapshot so re-saving preserves
  // it even if the local theme was renamed or deleted; changing the theme
  // by hand clears it, so the next save embeds the new look instead.
  const projectThemeRef = useRef<PortableTheme | undefined>(undefined);
  const [pendingProjectTheme, setPendingProjectTheme] = useState<PortableTheme | undefined>(undefined);
  const [filesOpen, setFilesOpen] = useState(false);
  const [filesEverOpen, setFilesEverOpen] = useState(false);
  useEffect(() => { if (filesOpen) setFilesEverOpen(true); }, [filesOpen]);
  const [projectSnapshots, setProjectSnapshots] = useState<ProjectSnapshot[]>([]);
  const [activeSnapshotId, setActiveSnapshotId] = useState<string | undefined>(
    () => localStorage.getItem("soundthing-active-snapshot") ?? undefined);
  const activeSnapshotRef = useRef(activeSnapshotId);
  const setActiveSnapshot = useCallback((id: string | undefined) => {
    activeSnapshotRef.current = id;
    setActiveSnapshotId(id);
    if (id) localStorage.setItem("soundthing-active-snapshot", id);
    else localStorage.removeItem("soundthing-active-snapshot");
  }, []);
  useEffect(() => {
    if (!filesOpen) return;
    let active = true;
    void listProjectSnapshots().then((entries) => { if (active) setProjectSnapshots(entries); })
      .catch(() => { if (active) setMessage("Couldn't load snapshots."); });
    return () => { active = false; };
  }, [filesOpen]);
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>([]);
  useEffect(() => {
    if (!filesOpen && !settingsOpen) return;
    let active = true;
    void loadRecentProjects().then((entries) => { if (active) setRecentProjects(entries); });
    return () => { active = false; };
  }, [filesOpen, settingsOpen]);
  const rememberProject = useCallback((name: string, handle?: FileSystemFileHandle) => {
    void recordRecentProject({ name, at: Date.now(), handle }).then(setRecentProjects);
  }, []);
  const filesButton = useRef<HTMLButtonElement>(null);
  const folderDrag = useRef<{ id: string; read: () => Promise<File> } | null>(null);
  const insertDeviceAt = useRef<((id: string, position: { x: number; y: number }) => void) | null>(null);
  const wireMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismiss(event: DocumentEventMap["pointerdown"]) {
      const menu = wireMenu.current;
      if (menu?.open && event.target instanceof globalThis.Node && !menu.contains(event.target)) menu.open = false;
      // Notes/Output pickers close on any click outside them.
      if (event.target instanceof globalThis.Node) {
        document.querySelectorAll<HTMLDetailsElement>("details.card-output[open]").forEach((picker) => {
          if (!picker.contains(event.target as globalThis.Node)) picker.open = false;
        });
      }
    }
    function escape(event: DocumentEventMap["keydown"]) {
      if (event.key === "Escape" && wireMenu.current?.open) wireMenu.current.open = false;
    }
    // MiniMap drops below the renderer only while a picker is open (CSS
    // .picker-open), so popovers stay clickable without breaking its drag.
    function pickerToggle() {
      const open = document.querySelector("details.card-output[open]") !== null;
      document.querySelector(".app-shell")?.classList.toggle("picker-open", open);
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", escape);
    document.addEventListener("toggle", pickerToggle, true);
    return () => { document.removeEventListener("pointerdown", dismiss, true); document.removeEventListener("keydown", escape); document.removeEventListener("toggle", pickerToggle, true); };
  }, []);
  const [hiddenWires, setHiddenWires] = useState<Set<string>>(() => new Set());
  // Collapsed canvas groups (by card color / named color group):
  // member cards and their wires hide until expanded again.
  const [collapsedGroups, setCollapsedGroups] = useState<Set<CardColor>>(() => new Set());
  const [perfInspectorOpen, setPerfInspectorOpen] = useState(false);
  const [performanceMode, setPerformanceMode] = useState(() => {
    try { return localStorage.getItem("soundthing-performance-mode") === "1"; } catch { return false; }
  });
  const [lockedCards, setLockedCards] = useState<Set<string>>(() => new Set());
  // Canvas interactivity (Controls lock button): off freezes card
  // dragging, selecting and wire connecting so the canvas can be
  // panned/inspected without moving anything. Per-node `draggable`
  // below must include this, or it overrides the toggle (the old bug:
  // the button appeared to do nothing).
  const [canvasInteractive, setCanvasInteractive] = useState(true);
  const lockedCardsRef = useRef(lockedCards);
  const toggleCardLock = useCallback((id: string) => {
    const next = new Set(lockedCardsRef.current);
    if (next.has(id)) next.delete(id); else next.add(id);
    lockedCardsRef.current = next;
    setLockedCards(next);
  }, []);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const [performWidgets, setPerformWidgets] = useState<PerformWidget[]>([]);
  const performWidgetsRef = useRef(performWidgets);
  performWidgetsRef.current = performWidgets;
  const [learningScene, setLearningScene] = useState<Scene | null>(null);
  const [queuedScene, setQueuedScene] = useState<Scene | null>(null);
  const sceneTimer = useRef<number | undefined>(undefined);
  const lastScene = useRef<string>("");
  const sceneWindow = useRef<{ start: number; end: number } | null>(null);
  const sceneProgress = useCallback(() => {
    const timing = sceneWindow.current;
    if (!timing) return 0;
    return Math.min(1, Math.max(0, (masterBeatPhase().beat - timing.start) / Math.max(0.001, timing.end - timing.start)));
  }, []);
  const sceneGeneration = useRef(0);
  const cancelScene = useCallback(() => {
    sceneGeneration.current++;
    sceneWindow.current = null;
    window.clearTimeout(sceneTimer.current);
    setQueuedScene(null);
  }, []);
  useEffect(() => () => { sceneGeneration.current++; window.clearTimeout(sceneTimer.current); }, []);
  const [colorGroups, setColorGroups] = useState<ColorGroups | undefined>(undefined);
  const colorGroupsRef = useRef<ColorGroups | undefined>(undefined);
  const renameColorGroup = useCallback((color: CardColor, name: string) => {
    const next = normalizeColorGroups({ ...colorGroupsRef.current, [color]: name });
    colorGroupsRef.current = next;
    setColorGroups(next);
  }, []);
  const cardView = useMemo(() => ({ locked: lockedCards, toggleLock: toggleCardLock, colorGroups, renameColorGroup }),
    [lockedCards, toggleCardLock, colorGroups, renameColorGroup]);
  const [wireHover, setWireHover] = useState<{ id: string; x: number; y: number } | null>(null);
  // While a wire is being dragged, the card body under the pointer that
  // would accept it (dropping anywhere on the card connects, not just
  // on its exact port).
  const [wireDrag, setWireDrag] = useState<{ nodeId: string; handleId: string; handleType: "source" | "target"; overId: string | null; wire: Connection | null } | null>(null);
  // Mirror for onConnectEnd: the drop should land where the highlight
  // showed, even if layout shifted between the last move and release.
  const wireDragRef = useRef<typeof wireDrag>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [portMenu, setPortMenu] = useState<{ x: number; y: number; nodeId: string; handleId: string } | null>(null);
  const [wireContextMenu, setWireContextMenu] = useState<{ x: number; y: number; edgeId: string } | null>(null);
  const [cardContextMenu, setCardContextMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null);
  const portPress = useRef<{ x: number; y: number; nodeId: string; handleId: string } | null>(null);
  const viewportMove = useRef(0);
  const hoverDecode = useRef<number | undefined>(undefined);
  const cancelHoverDecode = useCallback(() => window.clearTimeout(hoverDecode.current), []);
  useEffect(() => cancelHoverDecode, [cancelHoverDecode]);
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  const [downloadSuggestion, setDownloadSuggestion] = useState<string>();
  const [storageSummary, setStorageSummary] = useState<AudioStorageSummary | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [pendingMapping, setPendingMapping] = useState<{ sourceId: string; targetId: string }>();
  const [parameterMenu, setParameterMenu] = useState<{ target?: { targetId: string; parameter: MacroParameter }; knob?: KnobMenuDetail; x: number; y: number; control: HTMLInputElement }>();
  const parameterMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (parameterMenu) parameterMenuRef.current?.querySelector("button")?.focus(); }, [parameterMenu]);
  const [workspaceNeedsFit, setWorkspaceNeedsFit] = useState(false);
  const firstImport = useRef<string | null>(null);
  const [busy, setBusy] = useState<string | null>("Restoring workspace…");
  const [hasPreviousWorkspace, setHasPreviousWorkspace] = useState(false);
  const [armedId, setArmedId] = useState<string | null>(null);
  // Recent actions: remember played notes/pads (and, in editNodes,
  // knob moves/mutes; scene launches in launchScene) on the master
  // clock for Record -> Recent actions. One store: Sequencer capture
  // filters note/pad kinds, replay plays the whole timeline.
  const actionsReplay = useRef<{ timers: number[]; cleanups: (() => void)[] }>({ timers: [], cleanups: [] });
  const suppressActionCapture = useRef(false);
  const captureEvent = useCallback((cardId: string, played: { note?: number; pad?: number; velocity?: number }) => {
    if (suppressActionCapture.current) return;
    const beat = masterBeatPhase().beat;
    const name = nodesRef.current.find((node) => node.id === cardId)?.data.sourceName ?? "Card";
    recordRecentAction({ kind: played.pad !== undefined ? "pad" : "note", cardId, beat,
      label: played.pad !== undefined ? `${name} · Pad ${played.pad + 1}` : `${name} · ${noteName(played.note ?? 60)}`,
      ...played });
  }, []);
  const captureEventOff = useCallback((cardId: string, played: { note?: number; pad?: number }) => {
    if (suppressActionCapture.current) return;
    finishRecentAction(cardId, played, masterBeatPhase().beat);
  }, []);
  const [resonatorHeld, setResonatorHeldState] = useState<ReadonlyMap<string, readonly number[]>>(new Map());
  const setResonatorHeld = useCallback((id: string, notes: number[], captureNotes?: number[]) => {
    for (const note of captureNotes ?? []) captureEvent(id, { note });
    setResonatorHeldState((current) => new Map(current).set(id, notes));
    setResonatorNotes(id, notes);
  }, [captureEvent]);
  const [synthHeld, setSynthHeldState] = useState<ReadonlyMap<string, readonly number[]>>(new Map());
  const [effectHeld, setEffectHeldState] = useState<ReadonlyMap<string, readonly number[]>>(new Map());
  const setEffectHeldNote = useCallback((id: string, note: number, on: boolean) => {
    if (on) captureEvent(id, { note, velocity: 0.9 }); else captureEventOff(id, { note });
    setEffectHeldState((current) => new Map(current).set(id, on
      ? [...new Set([...(current.get(id) ?? []), note])].slice(-16)
      : (current.get(id) ?? []).filter((entry) => entry !== note)));
    if (on) void resumeAudioEngine().then(() => effectNote(id, note, 0.9, true)).catch(() => {});
    else effectNote(id, note, 0, false);
  }, [captureEvent, captureEventOff]);
  const setSynthHeld = useCallback((id: string, notes: number[], changed: SynthHeldChange) => {
    if (changed.on && changed.capture !== false) captureEvent(id, { note: changed.note, velocity: changed.velocity ?? 0.9 });
    if (!changed.on) captureEventOff(id, { note: changed.note });
    setSynthHeldState((current) => new Map(current).set(id, notes));
    if (changed.on) void resumeAudioEngine().then(() => synthNote(id, changed.note, changed.velocity ?? 0.9, true)).catch(() => {});
    else synthNote(id, changed.note, 0, false);
  }, [captureEvent, captureEventOff]);
  // Sound one note on a Synth/Resonator card; returns its release.
  const fireEffectNote = useCallback((id: string, kind: PlayableEffectKind, note: number, velocity: number) => {
    if (kind === "synth") {
      setSynthHeldState((current) => new Map(current).set(id,
        [...new Set([...(current.get(id) ?? []), note])].slice(-16)));
      synthNote(id, note, velocity, true);
      return () => {
        setSynthHeldState((current) => new Map(current).set(id,
          (current.get(id) ?? []).filter((entry) => entry !== note)));
        synthNote(id, note, 0, false);
      };
    }
    if (kind === "crossSynth" || kind === "physical") {
      setEffectHeldState((current) => new Map(current).set(id,
        [...new Set([...(current.get(id) ?? []), note])].slice(-16)));
      void resumeAudioEngine().then(() => effectNote(id, note, velocity, true)).catch(() => {});
      return () => {
        setEffectHeldState((current) => new Map(current).set(id,
          (current.get(id) ?? []).filter((entry) => entry !== note)));
        effectNote(id, note, 0, false);
      };
    }
    setResonatorHeldState((current) => {
      const next = [...new Set([...(current.get(id) ?? []), note])].slice(-8);
      setResonatorNotes(id, next);
      return new Map(current).set(id, next);
    });
    return () => setResonatorHeldState((current) => {
      const next = (current.get(id) ?? []).filter((entry) => entry !== note);
      setResonatorNotes(id, next);
      return new Map(current).set(id, next);
    });
  }, []);
  // One input note through a NoteEcho + Note FX chain into `fire`.
  // Cleanups cancel pending repeats/arps and release sounding notes.
  const scheduleNoteChain = useCallback((
    echo: NoteEchoSpec | undefined, fx: NoteFxSpec[] | undefined,
    note: number, velocity: number,
    fire: (note: number, velocity: number) => (() => void) | void,
  ): (() => void)[] => {
    const cleanups: (() => void)[] = [];
    const first = echo && !echo.dry ? 1 : 0;
    const last = echo ? echo.repeats : 0;
    for (let repeat = first; repeat <= last; repeat++) {
      const atNote = note + (echo ? echo.transpose * repeat : 0);
      const atVelocity = velocity * (echo ? echo.decay ** repeat : 1);
      let cleanup: (() => void) | undefined;
      const fireRepeat = () => {
        cleanup = playTransformedNote(fx, atNote, atVelocity, fire, true);
      };
      const timer = repeat === 0 ? undefined : window.setTimeout(fireRepeat, echo!.delayMs * repeat);
      if (repeat === 0) fireRepeat();
      cleanups.push(() => {
        if (timer !== undefined) window.clearTimeout(timer);
        cleanup?.();
      });
    }
    return cleanups;
  }, []);
  // Walk note wires from a source, carrying echo + FX specs, and
  // collect every Synth/Resonator reached with its chain.
  const effectNoteTargets = useCallback((sourceIds: string[]) => {
    const targets: { id: string; kind: PlayableEffectKind; echo?: NoteEchoSpec; fx?: NoteFxSpec[] }[] = [];
    const seen = new Set<string>();
    const walk = (id: string, echo: NoteEchoSpec | undefined, fx: NoteFxSpec[], depth: number) => {
      if (depth > 8) return;
      const visit = id + JSON.stringify(echo ?? null) + JSON.stringify(fx);
      if (seen.has(visit)) return;
      seen.add(visit);
      const data = nodesRef.current.find((node) => node.id === id)?.data;
      if (!data) return;
      if (data.device) {
        for (const targetId of data.device.noteInputs) walk(targetId, echo, fx, depth + 1);
        return;
      }
      if (data.effect?.type === "noteEcho") {
        const spec = noteEchoSpec(data.effect, masterBpmRef.current);
        const combined = echo ? combineNoteEcho(echo, spec) : spec;
        for (const targetId of (data.noteOutputIds ?? []).filter((targetId) => !data.bypassedWires?.includes(`note:${targetId}`))) walk(targetId, combined, fx, depth + 1);
        return;
      }
      if (data.effect?.type === "noteFx") {
        const spec = liveNoteFxSpec(data.effect, masterBpmRef.current, id);
        const nextFx = spec ? [...fx, spec] : fx;
        for (const targetId of (data.noteOutputIds ?? []).filter((targetId) => !data.bypassedWires?.includes(`note:${targetId}`))) walk(targetId, echo, nextFx, depth + 1);
        return;
      }
      if (isPlayableEffect(data.effect?.type))
        targets.push({ id, kind: data.effect.type, echo, fx: fx.length ? fx : undefined });
      for (const targetId of (data.noteOutputIds ?? []).filter((targetId) => !data.bypassedWires?.includes(`note:${targetId}`))) walk(targetId, echo, fx, depth + 1);
    };
    for (const id of sourceIds) walk(id, undefined, [], 0);
    return targets;
  }, []);
  // Every playable card reachable through note wires (sound cards,
  // racks, Synth/Resonator), carrying echo + arp specs on the way.
  const playableNoteTargets = useCallback((sourceIds: string[]) => {
    const targets: { id: string; echo?: NoteEchoSpec; fx?: NoteFxSpec[] }[] = [];
    const seen = new Set<string>();
    const walk = (id: string, echo: NoteEchoSpec | undefined, fx: NoteFxSpec[], depth: number) => {
      if (depth > 8) return;
      const visit = id + JSON.stringify(echo ?? null) + JSON.stringify(fx);
      if (seen.has(visit)) return;
      seen.add(visit);
      const data = nodesRef.current.find((node) => node.id === id)?.data;
      if (!data) return;
      if (data.device) {
        for (const targetId of data.device.noteInputs) walk(targetId, echo, fx, depth + 1);
        return;
      }
      if (data.effect?.type === "noteEcho") {
        const spec = noteEchoSpec(data.effect, masterBpmRef.current);
        const combined = echo ? combineNoteEcho(echo, spec) : spec;
        for (const targetId of (data.noteOutputIds ?? []).filter((targetId) => !data.bypassedWires?.includes(`note:${targetId}`))) walk(targetId, combined, fx, depth + 1);
        return;
      }
      if (data.effect?.type === "noteFx") {
        const spec = liveNoteFxSpec(data.effect, masterBpmRef.current, id);
        const nextFx = spec ? [...fx, spec] : fx;
        for (const targetId of (data.noteOutputIds ?? []).filter((targetId) => !data.bypassedWires?.includes(`note:${targetId}`))) walk(targetId, echo, nextFx, depth + 1);
        return;
      }
      if (isPlayableEffect(data.effect?.type)
        || (data.sourceId && (data.instrument || data.rack)))
        targets.push({ id, echo, fx: fx.length ? fx : undefined });
      for (const targetId of (data.noteOutputIds ?? []).filter((targetId) => !data.bypassedWires?.includes(`note:${targetId}`))) walk(targetId, echo, fx, depth + 1);
    };
    for (const id of sourceIds) walk(id, undefined, [], 0);
    return targets;
  }, []);
  const firePlayableNoteInner = useCallback((id: string, note: number, velocity: number) => {
    const target = nodesRef.current.find((node) => node.id === id)?.data;
    if (!target) return undefined;
    if (isPlayableEffect(target.effect?.type))
      return fireEffectNote(id, target.effect.type, note, velocity);
    if (target.rack)
      return triggerDrumPad({ id, sourceId: target.sourceId, sampleEnd: target.sampleEnd,
        volumeDb: target.volumeDb, rack: target.rack }, Math.max(0, note - 36), velocity);
    if (!target.sourceId) return undefined;
    if (!target.instrument) return undefined;
    const voiceTarget = { id, sourceId: target.sourceId, instrument: target.instrument,
      volumeDb: target.volumeDb, sampleStart: target.sampleStart, sampleEnd: target.sampleEnd,
      fadeIn: target.fadeIn, fadeOut: target.fadeOut, fadeInCurve: target.fadeInCurve, fadeOutCurve: target.fadeOutCurve, sectionAutomation: target.sectionAutomation, reversePlayback: target.reversePlayback, spectralEdits: target.spectralEdits, playheads: target.playheads, multisample: target.multisample,
      tempoRate: cardTempoRate(target, masterBpmRef.current) };
    const bank = openInstrumentBank(voiceTarget);
    applyModulatedVoice(bank, voiceTarget);
    const voice = bank.noteOn(note, velocity);
    return () => {
      try { voice.release(); } catch { /* Voice may already be gone. */ }
      try { bank.dispose(); } catch { /* Bank may already be disposed. */ }
    };
  }, [fireEffectNote]);
  const firePlayableNote = useCallback((id: string, note: number, velocity: number) =>
    withExternalNote(note, velocity, firePlayableNoteInner(id, note, velocity)),
  [firePlayableNoteInner, withExternalNote]);
  // Piano keys on a sound card play its note-wire targets too, not just
  // the card itself: walk the wires (through NoteEcho repeats, arp
  // transforms and device note inputs) to every playable card.
  // Note-off runs the press's cleanups.
  const noteWireCleanups = useRef(new Map<string, (() => void)[]>());
  const playNoteWire = useCallback((sourceId: string, note: number, on: boolean) => {
    const key = `${sourceId}:${note}`;
    if (!on) {
      for (const cleanup of noteWireCleanups.current.get(key) ?? []) cleanup();
      noteWireCleanups.current.delete(key);
      return;
    }
    const source = nodesRef.current.find((node) => node.id === sourceId)?.data;
    const targets = playableNoteTargets((source?.noteOutputIds ?? []).filter((targetId) => !source?.bypassedWires?.includes(`note:${targetId}`)));
    if (!targets.length) return;
    void resumeAudioEngine().catch(() => {});
    const cleanups = targets.flatMap((target) =>
      scheduleNoteChain(target.echo, target.fx, note, 0.9,
        (atNote, velocity) => firePlayableNote(target.id, atNote, velocity)));
    noteWireCleanups.current.set(key,
      [...(noteWireCleanups.current.get(key) ?? []), ...cleanups]);
  }, [playableNoteTargets, firePlayableNote, scheduleNoteChain]);
  // Note Player: Play on an Arpeggiator card holds its root note and
  // arpeggiates it into every card wired from its Notes out. Stop (or
  // Mute) releases it. Changing root/rate while playing applies on
  // the next Play.
  const [notePlayers, setNotePlayers] = useState<ReadonlySet<string>>(new Set());
  const notePlayerCleanups = useRef(new Map<string, (() => void)[]>());
  const stopNotePlayer = useCallback((id: string) => {
    for (const cleanup of notePlayerCleanups.current.get(id) ?? []) cleanup();
    notePlayerCleanups.current.delete(id);
    setNotePlayers((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current); next.delete(id); return next;
    });
  }, []);
  const toggleNotePlayer = useCallback((id: string) => {
    if (notePlayerCleanups.current.has(id)) { stopNotePlayer(id); return; }
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (node?.data.effect?.type !== "noteFx") return;
    const targets = playableNoteTargets([id]);
    if (!targets.length) {
      setMessage("Wire this card's Notes out to a sound card, Synth or rack first, then press Play.");
      return;
    }
    void resumeAudioEngine().catch(() => {});
    const rootNote = node.data.effect.note ?? defaultPlayerNote;
    const cleanups = targets.flatMap((target) =>
      scheduleNoteChain(target.echo, target.fx, rootNote, 0.9,
        (atNote, velocity) => firePlayableNote(target.id, atNote, velocity)));
    notePlayerCleanups.current.set(id, cleanups);
    setNotePlayers((current) => new Set(current).add(id));
  }, [playableNoteTargets, firePlayableNote, scheduleNoteChain, stopNotePlayer]);
  const [masterBpm, setMasterBpm] = useState(defaultBpm);
  const [timeSignature, setTimeSignature] = useState<TimeSignature>(defaultTimeSignature);
  const timeSignatureRef = useRef<TimeSignature>(defaultTimeSignature);
  const [tempoRampBars, setTempoRampBars] = useState(0);
  const [recordingLatencyMs, setRecordingLatencyState] = useState(() => {
    try { const value = Number(localStorage.getItem("soundthing-recording-latency-ms"));
      return Number.isFinite(value) ? Math.max(-100, Math.min(500, value)) : 0; } catch { return 0; }
  });
  useEffect(() => { setRecordingLatencyMs(recordingLatencyMs);
    try { localStorage.setItem("soundthing-recording-latency-ms", String(recordingLatencyMs)); } catch { /* private mode */ }
  }, [recordingLatencyMs]);
  const tapSeries = useRef<{ times: number[]; group: symbol; timer: number }>({ times: [], group: Symbol(), timer: 0 });
  const [tapCount, setTapCount] = useState(0);
  const [masterLimiter, setMasterLimiterState] = useState<MasterLimiterSettings>(defaultMasterLimiter);
  const masterLimiterRef = useRef<MasterLimiterSettings>(defaultMasterLimiter);
  const [masterEq, setMasterEqState] = useState<EqSettings>(defaultMasterEq);
  const masterEqRef = useRef<EqSettings>(defaultMasterEq);
  const applyMasterLimiter = useCallback((settings: MasterLimiterSettings) => {
    masterLimiterRef.current = settings;
    setMasterLimiterState(settings);
    setMasterLimiter(settings, masterEqRef.current);
  }, []);
  const applyMasterEq = useCallback((settings: EqSettings) => {
    masterEqRef.current = settings;
    setMasterEqState(settings);
    setMasterLimiter(masterLimiterRef.current, settings);
  }, []);
  useEffect(() => { setMasterLimiter(masterLimiterRef.current, masterEqRef.current); }, []);
  const [metronome, setMetronome] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("wav");
  const [exportBars, setExportBars] = useState(4);
  const [exportStems, setExportStems] = useState(false);
  const [exportFast, setExportFast] = useState(false);
  const [countIn, setCountIn] = useState(() => {
    try { return localStorage.getItem("soundthing-count-in") === "1"; } catch { return false; }
  });
  const [countInBars, setCountInBars] = useState(() => {
    try { const value = Number(localStorage.getItem("soundthing-count-in-bars")); return [1, 2, 4].includes(value) ? value : 1; } catch { return 1; }
  });
  const [clickVolume, setClickVolume] = useState(() => {
    try { const value = Number(localStorage.getItem("soundthing-click-volume")); return Number.isFinite(value) && value >= 0 && value <= 100 ? value : 100; } catch { return 100; }
  });
  useEffect(() => {
    try {
      localStorage.setItem("soundthing-performance-mode", performanceMode ? "1" : "0");
      localStorage.setItem("soundthing-count-in", countIn ? "1" : "0");
      localStorage.setItem("soundthing-count-in-bars", String(countInBars));
      localStorage.setItem("soundthing-click-volume", String(clickVolume));
    } catch { /* private mode */ }
  }, [performanceMode, countIn, countInBars, clickVolume]);
  const countInRef = useRef(0);
  countInRef.current = countIn ? countInBars : 0;
  useEffect(() => {
    window.addEventListener("pagehide", stopMetronome);
    return () => { window.removeEventListener("pagehide", stopMetronome); stopMetronome(); };
  }, []);
  const [openDevicePath, setOpenDevicePath] = useState<string[]>([]);
  const openDevicePathRef = useRef<string[]>([]);
  openDevicePathRef.current = openDevicePath;
  const openDeviceId = openDevicePath.at(-1);
  const [history] = useState(() => new EditHistory<CanvasEdit>());
  const rangeGesture = useRef<{ pointer: number; key: symbol } | null>(null);
  const cardGesture = useRef<symbol | undefined>(undefined);
  const [historyControls, setHistoryControls] = useState("empty");
  const refreshHistoryControls = useCallback(() => {
    setHistoryControls(history.canUndo ? history.canRedo ? "both" : "undo" : history.canRedo ? "redo" : "empty");
  }, [history]);

  const recordEdit = useCallback((group?: symbol) => {
    history.record({ nodes: nodesRef.current, bpm: masterBpmRef.current }, group);
    refreshHistoryControls();
  }, [history, refreshHistoryControls]);

  const editNodes = useCallback((update: (current: SoundThingNode[]) => SoundThingNode[], group = rangeGesture.current?.key) => {
    const previous = nodesRef.current;
    let next = update(previous);
    if (next === previous) return;
    // Cards added while inside a device belong to that device (this is
    // how nesting, imports and spawned cards land inside). Copies whose
    // parent is already the open device just join its child list.
    const openId = openDevicePathRef.current.at(-1);
    if (openId && next.some((node) => node.id === openId && node.data.device)) {
      const known = new Set(previous.map((node) => node.id));
      const added = next.filter((node) => !known.has(node.id)
        && (node.data.deviceParentId === undefined || node.data.deviceParentId === openId));
      if (added.length) {
        const addedIds = new Set(added.map((node) => node.id));
        next = next.map((node) => {
          if (addedIds.has(node.id) && node.data.deviceParentId === undefined) {
            return { ...node, data: { ...node.data, deviceParentId: openId } };
          }
          if (node.id === openId && node.data.device) {
            const childIds = [...node.data.device.childIds,
              ...added.map((entry) => entry.id).filter((id) => !node.data.device!.childIds.includes(id))];
            return { ...node, data: { ...node.data, device: { ...node.data.device, childIds } } };
          }
          return node;
        });
      }
    }
    next = cleanDeviceRefs(next);
    // Recent actions: knob moves + mutes, diffed centrally so every
    // control (drag, MIDI CC, keyboard) is caught the same way. Bulk
    // rewrites (randomize/morph/loads) change many knobs at once and
    // are not a performance, so they are skipped.
    if (!suppressActionCapture.current && !isCanvasOnlyChange(previous, next)) {
      const before = new Map(previous.map((node) => [node.id, node]));
      const knobChanges: { id: string; name: string; parameter: ParameterId; position: number }[] = [];
      const beat = masterBeatPhase().beat;
      for (const node of next) {
        const old = before.get(node.id);
        if (!old || old.data === node.data) continue;
        if (Boolean(old.data.muted) !== Boolean(node.data.muted)) {
          recordRecentAction({ kind: "mute", cardId: node.id, beat, muted: Boolean(node.data.muted),
            label: `${node.data.sourceName} · ${node.data.muted ? "Mute" : "Unmute"}` });
        }
        for (const parameter of availableTargetParameters(node.data)) {
          const position = currentParameterPosition(node.data, parameter);
          if (Math.abs(position - currentParameterPosition(old.data, parameter)) > 0.5) {
            knobChanges.push({ id: node.id, name: node.data.sourceName, parameter,
              position: Math.round(position * 10) / 10 });
          }
        }
      }
      if (knobChanges.length && knobChanges.length <= 4) {
        for (const change of knobChanges) {
          recordRecentAction({ kind: "knob", cardId: change.id, beat,
            parameter: change.parameter, position: change.position,
            label: `${change.name} · ${parameterRegistry[change.parameter].label} ${Math.round(change.position)}%` });
        }
      }
    }
    recordEdit(group);
    setNodes(next);
  }, [recordEdit, setNodes]);
  const operationInProgress = useRef(true);
  const changeCard = useCallback((id: string, changes: Partial<CardMix & { color?: CardColor; sourceName: string; bookmarks?: KnobBookmarks; live?: import("./audio/liveInput").LiveInputSettings }>) => {
    if (operationInProgress.current) return;
    editNodes(current => current.map(node => node.id === id ? { ...node, data: { ...node.data, ...changes } } : node));
  }, [editNodes]);
  // Preset morph + seeded mutation. Capture reads the selected cards
  // (or every card on this level when none are selected); XY blends the
  // captured knob positions live as one undo group per drag; Mutate
  // steps deterministically away from the stored original.
  const handleMorph = useCallback((id: string, action: MorphAction) => {
    if (operationInProgress.current) return;
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.morph) return;
    const morph = node.data.morph;
    const applyState = (current: SoundThingNode[], state: MorphState, withSteps = false) => {
      let next = current.map((entry) => state[entry.id]
        ? { ...entry, data: applyMorphCardState(entry.data, state[entry.id], withSteps) } : entry);
      // Device macros drive their targets, not just the macro value.
      for (const [cardId, card] of Object.entries(state)) {
        for (let index = 0; index < 4; index++) {
          const position = card.params[`macro${index + 1}` as ParameterId];
          if (position !== undefined && next.some((entry) => entry.id === cardId && entry.data.device)) {
            next = applyDeviceMacro(next, cardId, index, position);
          }
        }
      }
      return next;
    };
    const withMorph = (current: SoundThingNode[], next: MorphSettings) =>
      current.map((entry) => entry.id === id ? { ...entry, data: { ...entry.data, morph: next } } : entry);
    const captureTargets = () => {
      const eligible = nodesRef.current.filter((entry) => entry.id !== id
        && (entry.data.deviceParentId ?? undefined) === (node.data.deviceParentId ?? undefined)
        && morphCaptureCard(entry.data));
      const selected = eligible.filter((entry) => entry.selected);
      return captureMorphState(selected.length ? selected : eligible);
    };
    if (action.kind === "settings") {
      editNodes((current) => withMorph(current, { ...morph,
        ...(action.mutationAmount !== undefined && { mutationAmount: action.mutationAmount }),
        ...(action.mutationSeed !== undefined && { mutationSeed: action.mutationSeed }),
        ...(action.autoMutate !== undefined && { autoMutate: action.autoMutate || undefined }),
        ...(action.autoMutateBars !== undefined && { autoMutateBars: action.autoMutateBars }) }));
      return;
    }
    if (action.kind === "xy") {
      const next = { ...morph, x: action.x, y: action.y };
      const blended = blendMorphStates(morph.states, action.x, action.y);
      editNodes((current) => withMorph(applyState(current, blended), next), action.group);
      return;
    }
    if (action.kind === "capture") {
      const state = captureTargets();
      const stats = morphStateStats(state);
      if (!stats.cards) { setMessage("Nothing to capture yet — add a sound, effect or Sequencer first."); return; }
      const states = [...morph.states] as MorphSettings["states"];
      states[action.corner] = state;
      editNodes((current) => withMorph(current,
        { ...morph, states, original: morph.mutationGeneration === 0 ? state : morph.original }));
      setMessage(`Captured morph ${"ABCD"[action.corner]} — ${stats.cards} ${stats.cards === 1 ? "card" : "cards"}, ${stats.params} knobs.`);
      return;
    }
    if (action.kind === "mutate") {
      const original = morph.original ?? captureTargets();
      if (!morphStateStats(original).cards) {
        setMessage("Nothing to mutate yet — add a sound, effect or Sequencer first."); return;
      }
      const generation = morph.mutationGeneration + 1;
      const mutated = mutateMorphState(original, morph.mutationAmount, morph.mutationSeed, generation);
      editNodes((current) => withMorph(applyState(current, mutated, true),
        { ...morph, original, mutationGeneration: generation }));
      setMessage(`Mutated — generation ${generation}, seed ${morph.mutationSeed}. Return original restores it.`);
      return;
    }
    if (!morph.original) return;
    editNodes((current) => withMorph(applyState(current, morph.original!, true),
      { ...morph, mutationGeneration: 0 }));
    setMessage("Back to the original state.");
  }, [editNodes]);

  // Macro XY control card: the pad directly drives assigned knobs.
  // Assigning a target seeds its Min-Max range around the knob's
  // current position at the current axis value, so nothing jumps;
  // dragging applies every assignment as one undo group per drag.
  // Targets may be Device macros, Morph axes, or another Macro XY
  // card's axes (chained once per card, cycles stop).
  const handleMacroXy = useCallback((id: string, action: MacroXyAction) => {
    if (operationInProgress.current) return;
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.macroXy) return;
    const macro = normalizeMacroXy(node.data.macroXy);
    const withMacro = (current: SoundThingNode[], next: MacroXySettings) =>
      current.map((entry) => entry.id === id ? { ...entry, data: { ...entry.data, macroXy: next } } : entry);
    // Seed fresh targets around the knob's current position at the
    // control's current value, so assigning never makes anything jump.
    const seedTargets = (targets: (MacroTarget & { fresh?: boolean })[], controlValue: number) =>
      targets.map(({ fresh, ...target }) => {
        if (!fresh) return target;
        const targetNode = nodesRef.current.find((entry) => entry.id === target.cardId);
        if (!targetNode) return target;
        const effective = target.invert ? 100 - controlValue : controlValue;
        return { ...target, ...macroRangeFor(currentParameterPosition(targetNode.data, target.parameter), effective) };
      });
    if (action.kind === "targets") {
      const targets = seedTargets(action.targets, action.axis === "x" ? macro.x : macro.y);
      editNodes((current) => withMacro(current,
        { ...macro, [action.axis === "x" ? "xTargets" : "yTargets"]: targets }));
      return;
    }
    if (action.kind === "knobTargets") {
      const knob = macro.knobs[action.index];
      if (!knob) return;
      const targets = seedTargets(action.targets, knob.value);
      editNodes((current) => withMacro(current, { ...macro,
        knobs: macro.knobs.map((entry, i) => i === action.index ? { ...entry, targets } : entry) }));
      return;
    }
    if (action.kind === "knobName") {
      const name = action.name.trim().slice(0, 40);
      if (!name || !macro.knobs[action.index]) return;
      editNodes((current) => withMacro(current, { ...macro,
        knobs: macro.knobs.map((entry, i) => i === action.index ? { ...entry, name } : entry) }));
      return;
    }
    const applyAssignments = (current: SoundThingNode[], settings: MacroXySettings,
      x: number, y: number, seen: ReadonlySet<string>): SoundThingNode[] => {
      let next = current;
      for (const assignment of macroAssignments(settings, x, y)) {
        const entry = next.find((candidate) => candidate.id === assignment.cardId);
        if (!entry) continue;
        next = next.map((candidate) => candidate.id === assignment.cardId
          ? { ...candidate, data: applyParameterPositionToData(candidate.data, assignment.parameter, assignment.position) }
          : candidate);
        if (entry.data.device && /^macro[1-4]$/.test(assignment.parameter)) {
          next = applyDeviceMacro(next, assignment.cardId,
            Number(assignment.parameter.slice(5)) - 1, assignment.position);
        } else if (entry.data.morph && (assignment.parameter === "morphX" || assignment.parameter === "morphY")) {
          const morphNext = { ...entry.data.morph,
            [assignment.parameter === "morphX" ? "x" : "y"]: assignment.position };
          const blended = blendMorphStates(morphNext.states, morphNext.x, morphNext.y);
          next = next.map((candidate) => {
            const applied = blended[candidate.id]
              ? { ...candidate, data: applyMorphCardState(candidate.data, blended[candidate.id]) } : candidate;
            return candidate.id === assignment.cardId
              ? { ...applied, data: { ...applied.data, morph: morphNext } } : applied;
          });
        } else if (entry.data.macroXy && !seen.has(assignment.cardId)
          && (assignment.parameter === "macroX" || assignment.parameter === "macroY"
            || /^macro[1-4]$/.test(assignment.parameter))) {
          const base = normalizeMacroXy(entry.data.macroXy);
          const chained = assignment.parameter === "macroX" || assignment.parameter === "macroY"
            ? { ...base, [assignment.parameter === "macroX" ? "x" : "y"]: assignment.position }
            : { ...base, knobs: base.knobs.map((knob, i) =>
                i === Number(assignment.parameter.slice(5)) - 1
                  ? { ...knob, value: assignment.position } : knob) };
          next = applyAssignments(next, chained, chained.x, chained.y,
            new Set([...seen, assignment.cardId]));
        }
      }
      return next;
    };
    const next = action.kind === "knob"
      ? { ...macro, knobs: macro.knobs.map((knob, i) =>
          i === action.index ? { ...knob, value: Math.max(0, Math.min(100, action.value)) } : knob) }
      : { ...macro, x: action.x, y: action.y };
    editNodes((current) => withMacro(
      applyAssignments(current, next, next.x, next.y, new Set([id])), next), action.group);
  }, [editNodes]);
  const printRef = useRef<((id: string, bars?: number, targetId?: string) => Promise<void>) | null>(null);
  const linkedRef = useRef<((id: string, action: LinkedTransformAction) => void) | null>(null);
  const takesRef = useRef<((id: string, takes: TakesState | undefined) => Promise<void>) | null>(null);
  const auditionTakeRef = useRef<((id: string, takeId: string) => Promise<void>) | null>(null);
  const multisampleRef = useRef<{ change: (id: string, zones: MultisampleZone[] | undefined) => void;
    add: (id: string, files: File[]) => Promise<void>;
    audition: (id: string, zone: MultisampleZone) => Promise<void> } | null>(null);
  const takeAuditionStop = useRef<(() => void) | null>(null);
  const takeAuditionKey = useRef<string>("");
  const takesEditToken = useRef(0);
  const workspaceAccess = useRef<ReturnType<typeof openWorkspaceAccess> | null>(null);
  const lastSavedWorkspace = useRef<string | null>(snapshotKey({ soundThings: [] }));
  const workspaceReady = useRef(false);
  const lastAutosavedKey = useRef<string | null>(null);
  const autosaveTimer = useRef<number | undefined>(undefined);
  const autosavePendingSince = useRef<number | null>(null);
  const autosaveChain = useRef<Promise<void>>(Promise.resolve());
  const autosaveWarned = useRef(false);
  const currentProject = useRef<Pick<WorkspaceSnapshot, "projectHandle" | "downloadName">>({});
  const projectInput = useRef<HTMLInputElement>(null);
  const { screenToFlowPosition, flowToScreenPosition, getZoom, fitView, getViewport, setViewport } = useReactFlow();
  const nodesMeasured = useNodesInitialized();
  useEffect(() => {
    if (!workspaceNeedsFit || !nodesMeasured) return;
    let active = true;
    const frame = requestAnimationFrame(() => {
      const first = firstImport.current;
      // A first-import fit that lands after more cards were added must not
      // refit (and possibly overview-hide) the whole canvas mid-work.
      if (first && nodesRef.current.length > 1) {
        firstImport.current = null;
        if (active) setWorkspaceNeedsFit(false);
        return;
      }
      void fitView(first ? { nodes: [{ id: first }], maxZoom: 1 } : { maxZoom: 1.6, padding: fitPadding }).finally(() => {
        firstImport.current = null;
        if (active) setWorkspaceNeedsFit(false);
      });
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [fitView, nodesMeasured, workspaceNeedsFit]);
  const selectAllCards = useCallback(() => {
    const openId = openDevicePathRef.current.at(-1);
    const visible = nodesRef.current.filter((node) => (node.data.deviceParentId ?? undefined) === openId);
    if (!visible.length || visible.every((node) => node.selected)) return;
    // Selection only: setNodes, not editNodes, so no undo step is recorded.
    setNodes((current) => current.map((node) =>
      (node.data.deviceParentId ?? undefined) === openId && !node.selected ? { ...node, selected: true } : node));
  }, [setNodes]);
  const zoomToSelection = useCallback(() => {
    const openId = openDevicePathRef.current.at(-1);
    const selected = nodesRef.current.filter((node) => node.selected && (node.data.deviceParentId ?? undefined) === openId);
    if (!selected.length) { setMessage("Select a card first, then zoom to selection."); return; }
    void fitView({ nodes: selected.map((node) => ({ id: node.id })), padding: 0.15, maxZoom: 1.6, duration: 220 });
  }, [fitView]);

  const { onMidiNote, onMidiPitchBend, releaseAll, setTarget, setTargets, padPage } = useInstrumentPlayer(operationInProgress, setMessage, captureEvent, captureEventOff);
  const [learning, setLearning] = useState<{ id: string; action: LoopMidiAction } | null>(null);
  const learningRef = useRef<typeof learning>(null);
  const cancelMidiLearning = useCallback((id?: string) => {
    if (!learningRef.current || (id !== undefined && learningRef.current.id !== id)) return;
    learningRef.current = null;
    setLearning(null);
  }, []);
  const selectedReceivers = nodes.filter((node) => node.selected && (node.data.deviceParentId ?? undefined) === openDeviceId && (node.data.instrument || node.data.rack || isPlayableEffect(node.data.effect?.type) || isNoteProcessor(node.data.effect?.type) || (node.data.device && node.data.device.noteInputs.length)));
  const scopeCard = nodes.find((node) => node.selected && (node.data.deviceParentId ?? undefined) === openDeviceId && (node.data.sourceId || node.data.effect));
  const armed = nodes.find((node) => node.id === armedId
    && (node.data.instrument || node.data.rack || isNoteProcessor(node.data.effect?.type) || isPlayableEffect(node.data.effect?.type)
      || (node.data.device && node.data.device.noteInputs.length > 0)));
  const receiver = armed ?? (selectedReceivers.length === 1 ? selectedReceivers[0] : undefined);
  const receiverId = receiver?.id;
  const rack = receiver?.data.rack;
  const activePage = rack ? Math.min(receiver?.data.padPage ?? 0, Math.ceil(rackPadCount(rack) / padsPerPage) - 1) : 0;
  useLayoutEffect(() => { padPage.current = activePage; }, [activePage, padPage]);

  // Primary receiver plus every playable card reachable through note
  // wires, so keys/MIDI layer all of them with the same notes.
  const playTargets = useMemo<PlayTarget[]>(() => {
    if (!receiver) return [];
    // Walk note wires carrying an echo spec: direct targets play
    // immediately, targets behind a NoteEcho repeat. A card reached
    // both ways gets both entries (dry + echoes).
    const byId = new Map(cardContents.map((node) => [node.id, node]));
    const found: { id: string; echo?: NoteEchoSpec; fx?: NoteFxSpec[] }[] = [];
    const seen = new Set<string>();
    const walk = (id: string, echo: NoteEchoSpec | undefined, fx: NoteFxSpec[], depth: number) => {
      if (depth > 8) return;
      const key = id + JSON.stringify(echo ?? null) + JSON.stringify(fx);
      if (seen.has(key)) return;
      seen.add(key);
      const data = byId.get(id)?.data;
      if (!data) return;
      if (data.device) {
        for (const targetId of data.device.noteInputs) walk(targetId, echo, fx, depth + 1);
        return;
      }
      if (data.effect?.type === "noteEcho") {
        const spec = noteEchoSpec(data.effect, masterBpm);
        const combined = echo ? combineNoteEcho(echo, spec) : spec;
        for (const targetId of (data.noteOutputIds ?? []).filter((targetId) => !data.bypassedWires?.includes(`note:${targetId}`))) walk(targetId, combined, fx, depth + 1);
        return;
      }
      if (data.effect?.type === "noteFx") {
        const spec = liveNoteFxSpec(data.effect, masterBpm, id);
        const nextFx = spec ? [...fx, spec] : fx;
        for (const targetId of (data.noteOutputIds ?? []).filter((targetId) => !data.bypassedWires?.includes(`note:${targetId}`))) walk(targetId, echo, nextFx, depth + 1);
        return;
      }
      if (data.rack || (data.sourceId && data.instrument))
        found.push({ id, echo, fx: fx.length ? fx : undefined });
      for (const targetId of (data.noteOutputIds ?? []).filter((targetId) => !data.bypassedWires?.includes(`note:${targetId}`))) walk(targetId, echo, fx, depth + 1);
    };
    walk(receiver.id, undefined, [], 0);
    return found.flatMap(({ id, echo, fx }): PlayTarget[] => {
      const data = byId.get(id)?.data;
      if (!data) return [];
      if (data.rack) return [{ id, sourceId: data.sourceId, sampleEnd: data.sampleEnd, volumeDb: data.volumeDb, rack: data.rack, echo, fx }];
      if (!data.sourceId) return [];
      if (data.instrument) return [{ id, sourceId: data.sourceId, sampleStart: data.sampleStart, sampleEnd: data.sampleEnd,
        volumeDb: data.volumeDb, instrument: data.instrument, fadeIn: data.fadeIn, fadeOut: data.fadeOut,
        fadeInCurve: data.fadeInCurve, fadeOutCurve: data.fadeOutCurve, sectionAutomation: data.sectionAutomation, reversePlayback: data.reversePlayback, spectralEdits: data.spectralEdits, playheads: data.playheads, multisample: data.multisample, tempoRate: cardTempoRate(data, masterBpm), echo, fx }];
      return [];
    });
  }, [receiver, cardContents, masterBpm]);
  useLayoutEffect(() => { setTargets(playTargets); }, [playTargets, setTargets]);

  const routing = useMemo(() => canvasRouting(cardContents), [cardContents]);
  const effectCards = useMemo(() => routing ? routingEffects(routing) : noEffects, [routing]);
  const setEffectOverrides = useCanvasMixer(cardContents, routing, effectCards, masterBpm, decodedVersion);
  const outputs = useMemo(() => signalOutputs(routing), [routing]);
  const signalSources = useMemo(() => cardContents.flatMap(({ id, data }) =>
    (data.deviceParentId ?? undefined) === openDeviceId && (data.sourceId || data.effect)
    ? [{ id, name: data.sourceName, kind: data.rack ? "Drum rack" : data.effect ? "Effect" : "Sound card" }] : []), [cardContents, openDeviceId]);
  const destinations = useMemo(() => cardContents.flatMap(({ id, data }) => {
    if ((data.deviceParentId ?? undefined) !== openDeviceId) return [];
    const kind = parameterTarget(data);
    return kind ? [{ id, name: data.sourceName, parameters: availableTargetParameters(data) }] : [];
  }), [cardContents, openDeviceId]);
  const mapped = useMemo(() => new Set((routing?.modulations ?? []).map(modulationRouteKey)), [routing]);
  const validOutput = useCallback((sourceId: string, effectId: string) => {
    const cards = nodesRef.current;
    const source = cards.find((node) => node.id === sourceId);
    if (!source || (!source.data.sourceId && !source.data.effect) || isNoteProcessor(source.data.effect?.type)) return false;
    if (!cards.some((node) => node.id === effectId && acceptsAudioInput(node.data.effect?.type))) return false;
    return !(source.data.outputEffectIds ?? []).includes(effectId);
  }, []);
  const setOutputs = useCallback((sourceId: string, effectIds: string[], masterOutput: boolean | undefined) => {
    if (operationInProgress.current) return;
    const cards = nodesRef.current;
    const source = cards.find((node) => node.id === sourceId);
    if (!source || (!source.data.sourceId && !source.data.effect) || isNoteProcessor(source.data.effect?.type)) return;
    const valid = [...new Set(effectIds)].filter((effectId) =>
      cards.some((node) => node.id === effectId && acceptsAudioInput(node.data.effect?.type)));
    if (JSON.stringify(valid) === JSON.stringify(source.data.outputEffectIds ?? [])
      && masterOutput === source.data.masterOutput) return;
    editNodes((current) => current.map((node) => node.id === sourceId
      ? { ...node, data: { ...node.data, outputEffectIds: valid.length ? valid : undefined, masterOutput } } : node));
  }, [editNodes]);
  const addOutput = useCallback((sourceId: string, effectId: string) => {
    if (!validOutput(sourceId, effectId)) return;
    const source = nodesRef.current.find((node) => node.id === sourceId)!;
    // A wire that closes a cycle (incl. into itself) keeps a Master send
    // so the feedback stays audible; protection lives in the mixer.
    const closesCycle = !canConnectSignal(signalOutputs(canvasRouting(nodesRef.current)), sourceId, effectId);
    setOutputs(sourceId, [...(source.data.outputEffectIds ?? []), effectId],
      closesCycle ? true : source.data.masterOutput);
  }, [setOutputs, validOutput]);
  const removeOutput = useCallback((sourceId: string, effectId: string) => {
    const source = nodesRef.current.find((node) => node.id === sourceId);
    if (!source) return;
    setOutputs(sourceId, (source.data.outputEffectIds ?? []).filter((id) => id !== effectId), source.data.masterOutput);
  }, [setOutputs]);
  const noteDestinations = useMemo(() => cardContents.flatMap(({ id, data }) =>
    (data.deviceParentId ?? undefined) === openDeviceId
      && ((data.rack || (data.instrument && data.sourceId)) || isNoteProcessor(data.effect?.type) || isPlayableEffect(data.effect?.type)
        || (data.device && data.device.noteInputs.length > 0))
      ? [{ id, name: data.sourceName }] : []), [cardContents, openDeviceId]);
  const validNoteLink = useCallback((sourceId: string, targetId: string) => {
    if (sourceId === targetId) return false;
    const cards = nodesRef.current;
    const playable = (id: string) => cards.some((node) => node.id === id
      && ((node.data.rack || (node.data.instrument && node.data.sourceId)) || isNoteProcessor(node.data.effect?.type) || isPlayableEffect(node.data.effect?.type)));
    if (!playable(sourceId) || !playable(targetId)) return false;
    return !(cards.find((node) => node.id === sourceId)?.data.noteOutputIds ?? []).includes(targetId);
  }, []);
  const setNoteOutputs = useCallback((sourceId: string, targetIds: string[]) => {
    if (operationInProgress.current) return;
    const cards = nodesRef.current;
    const source = cards.find((node) => node.id === sourceId);
    if (!source) return;
    const playable = (id: string) => cards.some((node) => node.id === id
      && ((node.data.rack || (node.data.instrument && node.data.sourceId)) || isNoteProcessor(node.data.effect?.type) || isPlayableEffect(node.data.effect?.type)));
    const expandTarget = (id: string): string[] => {
      const node = cards.find((entry) => entry.id === id);
      return node?.data.device ? node.data.device.noteInputs : [id];
    };
    const sources = source.data.device ? source.data.device.noteOutputs : [sourceId];
    if (!sources.length || (!source.data.device
      && !((source.data.instrument || source.data.rack) || isNoteProcessor(source.data.effect?.type)))) return;
    const valid = [...new Set(targetIds.flatMap(expandTarget))]
      .filter((targetId) => playable(targetId));
    editNodes((current) => current.map((node) => {
      if (!sources.includes(node.id)) return node;
      const next = valid.filter((targetId) => targetId !== node.id);
      return JSON.stringify(next) === JSON.stringify(node.data.noteOutputIds ?? []) ? node
        : { ...node, data: { ...node.data, noteOutputIds: next.length ? next : undefined } };
    }));
  }, [editNodes]);
  const validControl = useCallback((targetId: string, sourceId: string | undefined) => {
    const cards = nodesRef.current;
    if (!cards.some(({ id, data }) => id === targetId
      && (data.effect?.type === "ducker" || data.effect?.type === "vocoder" || data.effect?.type === "crossSynth" || (data.effect?.type === "utilityFx" && data.effect.family === "gate") || data.modulator?.type === "envelope"))) return false;
    if (!sourceId) return true;
    if (!cards.some(({ id, data }) => id === sourceId && (data.sourceId || data.effect))) return false;
    return canConnectSignal(signalOutputs(canvasRouting(cards)), sourceId, targetId);
  }, []);
  const setControlSource = useCallback((targetId: string, sourceId: string | undefined) => {
    if (operationInProgress.current || !validControl(targetId, sourceId)) return;
    const target = nodesRef.current.find(({ id }) => id === targetId);
    if (target?.data.controlSourceId === sourceId) return;
    editNodes((current) => current.map((node) => node.id === targetId
      ? { ...node, data: { ...node.data, controlSourceId: sourceId } } : node));
  }, [editNodes, validControl]);
  // Playback event wires: source loop wrap/halfway triggers an action
  // on the target. Playable targets play/stop/toggle/randomize;
  // effect/modulator targets toggle bypass or randomize.
  const eventActionsFor = useCallback((targetId: string): EventLink["action"][] => {
    const target = nodesRef.current.find(({ id }) => id === targetId);
    if (!target) return [];
    if (target.data.effect || target.data.modulator) return ["bypass", "randomize"];
    if (target.data.pattern) return ["play", "stop", "toggle", "randomize", "advance"];
    if (target.data.sequencer || target.data.sourceId) {
      return ["play", "stop", "toggle", "randomize"];
    }
    return [];
  }, []);
  const validEventLink = useCallback((link: EventLink) => {
    const cards = nodesRef.current;
    const source = cards.find(({ id }) => id === link.sourceId);
    const chainTrigger = link.trigger === "chainWrap" || link.trigger === "cueExit"
      || link.trigger === "finished";
    if (!source || source.data.rack || source.data.sequencer) return false;
    if (chainTrigger ? !source.data.pattern : !source.data.sourceId || Boolean(source.data.pattern)) return false;
    if (link.sourceLane !== undefined
      && (!source.data.pattern || link.sourceLane >= source.data.pattern.columns.length)) return false;
    const target = cards.find(({ id }) => id === link.targetId);
    if (link.targetLane !== undefined
      && (!target?.data.pattern || link.targetLane >= target.data.pattern.columns.length)) return false;
    if (!eventActionsFor(link.targetId).includes(link.action)) return false;
    const normalized = normalizeEventLink(link);
    return !(source.data.eventOutputs ?? []).some((entry) =>
      eventLinkKey({ sourceId: link.sourceId, ...entry }) === eventLinkKey(normalized));
  }, [eventActionsFor]);
  const addEventLink = useCallback((link: EventLink) => {
    if (operationInProgress.current || !validEventLink(link)) return;
    const { sourceId: _sourceId, ...entry } = normalizeEventLink(link);
    editNodes((current) => current.map((node) => node.id === link.sourceId
      ? { ...node, data: { ...node.data, eventOutputs: [...(node.data.eventOutputs ?? []), entry] } } : node));
  }, [editNodes, validEventLink]);
  const removeEventLink = useCallback((link: EventLink) => {
    if (operationInProgress.current) return;
    editNodes((current) => current.map((node) => {
      if (node.id !== link.sourceId) return node;
      const eventOutputs = (node.data.eventOutputs ?? []).filter((entry) =>
        eventLinkKey({ sourceId: link.sourceId, ...entry }) !== eventLinkKey(normalizeEventLink(link)));
      return { ...node, data: { ...node.data, eventOutputs: eventOutputs.length ? eventOutputs : undefined } };
    }));
  }, [editNodes]);
  const availableParameters = useCallback((sourceId: string, targetId: string) => {
    const cards = nodesRef.current;
    if (!cards.some(({ id, data }) => id === sourceId
      && (data.modulator || (data.sourceId && !data.rack)))) return [];
    const parameters = availableTargetParameters(cards.find(({ id }) => id === targetId)?.data);
    if (!parameters.length) return [];
    const used = new Set(cards.filter(({ id }) => id === sourceId).flatMap(({ data }) => (data.modulationTargets ?? [])
      .filter((mapping) => mapping.targetId === targetId).map(({ parameter }) => parameter)));
    return parameters.filter((parameter) => !used.has(parameter));
  }, []);
  const cancelMapping = useCallback(() => setPendingMapping(undefined), []);
  const mapParameter = useCallback((id: string, target: ModulationTarget) => {
    if (operationInProgress.current || !availableParameters(id, target.targetId).includes(target.parameter)) return;
    editNodes((current) => current.map((node) => node.id === id
      ? { ...node, data: { ...node.data, modulationTargets: [...(node.data.modulationTargets ?? []), target] } } : node));
    cancelMapping();
  }, [availableParameters, cancelMapping, editNodes]);
  const unmapParameter = useCallback((id: string, target: ModulationTarget) => {
    if (operationInProgress.current) return;
    const key = modulationTargetKey(target);
    editNodes((current) => current.map((node) => node.id === id
      ? { ...node, data: { ...node.data, modulationTargets: node.data.modulationTargets?.filter((entry) => modulationTargetKey(entry) !== key) } }
      : node));
  }, [editNodes]);
  const updateMapping = useCallback((id: string, target: ModulationTarget) => {
    if (operationInProgress.current) return;
    const key = modulationTargetKey(target);
    const next = { targetId: target.targetId, parameter: target.parameter,
      ...(target.strength !== undefined && target.strength !== 100 && { strength: target.strength }),
      ...(target.inverted && { inverted: true }) };
    editNodes(current => current.map(node => node.id === id
      ? { ...node, data: { ...node.data, modulationTargets: node.data.modulationTargets?.map(entry => modulationTargetKey(entry) === key ? next : entry) } }
      : node));
  }, [editNodes]);
  const updateModulator = useCallback((id: string, settings: ModulatorSettings) => {
    if (operationInProgress.current) return;
    editNodes((current) => current.map((node) => {
      if (node.id !== id || !node.data.modulator) return node;
      const label = settings.type === "lfo" ? "LFO" : settings.type === "envelope" ? "Envelope follower" : "Automation";
      const match = /^(?:LFO|Automation|Envelope follower) (\d+)$/.exec(node.data.sourceName);
      return { ...node, data: { ...node.data, modulator: settings, ...(match && { sourceName: `${label} ${match[1]}` }) } };
    }));
  }, [editNodes]);
  // --- Record movement + MIDI Learn (docs idea 4) ---
  // Write a parameter from a normalized 0..100 position (MIDI CC).
  const ccGroups = useRef(new Map<string, { group: symbol; at: number }>());
  const ccTakeover = useRef(new Map<string, SoftTakeoverState>());
  const setParameterPosition = useCallback((target: ModulationTarget, position: number, group?: symbol) => {
    if (operationInProgress.current) return;
    const node = nodesRef.current.find((entry) => entry.id === target.targetId);
    if (node?.data.morph && (target.parameter === "morphX" || target.parameter === "morphY")) {
      handleMorph(target.targetId, { kind: "xy", group,
        x: target.parameter === "morphX" ? position : node.data.morph.x,
        y: target.parameter === "morphY" ? position : node.data.morph.y });
      return;
    }
    if (node?.data.macroXy && (target.parameter === "macroX" || target.parameter === "macroY")) {
      handleMacroXy(target.targetId, { kind: "xy", group,
        x: target.parameter === "macroX" ? position : node.data.macroXy.x,
        y: target.parameter === "macroY" ? position : node.data.macroXy.y });
      return;
    }
    if (node?.data.macroXy && /^macro[1-4]$/.test(target.parameter)) {
      handleMacroXy(target.targetId, { kind: "knob", group,
        index: Number(target.parameter.slice(5)) - 1, value: position });
      return;
    }
    if (node?.data.device && /^macro[1-4]$/.test(target.parameter)) {
      editNodes((current) => applyDeviceMacro(current, target.targetId,
        Number(target.parameter.slice(5)) - 1, position), group);
      return;
    }
    editNodes((current) => current.map((entry) => entry.id === target.targetId
      ? { ...entry, data: applyParameterPositionToData(entry.data, target.parameter, position) } : entry), group);
  }, [editNodes, handleMorph, handleMacroXy]);
  const [learningCc, setLearningCc] = useState<ModulationTarget | null>(null);
  const learningCcRef = useRef<ModulationTarget | null>(null);
  const startMidiLearn = useCallback((target: ModulationTarget) => {
    // Learn applies to the armed card: arm the knob's card first.
    setArmedId(target.targetId);
    learningCcRef.current = target;
    setLearningCc(target);
    setMessage(`MIDI Learn: move a controller knob for ${parameterRegistry[target.parameter].label}.`);
  }, []);
  const clearMidiCc = useCallback((target: ModulationTarget) => {
    editNodes((current) => current.map((node) => node.id === target.targetId
      ? { ...node, data: { ...node.data, midiCcBindings: node.data.midiCcBindings
          ?.filter((binding) => binding.parameter !== target.parameter) } } : node));
    setMessage(`Cleared MIDI CC for ${parameterRegistry[target.parameter].label}.`);
  }, [editNodes]);
  const onMidiControlChange = useCallback((control: { channel: number; number: number; value: number }) => {
    const learning = learningCcRef.current;
    if (learning) {
      learningCcRef.current = null;
      setLearningCc(null);
      editNodes((current) => current.map((node) => {
        const kept = (node.data.midiCcBindings ?? []).filter((binding) =>
          !(binding.channel === control.channel && binding.number === control.number)
          && !(node.id === learning.targetId && binding.parameter === learning.parameter));
        return { ...node, data: { ...node.data, midiCcBindings: node.id === learning.targetId
          ? [...kept, { parameter: learning.parameter, channel: control.channel, number: control.number }]
          : kept.length ? kept : undefined } };
      }));
      // The learn move itself catches soft takeover: the knob the user
      // just moved controls the parameter from here, no crossing needed.
      ccTakeover.current.set(`${control.channel}:${control.number}`,
        { caught: true, lastCc: control.value / 127 * 100, lastApplied: control.value / 127 * 100 });
      setMessage(`MIDI Learn: Ch ${control.channel} CC ${control.number} → ${parameterRegistry[learning.parameter].label}.`);
      return true;
    }
    for (const node of nodesRef.current) {
      const binding = node.data.midiCcBindings?.find((entry) =>
        entry.channel === control.channel && entry.number === control.number);
      if (!binding) continue;
      const key = `${control.channel}:${control.number}`;
      // Soft takeover: don't jump until the knob crosses the value.
      const ccPosition = control.value / 127 * 100;
      const takeover = ccTakeover.current.get(key) ?? { caught: false };
      ccTakeover.current.set(key, takeover);
      if (!softTakeover(takeover, ccPosition,
        currentParameterPosition(node.data, binding.parameter))) return true;
      const now = performance.now();
      const burst = ccGroups.current.get(key);
      const group = burst && now - burst.at < 1000 ? burst.group : Symbol();
      ccGroups.current.set(key, { group, at: now });
      setParameterPosition({ targetId: node.id, parameter: binding.parameter }, ccPosition, group);
      return true;
    }
    return false;
  }, [editNodes, setParameterPosition]);
  // Morph XY + Device macros as modulation targets: the engine
  // publishes live values as feedback; poll and apply through the same
  // paths as dragging (blend / macro targets), grouped as one undo
  // gesture per burst. Auto-mutate fires on bar boundaries while any
  // card is playing.
  const morphModGroup = useRef<{ group: symbol; at: number } | null>(null);
  const autoMutateBar = useRef(new Map<string, number>());
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (operationInProgress.current) return;
      const now = performance.now();
      for (const node of nodesRef.current) {
        if (node.data.morph) {
          const x = readModulationFeedback(modulationTargetKey({ targetId: node.id, parameter: "morphX" }));
          const y = readModulationFeedback(modulationTargetKey({ targetId: node.id, parameter: "morphY" }));
          const nextX = x ?? node.data.morph.x, nextY = y ?? node.data.morph.y;
          if ((x !== undefined || y !== undefined)
            && (Math.abs(nextX - node.data.morph.x) > 0.5 || Math.abs(nextY - node.data.morph.y) > 0.5)) {
            if (!morphModGroup.current || now - morphModGroup.current.at > 1000) {
              morphModGroup.current = { group: Symbol(), at: now };
            }
            morphModGroup.current.at = now;
            handleMorph(node.id, { kind: "xy", x: nextX, y: nextY, group: morphModGroup.current.group });
          }
          if (node.data.morph.autoMutate
            && nodesRef.current.some((entry) => entry.data.playing)) {
            const bars = node.data.morph.autoMutateBars ?? 4;
            const bar = Math.floor(masterBeatPhase().beat / 4);
            const last = autoMutateBar.current.get(node.id);
            if (last === undefined) autoMutateBar.current.set(node.id, bar);
            else if (bar - last >= bars) {
              autoMutateBar.current.set(node.id, bar);
              handleMorph(node.id, { kind: "mutate" });
            }
          }
        }
        if (node.data.macroXy) {
          const x = readModulationFeedback(modulationTargetKey({ targetId: node.id, parameter: "macroX" }));
          const y = readModulationFeedback(modulationTargetKey({ targetId: node.id, parameter: "macroY" }));
          const nextX = x ?? node.data.macroXy.x, nextY = y ?? node.data.macroXy.y;
          if ((x !== undefined || y !== undefined)
            && (Math.abs(nextX - node.data.macroXy.x) > 0.5 || Math.abs(nextY - node.data.macroXy.y) > 0.5)) {
            if (!morphModGroup.current || now - morphModGroup.current.at > 1000) {
              morphModGroup.current = { group: Symbol(), at: now };
            }
            morphModGroup.current.at = now;
            handleMacroXy(node.id, { kind: "xy", x: nextX, y: nextY, group: morphModGroup.current.group });
          }
          (node.data.macroXy.knobs ?? []).forEach((knob, index) => {
            const parameter = `macro${index + 1}` as ParameterId;
            const value = readModulationFeedback(modulationTargetKey({ targetId: node.id, parameter }));
            if (value !== undefined && Math.abs(value - knob.value) > 0.5) {
              if (!morphModGroup.current || now - morphModGroup.current.at > 1000) {
                morphModGroup.current = { group: Symbol(), at: now };
              }
              morphModGroup.current.at = now;
              handleMacroXy(node.id, { kind: "knob", index, value, group: morphModGroup.current.group });
            }
          });
        }
        if (node.data.device) {
          node.data.device.macros.forEach((macro, index) => {
            const parameter = `macro${index + 1}` as ParameterId;
            const value = readModulationFeedback(modulationTargetKey({ targetId: node.id, parameter }));
            if (value !== undefined && Math.abs(value - macro.value) > 0.5) {
              if (!morphModGroup.current || now - morphModGroup.current.at > 1000) {
                morphModGroup.current = { group: Symbol(), at: now };
              }
              morphModGroup.current.at = now;
              setParameterPosition({ targetId: node.id, parameter }, value, morphModGroup.current.group);
            }
          });
        }
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [handleMorph, handleMacroXy, setParameterPosition]);
  const hasModulators = cardContents.some(({ data }) => (data.modulator || (data.sourceId && !data.rack))
    && (data.deviceParentId ?? undefined) === openDeviceId);
  const hasEnvelope = cardContents.some(({ data }) => data.modulator?.type === "envelope"
    && (data.deviceParentId ?? undefined) === openDeviceId);
  const routingValue = useMemo(() => ({
    effects: effectCards.filter((effect) => !isNoteProcessor(effect.settings.type) && (effect.deviceParentId ?? undefined) === openDeviceId), outputs, bpm: masterBpm, signalSources, setOutputs, addOutput, removeOutput, setControlSource,
    noteDestinations, setNoteOutputs,
    hasModulators, hasEnvelope, destinations, mapped, pending: pendingMapping, cancelMapping, mapParameter, unmapParameter, updateMapping, updateModulator,
  }), [effectCards, outputs, masterBpm, signalSources, setOutputs, addOutput, removeOutput, setControlSource, noteDestinations, setNoteOutputs, hasModulators, hasEnvelope, destinations, mapped,
    pendingMapping, cancelMapping, mapParameter, unmapParameter, updateMapping, updateModulator, openDeviceId]);
  const edges = useMemo<Edge[]>(() => {
    const wires: Edge[] = [];
    const byKey = new Map<string, Edge>();
    const names = new Map(cardContents.map(({ id, data }) => [id, data.sourceName]));
    const colors = new Map(cardContents.map(({ id, data }) => [id, data.color]));
    const signalLabels = { audio: "Audio", sync: "Beat sync", control: "Sidechain", modulation: "Modulation", note: "Notes", event: "Event" };
    const addWire = (kind: keyof typeof signalLabels, rawSource: string, rawTarget: string, parameters?: Set<string>) => {
      const source = deviceRepresentative(cardContents, rawSource, openDeviceId);
      const target = deviceRepresentative(cardContents, rawTarget, openDeviceId);
      // Omit wires internal to one device, but keep true self-wires
      // (feedback / self-modulation) on a visible card.
      if (!source || !target || (source === target && rawSource !== rawTarget)) return;
      const key = `${kind}:${source}->${target}`;
      const existing = byKey.get(key);
      if (existing) {
        const data = existing.data as { caption: string; underlying: { source: string; target: string }[]; parameters?: Set<string> };
        if (!data.underlying.some((pair) => pair.source === rawSource && pair.target === rawTarget)) {
          data.underlying.push({ source: rawSource, target: rawTarget });
        }
        if (parameters) {
          data.parameters ??= new Set();
          for (const parameter of parameters) data.parameters.add(parameter);
          existing.ariaLabel = `${data.caption} · ${[...data.parameters].join(", ")}`;
        }
        return;
      }
      const bypassed = routing?.bypassedWires?.includes(`${kind}:${rawSource}->${rawTarget}`) ?? false;
      const caption = `${signalLabels[kind]} · ${names.get(source) ?? "Card"} → ${names.get(target) ?? "Card"}${bypassed ? " · bypassed" : ""}`;
      const color = colors.get(source);
      const wire: Edge = { id: key, type: "hanging", source, target, sourceHandle: `${kind}-out`, targetHandle: `${kind}-in`,
        className: `${kind}-wire${bypassed ? " wire-bypassed" : ""}`,
        data: { caption, bypassed, underlying: [{ source: rawSource, target: rawTarget }], parameters },
        ariaLabel: parameters ? `${caption} · ${[...parameters].join(", ")}` : caption,
        style: { ...(color && { stroke: cardColorHex[color] }),
          ...(bypassed && { strokeDasharray: "6 6", opacity: 0.45 }) },
        selectable: true, deletable: false, reconnectable: "target" };
      byKey.set(key, wire);
      wires.push(wire);
    };
    for (const { soundId, filterId } of routing?.routes ?? []) addWire("audio", soundId, filterId);
    for (const { sourceId, targetId } of routing?.controls ?? []) addWire("control", sourceId, targetId);
    for (const { sourceId, targetId } of routing?.noteLinks ?? []) addWire("note", sourceId, targetId);
    for (const link of routing?.eventLinks ?? []) {
      addWire("event", link.sourceId, link.targetId,
        new Set([`${link.action}${link.targetLane !== undefined ? ` lane ${link.targetLane + 1}` : ""} on ${eventTriggerLabel(link)}`]));
    }
    for (const { sourceId, targetId, parameter } of routing?.modulations ?? []) {
      addWire("modulation", sourceId, targetId, new Set([parameterRegistry[parameter].label]));
    }
    for (const { id, data } of cardContents) {
      if (data.tempo?.linkReferenceId) addWire("sync", data.tempo.linkReferenceId, id);
    }
    return wires;
  }, [routing, cardContents, openDeviceId]);
  const hoveredWire = wireHover ? edges.find(edge => edge.id === wireHover.id && !hiddenWires.has(edge.sourceHandle?.replace(/-out$/, "") ?? "")) : undefined;

  const updateEffect = useCallback((id: string, update: (settings: EffectSettings) => EffectSettings) => {
    if (operationInProgress.current) return;
    editNodes((current) => {
      const target = current.find((node) => node.id === id && node.data.effect);
      if (!target?.data.effect) return current;
      const next = update(target.data.effect);
      if (next === target.data.effect) return current;
      // Mode switch on a consolidated card (Slicer/Delay/Drive):
      // modulation mappings to parameters the new mode lacks are dropped.
      const available = next.type !== target.data.effect.type
        ? new Set(availableTargetParameters({ ...target.data, effect: next })) : null;
      return current.map((node) => node.id === id
        ? { ...node, data: { ...node.data, effect: next } }
        : available && node.data.modulationTargets?.some((mapping) =>
            mapping.targetId === id && !available.has(mapping.parameter))
          ? { ...node, data: { ...node.data, modulationTargets: node.data.modulationTargets
              .filter((mapping) => mapping.targetId !== id || available.has(mapping.parameter)) } }
          : node);
    });
  }, [editNodes]);

  // Multi-card bypass: one editNodes call, so the whole group is a single
  // undo step. Only bypass-capable cards (effects, modulators) change;
  // sound/rack/Chain cards in the selection are left untouched.
  const setCardsBypass = useCallback((ids: ReadonlySet<string>, bypass: boolean) => {
    if (operationInProgress.current || !ids.size) return;
    editNodes((current) => current.map((node) => {
      if (!ids.has(node.id)) return node;
      if (node.data.effect && node.data.effect.bypass !== bypass) {
        return { ...node, data: { ...node.data,
          effect: { ...node.data.effect, bypass } as EffectSettings } };
      }
      if (node.data.modulator && node.data.modulator.bypass !== bypass) {
        return { ...node, data: { ...node.data,
          modulator: { ...node.data.modulator, bypass } } };
      }
      return node;
    }));
    setMessage(`${bypass ? "Bypassed" : "Enabled"} ${ids.size} card${ids.size === 1 ? "" : "s"}.`);
  }, [editNodes]);

  const beginOperation = useCallback((status: string) => {
    if (operationInProgress.current) return false;
    operationInProgress.current = true;
    setMessage("");
    setBusy(status);
    return true;
  }, []);

  const finishOperation = useCallback(() => {
    operationInProgress.current = false;
    setBusy(null);
  }, []);

  const updateInstrument = useCallback((id: string, settings: Partial<InstrumentSettings>) => {
    editNodes((current) => current.map((node) => node.id === id && node.data.instrument
      ? { ...node, data: { ...node.data, instrument: normalizeInstrumentSettings({ ...node.data.instrument, ...settings, tune: undefined }),
        ...(settings.tune !== undefined && { samplePitch: settings.tune || undefined }) } }
      : node));
  }, [editNodes]);

  const toggleArm = useCallback((id: string) => {
    releaseAll();
    setArmedId((current) => current === id ? null : id);
  }, [releaseAll]);

  const play = useCallback(async (id: string, sourceId: string, settings: PlaybackSettings, tempo?: SampleTempo, startAt?: { offset?: number; fadeIn?: number }) => {
    if (operationInProgress.current) {
      // Never a silent no-op: if an operation is somehow stuck, Play
      // says so instead of looking broken.
      setMessage("Another operation is still finishing — press Play again in a moment.");
      return;
    }
    try {
      const liveStart = readModulationFeedback(modulationTargetKey({ targetId: id, parameter: "sampleStart" }));
      const liveEnd = readModulationFeedback(modulationTargetKey({ targetId: id, parameter: "sampleEnd" }));
      const frame = 1 / (getDecodedAudio(sourceId)?.sampleRate ?? 48000);
      const effective = liveStart === undefined && liveEnd === undefined ? settings : {
        ...settings,
        sampleStart: Math.max(0, Math.min(liveStart ?? settings.sampleStart, (liveEnd ?? settings.sampleEnd) - frame)),
        sampleEnd: Math.max((liveStart ?? settings.sampleStart) + frame, liveEnd ?? settings.sampleEnd),
      };
      const started = await playSoundThing(id, sourceId, effective, () => {
        setNodes((current) => current.map((node) =>
          node.id === id ? { ...node, data: { ...node.data, playing: false, paused: false } } : node,
        ));
      }, tempo, startAt);
      if (!started) return;
      if (settings.loop) masterBeatPhase(); // Anchor the bar grid on the first free loop.
      setNodes((current) => current.map((node) =>
        node.id === id ? { ...node, data: { ...node.data, playing: true, paused: false } } : node,
      ));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to play this audio file.");
    }
  }, [setNodes]);

  const saveLoopTake = useCallback(async (id: string, take: LoopTake) => {
    if ("channels" in take) {
      if (!beginOperation("Saving overdub…")) return false;
      try {
        const before = nodesRef.current.find((node) => node.id === id)?.data;
        const base = before && getDecodedAudio(before.sourceId);
        if (!before || !base || !take.valid()) {
          setMessage("The loop changed during the overdub. Start another pass when it is playing.");
          return true;
        }
        const mode = before.overdubMode ?? "add";
        const rendered = renderOverdub(base, take.channels, before.sampleStart, before.sampleEnd, mode);
        if (!rendered) return "No audio captured. Play or check the selected input.";
        const audio = await manageAudio(rendered.mix, "Overdub.wav");
        if (!audio) return false;
        const layerAudio = await manageAudio(rendered.layer, "Overdub layer.wav");
        if (!layerAudio) return false;
        const current = nodesRef.current.find((node) => node.id === id)?.data;
        await ensureAudioSource(audio.sourceId);
        // Hand the engine the same boundaries that the editor will display.
        const grown = rendered.grownSeconds;
        const bounds = grown > 0 ? { sampleEnd: before.sampleEnd + grown, loopEnd: before.loopEnd + grown } : {};
        if (!current || !take.valid() || !swapLoopAudio(id, audio.sourceId, { ...current, ...bounds })) {
          setMessage("The loop changed before the overdub could be added.");
          return true;
        }
        const overdubs = [...(before.overdubs ?? []), {
          sourceId: before.sourceId, parts: before.parts, layerSourceId: layerAudio.sourceId,
          ...(mode !== "add" && { layerMode: mode }),
          regionStart: before.sampleStart, regionEnd: before.sampleEnd, loopEnd: before.loopEnd,
        }].slice(-maxOverdubs);
        editNodes((nodes) => nodes.map((node) => node.id === id ? {
          ...node, data: { ...node.data, sourceId: audio.sourceId, waveform: audio.waveform, duration: audio.duration,
            ...bounds,
            parts: undefined, overdubs },
        } : node));
        return true;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not save the overdub.");
        return false;
      } finally {
        finishOperation();
      }
    }
    if (take.padIndex !== undefined) {
      if (!beginOperation("Saving recorded pad…")) return false;
      try {
        const audio = await manageAudio(take.blob, `Pad ${take.padIndex + 1}.wav`);
        if (!audio) return false;
        const slot = take.padIndex;
        let saved = false;
        editNodes((current) => current.map((node) => {
          if (node.id !== id || !node.data.rack || slot >= rackPadCount(node.data.rack)) return node;
          saved = true;
          const rack = node.data.rack;
          const pad = rack.samples?.[slot] ?? rackSlice(rack, slot, node.data.sampleEnd);
          return { ...node, data: { ...node.data, rack: { ...rack, samples: { ...rack.samples, [slot]: {
            sourceId: audio.sourceId, name: audio.sourceName, start: 0, end: audio.duration,
            ...padVoiceSettings(pad), volumeDb: pad?.volumeDb ?? 0, choke: pad?.choke ?? 0,
          } } } } };
        }));
        return saved ? `Recorded pad ${slot + 1}.` : false;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not save the recorded pad.");
        return false;
      } finally {
        finishOperation();
      }
    }
    if (!beginOperation("Saving recorded loop…")) return false;
    let stored: { audio: ManagedAudio; settings: PlaybackSettings } | undefined;
    try {
      const audio = await manageAudio(take.blob, take.resample ? "Resampled mix.wav" : "Recorded loop.wav");
      if (!audio) return false;
      const settings = { ...normalizePlaybackSettings({}, audio.duration), loop: true };
      if (!nodesRef.current.some((node) => node.id === id && !node.data.sourceId)) return false;
      editNodes((current) => current.map((node) => {
        if (node.id !== id) return node;
        const recordBinding = node.data.midiBindings?.record;
        return {
          ...node,
          data: {
            ...node.data, ...audio, ...settings, volumeDb: 0, tempo: take.tempo, loopRecording: undefined,
            midiBindings: recordBinding && { overdub: recordBinding },
            overdubSource: recordBinding && node.data.loopRecording?.source === "mic" ? "mic" : undefined,
          },
        };
      }));
      stored = { audio, settings };
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the recorded loop.");
    } finally {
      finishOperation();
    }
    if (!stored) return false;
    if (!take.resample) await play(id, stored.audio.sourceId, stored.settings, take.tempo);
    // First free take on an empty transport: offer its inferred tempo.
    // Nothing changes until Alex picks a reading; audition only clicks.
    if (firstTakeEligible.current === id && !take.tempo && !take.resample) {
      firstTakeEligible.current = null;
      const decoded = getDecodedAudio(stored.audio.sourceId);
      const inferred = decoded && inferFirstTakeTempo(
        Array.from({ length: decoded.numberOfChannels }, (_, channel) => decoded.getChannelData(channel)),
        decoded.sampleRate);
      const stillEmpty = !nodesRef.current.some((node) => node.id !== id
        && (node.data.playing || node.data.paused || node.data.patternCells !== undefined));
      if (inferred && stillEmpty && Math.abs(inferred.bpm - masterBpmRef.current) > 0.5) {
        setTempoOffer({ cardId: id, bpm: inferred.bpm, beats: inferred.beats });
      }
    }
    return true;
  }, [beginOperation, editNodes, finishOperation, play]);

  const loopCapture = useLoopCapture(saveLoopTake, setMessage);
  const captureActive = loopCapture.active;
  const cancelLoopCapture = loopCapture.cancel;
  const stopLoopCapture = loopCapture.stop;
  const capturing = loopCapture.status !== null;
  const startLoopCapture = loopCapture.start;
  const startCapture = useCallback(async (id: string, settings: Parameters<typeof startLoopCapture>[1]) => {
    if (operationInProgress.current || captureActive.current) return;
    if (settings.source === "card" && !nodesRef.current.some((node) =>
      node.id === settings.sourceCardId && node.id !== id && node.data.sourceId)) {
      setMessage("Choose an available card as the recording input.");
      return;
    }
    cancelMidiLearning();
    setMessage("");
    stopTempoAudition();
    setTempoOffer(null);
    const freeTake = !("overdubId" in settings) && !("padIndex" in settings)
      && settings.bars === 0 && settings.source !== "resample" && !countInRef.current;
    const emptyTransport = !nodesRef.current.some((node) =>
      node.data.playing || node.data.paused || node.data.patternCells !== undefined);
    firstTakeEligible.current = freeTake && emptyTransport ? id : null;
    await startLoopCapture(id, "overdubId" in settings || "padIndex" in settings ? settings : { ...settings, countIn: countInRef.current });
  }, [cancelMidiLearning, captureActive, startLoopCapture, stopTempoAudition]);

  const overdub = useCallback(async (id: string) => {
    const before = nodesRef.current.find(node => node.id === id)?.data;
    if (!before?.loop || captureActive.current || operationInProgress.current) return;
    if (!before.playing) await play(id, before.sourceId, before, before.tempo);
    const data = nodesRef.current.find(node => node.id === id)?.data;
    if (!data?.playing || !data.loop || data.sourceId !== before.sourceId) return;
    const source = data.overdubSource;
    if (source?.startsWith("card:")) {
      void startCapture(id, { source: "card", overdubId: id, sourceCardId: source.slice(5) });
    } else {
      void startCapture(id, { source: source === "mic" ? "mic" : "otherCards", overdubId: id });
    }
  }, [captureActive, play, startCapture]);

  const changeLoopRecording = useCallback((id: string, settings: BlankLoopSettings) => {
    if (operationInProgress.current || captureActive.current?.cardId === id) return;
    const loopRecording = settings.source === defaultBlankLoop.source && settings.bars === defaultBlankLoop.bars && !settings.channel ? undefined : settings;
    editNodes((current) => current.map((node) => node.id === id && !node.data.sourceId && !node.data.effect && !node.data.pattern
      ? { ...node, data: { ...node.data, loopRecording } } : node));
  }, [captureActive, editNodes]);

  const setOverdubSource = useCallback((id: string, source: OverdubSource) => {
    if (operationInProgress.current || captureActive.current) return;
    editNodes((current) => current.map((node) => node.id === id
      ? { ...node, data: { ...node.data, overdubSource: source === "otherCards" ? undefined : source } } : node));
  }, [captureActive, editNodes]);

  const setOverdubMode = useCallback((id: string, mode: OverdubMode) => {
    if (operationInProgress.current || captureActive.current) return;
    editNodes((current) => current.map((node) => node.id === id
      ? { ...node, data: { ...node.data, overdubMode: mode === "add" ? undefined : mode } } : node));
  }, [captureActive, editNodes]);

  const overdubInputs = useMemo(() => {
    const totals = new Map<string, number>();
    const inputs = cardContents.flatMap(({ id, data }) => {
      if (!data.sourceId || (data.deviceParentId ?? undefined) !== openDeviceId) return [];
      const kind = data.rack ? "Drum rack · " : "Sound card · ";
      const label = kind + data.sourceName;
      totals.set(label, (totals.get(label) ?? 0) + 1);
      return [{ id, label }];
    });
    const ordered = new Map<string, number>();
    return inputs.map(({ id, label }) => {
      if (totals.get(label) === 1) return { id, label };
      const number = (ordered.get(label) ?? 0) + 1;
      ordered.set(label, number);
      return { id, label: `${label} (${number})` };
    });
  }, [cardContents, openDeviceId]);
  const patternSources = useMemo<PatternSource[]>(() => cardContents.flatMap(({ id, data }) =>
    (data.deviceParentId ?? undefined) === openDeviceId
      && (data.sourceId || data.pattern || data.sequencer || data.effect || data.device) && !data.modulator
      ? [{ id, name: data.sourceName, kind: data.device ? "Device"
          : data.effect?.type === "synth" ? "Synth"
          : data.effect?.type === "resonator" ? "Resonator"
          : data.effect?.type === "crossSynth" ? "Cross-synthesis"
          : data.effect?.type === "physical" ? "Physical"
          : data.effect ? "Effect" : data.pattern ? "Chain" : data.sequencer ? "Sequencer" : data.rack ? "Drum rack" : "Sound",
        pattern: data.pattern, sequencer: data.sequencer, color: data.color,
        sequence: Boolean(data.pattern || data.sequencer || data.ownSequence?.rows.length
          || data.rack?.sequence) || undefined,
        playable: isPlayableEffect(data.effect?.type) || undefined,
        rootNote: data.effect?.type === "synth" || data.effect?.type === "resonator"
          ? data.effect.rootNote
          : data.effect?.type === "physical" ? data.effect.pitch
          : data.instrument?.rootNote,
        padModes: data.rack ? Array.from({ length: rackPadCount(data.rack) }, (_, pad) =>
          padTriggerMode(data.rack!, data.rack!.samples?.[pad] ?? rackSlice(data.rack!, pad, data.sampleEnd))) : undefined,
        effect: data.effect, parameters: data.effect ? availableTargetParameters(data) : undefined,
        cycle: data.device ? 4 : data.pattern ? Math.max(0, ...data.pattern.columns.map(c => c.lengthBeats)) * masterBpm / patternBpm(data.pattern, masterBpm)
          : data.sequencer ? data.sequencer.length / 4 : data.rack?.sequence ? data.rack.sequence.length / 4
          : (data.rack ? rackPadSequence(data.rack, data.sampleEnd, data.sourceId).reduce((sum, pad) => sum + Math.max(.03, pad.seconds), 0)
            : (data.sampleEnd - data.sampleStart) / cardTempoRate(data, masterBpm)) * masterBpm / 60 }]
      : []), [cardContents, masterBpm, openDeviceId]);
  const captureValue = useMemo(() => ({
    status: loopCapture.status,
    notice: loopCapture.notice,
    inputs: overdubInputs,
    start: startCapture,
    cancel: loopCapture.cancel, stop: loopCapture.stop, retry: loopCapture.retry,
  }), [loopCapture.status, loopCapture.notice, overdubInputs, startCapture, loopCapture.cancel, loopCapture.stop, loopCapture.retry]);

  const cancelOverdub = useCallback((id: string) => {
    if (captureActive.current?.overdub && captureActive.current.cardId === id) cancelLoopCapture();
  }, [captureActive, cancelLoopCapture]);

  const stop = useCallback((id: string, fadeSeconds?: number) => {
    cancelOverdub(id);
    if (fadeSeconds) fadeOutSoundThing(id, fadeSeconds); else stopSoundThing(id);
    setNodes((current) => current.map((node) =>
      node.id === id ? { ...node, data: { ...node.data, playing: false, paused: false } } : node,
    ));
  }, [cancelOverdub, setNodes]);

  // Pattern Card playback. Each column loops independently over its own
  // beat length on its own timer chain (not sample-accurate; segment
  // timing reads the card BPM when the segment starts), so columns of
  // different lengths keep going against each other. Advance is seamless:
  // the next segment triggers before the previous release runs, and a
  // card continuing into the next segment (merged in expandPatternColumn,
  // including across the loop boundary) is neither stopped nor
  // retriggered. Only a Pause cell, the silent remainder, or Stop
  // silences a column. Ownership: a sample card a pattern started is
  // stopped when its last holding segment ends; a card already playing
  // on its own (or for another pattern) is left alone. The same sample
  // in several columns is held by count and keeps ringing until the
  // last column lets go. Instruments get a fresh root-note voice and
  // racks play their pads in order; releasing only ends voices this
  // pattern started.
  type PatternColumnRun = {
    timer?: number;
    release?: () => void;
    cardId: string | null;
    cellIndex: number;
    segmentIndex: number;
    cycle: number;
    gateTimer?: number;
    done?: boolean;
    regionKey?: string;
    startCell?: number;
    startedAt?: number;
    nextAt: number;
    step?: () => void;
    lockCardId?: string;
    exiting?: boolean;
    /** Clip-launch queued: relaunch from Clip start at next segment. */
    pendingLaunch?: boolean;
    /** Launch mode: row this lane is looping / queued to switch to. */
    launchRow?: number;
    pendingLaunchRow?: number;
    offsetTimer?: number;
  };
  type PatternRun = { columns: PatternColumnRun[]; cuePending?: boolean };
  const patternRuns = useRef(new Map<string, PatternRun>());
  const patternOwned = useRef(new Map<string, { count: number; startedAt: number }>());
  const childRuns = useRef(new Map<string, { count: number; stop: () => void }>());
  const triggerChild = useRef<(parent: string, id: string, startBar?: number) => (() => void) | undefined>(() => undefined);

  const stopPattern = useCallback((id: string) => {
    const run = patternRuns.current.get(id);
    if (!run) return;
    patternRuns.current.delete(id);
    childRuns.current.delete(id);
    clearCardParameterLocks(`${id}:`);
    for (const column of run.columns) {
      window.clearTimeout(column.timer);
      window.clearTimeout(column.gateTimer);
      window.clearTimeout(column.offsetTimer);
      column.release?.();
    }
    setNodes((current) => current.map((node) => node.id === id && (node.data.playing || node.data.patternCells !== undefined)
      ? { ...node, data: { ...node.data, playing: false, patternCells: undefined, patternCycles: undefined, patternCue: undefined, patternQueued: undefined } } : node));
  }, [setNodes]);

  /** Wait-for-cue: press Exit cue to leave the looping section at the
   * next section end; press again before then to cancel. */
  const cuePatternExit = useCallback((id: string) => {
    const run = patternRuns.current.get(id);
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!run || !node?.data.pattern?.cue) return;
    run.cuePending = !run.cuePending;
    setNodes((current) => current.map((entry) => entry.id === id
      ? { ...entry, data: { ...entry.data, patternCue: run.cuePending ? "exiting" as const : "waiting" as const } } : entry));
  }, [setNodes]);

  /** Queued clip-launch indicator per lane (transient live state). */
  const setPatternQueuedLane = useCallback((id: string, lane: number, queued: boolean) => {
    setNodes((current) => current.map((entry) => {
      if (entry.id !== id) return entry;
      const lanes = entry.data.pattern?.columns.length ?? 0;
      const next = Array.from({ length: lanes }, (_, at) =>
        at === lane ? queued : Boolean(entry.data.patternQueued?.[at]));
      if (next.every((value, at) => value === Boolean(entry.data.patternQueued?.[at]))) return entry;
      return { ...entry, data: { ...entry.data,
        patternQueued: next.some(Boolean) ? next : undefined } };
    }));
  }, [setNodes]);

  const triggerPatternEntry = useCallback((patternId: string, cardId: string, forceRoot = false, atNote?: number, velocity = 1, region?: { start: number; end: number }, stepNote?: { note?: number; pad?: number }, playOpt?: { mode?: "sample" | "sequence" | "gate"; startBar?: number }): (() => void) | undefined => {
    const target = nodesRef.current.find((node) => node.id === cardId);
    if (target?.data.device) {
      const releases = target.data.device.noteInputs
        .map((id) => triggerPatternEntry(patternId, id, true, stepNote?.note ?? atNote, velocity, undefined, undefined, playOpt))
        .filter((release): release is () => void => Boolean(release));
      return releases.length ? () => { for (const release of releases) release(); } : undefined;
    }
    if (target && isPlayableEffect(target.data.effect?.type)) {
      // Synth/Resonator/Cross/Physical Chain step: play its note
      // (step note, else the card root), plus note-wire layers.
      const root = target.data.effect.type === "synth" || target.data.effect.type === "resonator"
        ? target.data.effect.rootNote
        : target.data.effect.type === "physical" ? target.data.effect.pitch : 60;
      const note = stepNote?.note ?? atNote ?? root;
      const releases: (() => void)[] = [];
      const own = firePlayableNote(cardId, note, velocity);
      if (own) releases.push(own);
      const layers = playableNoteTargets((target.data.noteOutputIds ?? [])
        .filter((targetId) => !target.data.bypassedWires?.includes(`note:${targetId}`)));
      for (const layer of layers) {
        releases.push(...scheduleNoteChain(layer.echo, layer.fx, note, velocity,
          (at, vel) => firePlayableNote(layer.id, at, vel)));
      }
      return releases.length ? () => { for (const release of releases) release(); } : undefined;
    }
    if (!target || target.data.effect || target.data.modulator) return undefined;
    // Whole-card play mode: Sequence/Gate run the card's own Sequence
    // or groove (sample card Sequence included); Sample one-shots the
    // loaded sound and ignores it. A step Note/Pad always plays that
    // note/pad unless Sequence was picked explicitly.
    const hasSequence = Boolean(target.data.pattern || target.data.sequencer
      || target.data.ownSequence?.rows.length || target.data.rack?.sequence);
    // Auto (no explicit mode) also stays Sample when the step carries
    // sample-only intent: a Note/Pad, or a Region slice of the loaded
    // sound. Legacy region steps on Sequence cards keep playing the
    // region instead of silently switching to the card's Sequence.
    const wantsSequence = playOpt?.mode === "sequence" || playOpt?.mode === "gate"
      || (playOpt?.mode === undefined && stepNote?.note === undefined && stepNote?.pad === undefined
        && region === undefined);
    if (!forceRoot && hasSequence && wantsSequence
      && (playOpt?.mode !== "sample" || !target.data.sourceId)) {
      return triggerChild.current(patternId, cardId, playOpt?.startBar);
    }
    if (!target.data.sourceId) return undefined;
    const { data } = target;
    if (data.rack) {
      const rack = data.rack;
      if (stepNote?.pad !== undefined) {
        try { return withExternalNote(stepNote.note ?? 36 + stepNote.pad, velocity,
          triggerDrumPad({ ...data, id: cardId, rack }, stepNote.pad, velocity,
            stepNote.note ?? 60)); }
        catch { return undefined; }
      }
      const sequence = rackPadSequence(rack, data.sampleEnd, data.sourceId);
      if (!sequence.length) return undefined;
      let timer: number | undefined;
      let releasePad: (() => void) | undefined;
      let stopped = false;
      let step = 0;
      const playStep = () => {
        if (stopped) return;
        const entry = sequence[step];
        if (!entry) return;
        try { releasePad = triggerDrumPad({ ...data, id: cardId, rack }, entry.index, velocity); }
        catch { releasePad = undefined; }
        step += 1;
        timer = window.setTimeout(() => {
          try { releasePad?.(); } catch { /* Pad bank may already be disposed. */ }
          releasePad = undefined;
          playStep();
        }, Math.max(30, entry.seconds * 1000));
      };
      playStep();
      return () => {
        stopped = true;
        window.clearTimeout(timer);
        try { releasePad?.(); } catch { /* Pad bank may already be disposed. */ }
      };
    }
    if (data.instrument && (forceRoot || playOpt?.mode === "sample" || stepNote?.note !== undefined)) {
      try {
        // Note wires: linked cards sound the same root note, through
        // any NoteEcho / Note FX chain on the way.
        const note = stepNote?.note ?? atNote ?? data.instrument.rootNote;
        const releases: (() => void)[] = [];
        const seen = new Set<string>();
        const walk = (id: string, echo: NoteEchoSpec | undefined, fx: NoteFxSpec[], depth: number) => {
          if (depth > 8) return;
          const visit = id + JSON.stringify(echo ?? null) + JSON.stringify(fx);
          if (seen.has(visit)) return;
          seen.add(visit);
          const target = nodesRef.current.find((entry) => entry.id === id)?.data;
          if (!target) return;
          if (target.device) {
            for (const targetId of target.device.noteInputs) walk(targetId, echo, fx, depth + 1);
            return;
          }
          if (target.effect?.type === "noteEcho") {
            const spec = noteEchoSpec(target.effect, masterBpmRef.current);
            const combined = echo ? combineNoteEcho(echo, spec) : spec;
            for (const targetId of target.noteOutputIds ?? []) walk(targetId, combined, fx, depth + 1);
            return;
          }
          if (target.effect?.type === "noteFx") {
            const spec = liveNoteFxSpec(target.effect, masterBpmRef.current, id);
            const nextFx = spec ? [...fx, spec] : fx;
            for (const targetId of target.noteOutputIds ?? []) walk(targetId, echo, nextFx, depth + 1);
            return;
          }
          const fire = (atNote: number, velocity: number) => {
            if (isPlayableEffect(target.effect?.type))
              return withExternalNote(atNote, velocity, fireEffectNote(id, target.effect.type, atNote, velocity * 0.9));
            if (!target.sourceId) return undefined;
            if (target.rack)
              return withExternalNote(atNote, velocity, triggerDrumPad({ id, sourceId: target.sourceId, sampleEnd: target.sampleEnd,
                volumeDb: target.volumeDb, rack: target.rack }, Math.max(0, atNote - 36), velocity));
            if (!target.instrument) return undefined;
            const voiceTarget = { id, sourceId: target.sourceId, instrument: target.instrument,
              volumeDb: target.volumeDb, sampleStart: target.sampleStart, sampleEnd: target.sampleEnd,
              fadeIn: target.fadeIn, fadeOut: target.fadeOut, fadeInCurve: target.fadeInCurve, fadeOutCurve: target.fadeOutCurve, sectionAutomation: target.sectionAutomation, reversePlayback: target.reversePlayback, spectralEdits: target.spectralEdits, playheads: target.playheads, multisample: target.multisample,
              tempoRate: cardTempoRate(target, masterBpmRef.current) };
            const bank = openInstrumentBank(voiceTarget);
            applyModulatedVoice(bank, voiceTarget);
            const voice = bank.noteOn(atNote, velocity);
            return withExternalNote(atNote, velocity, () => {
              try { voice.release(); } catch { /* Voice may already be gone. */ }
              try { bank.dispose(); } catch { /* Bank may already be disposed. */ }
            });
          };
          if (isPlayableEffect(target.effect?.type)
            || (target.sourceId && (target.instrument || target.rack)))
            releases.push(...scheduleNoteChain(echo, fx.length ? fx : undefined, note, velocity, fire));
          for (const targetId of target.noteOutputIds ?? []) walk(targetId, echo, fx, depth + 1);
        };
        walk(cardId, undefined, [], 0);
        return () => { for (const release of releases) release(); };
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not play this instrument.");
        return undefined;
      }
    }
    // Per-step region: play just that slice of the card's selection.
    const regionSettings = region ? (() => {
      const span = data.sampleEnd - data.sampleStart;
      const sampleStart = data.sampleStart + span * region.start / 100;
      const sampleEnd = data.sampleStart + span * region.end / 100;
      return { ...data, sampleStart, sampleEnd, loopStart: sampleStart, loopEnd: sampleEnd, playheadStart: undefined };
    })() : data;
    let owned = patternOwned.current.get(cardId);
    if (data.playing && !owned && !region) return undefined;
    if (owned && !region) {
      // Another column (or a seamless continuation) already holds this
      // card: count the hold, do not restart it.
      owned.count += 1;
    } else if (owned && region) {
      owned.count += 1; owned.startedAt = performance.now();
      void play(cardId, data.sourceId, regionSettings, data.tempo);
    } else {
      owned = { count: 1, startedAt: performance.now() };
      patternOwned.current.set(cardId, owned);
      void play(cardId, data.sourceId, regionSettings, data.tempo);
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const held = patternOwned.current.get(cardId);
      if (!held || held !== owned) return;
      held.count -= 1;
      if (held.count <= 0) {
        patternOwned.current.delete(cardId);
        stop(cardId);
      }
    };
  }, [play, stop, fireEffectNote, firePlayableNote, playableNoteTargets, scheduleNoteChain, withExternalNote]);

  // Chain event-out firing (wrap/cue-exit/finished), assigned once
  // runEventAction exists below; playPattern schedules through it.
  const fireChainEventRef = useRef<(id: string,
    trigger: "chainWrap" | "cueExit" | "finished", lane?: number) => void>(() => {});
  const chainEventCounts = useRef(new Map<string, number>());
  const playPattern = useCallback(async (id: string, sceneLaunch = false, startCell?: number, launchAll = false) => {
    if (operationInProgress.current || patternRuns.current.has(id)) return;
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.pattern?.columns.length) return;
    const run: PatternRun = {
      columns: node.data.pattern.columns.map((column) => ({
        cardId: null, cellIndex: -1, segmentIndex: 0, cycle: 1,
        launchRow: node.data.pattern!.mode === "launch"
          ? node.data.pattern!.launchRow ?? 0 : undefined,
        startCell: (() => {
          const range = chainRange(node.data.pattern!, column);
          const wanted = launchAll ? range.start
            : startCell ?? node.data.pattern!.playheadStep ?? range.start;
          return Math.min(Math.max(wanted, range.start), range.end);
        })(),
        nextAt: performance.now(),
      })),
    };
    patternRuns.current.set(id, run);
    for (const key of [...chainEventCounts.current.keys()]) {
      if (key.startsWith(`${id}|`)) chainEventCounts.current.delete(key);
    }
    if (node.data.pattern.cue) {
      setNodes((current) => current.map((entry) => entry.id === id
        ? { ...entry, data: { ...entry.data, patternCue: "waiting" as const } } : entry));
    }
    try {
      await resumeAudioEngine();
    } catch {
      stopPattern(id);
      setMessage("Could not start audio.");
      return;
    }
    if (patternRuns.current.get(id) !== run) return;
    const djSync = nodesRef.current.find((entry) => entry.id === id)?.data.pattern?.djSync;
    if (!djSync) masterBeatPhase();
    if (!sceneLaunch && djSync) await new Promise((resolve) => window.setTimeout(resolve, msUntilQuantizedLaunch(djSync.quantize)));
    if (patternRuns.current.get(id) !== run) return;
    const startedAt = performance.now();
    run.columns.forEach((columnRun, columnIndex) => {
      columnRun.nextAt = startedAt;
      const step = () => {
        if (patternRuns.current.get(id) !== run) return;
        const current = nodesRef.current.find((entry) => entry.id === id);
        const column = current?.data.pattern?.columns[columnIndex];
        if (!column) { stopPattern(id); return; }
        const chainSettings = current!.data.pattern!;
        const launch = chainSettings.mode === "launch";
        const cue = !launch && chainSettings.cue === true;
        const range = chainRange(chainSettings, column);
        // Whole-card length in Chain beats, for Sequence steps.
        const cycleBeats = (cardId: string) => {
          const target = nodesRef.current.find((entry) => entry.id === cardId)?.data;
          if (!target) return undefined;
          const masterBeats = target.pattern
            ? Math.max(0, ...target.pattern.columns.map((lane) => lane.lengthBeats))
              * masterBpmRef.current / patternBpm(target.pattern, masterBpmRef.current)
            : target.sequencer ? target.sequencer.length / 4 / (target.sequencer.clockRate ?? 1)
            : target.ownSequence?.rows.length
              ? target.ownSequence.length / 4 / (target.ownSequence.clockRate ?? 1)
            : target.rack?.sequence
              ? target.rack.sequence.length / 4 / (target.rack.sequence.clockRate ?? 1)
            : undefined;
          return masterBeats === undefined ? undefined
            : masterBeats * patternBpm(chainSettings, masterBpmRef.current) / masterBpmRef.current;
        };
        if (launch && columnRun.pendingLaunchRow !== undefined) {
          columnRun.launchRow = columnRun.pendingLaunchRow;
          columnRun.pendingLaunchRow = undefined;
          columnRun.segmentIndex = 0;
          columnRun.cycle = 1;
          columnRun.done = false;
          window.clearTimeout(columnRun.gateTimer);
          window.clearTimeout(columnRun.offsetTimer);
          columnRun.release?.();
          columnRun.release = undefined;
          columnRun.cardId = null;
          columnRun.regionKey = undefined;
          setPatternQueuedLane(id, columnIndex, false);
        }
        const segments = expandPatternColumn(column, false,
          Boolean(chainSettings.reverse) !== Boolean(column.reverse), cue ? undefined : range,
          launch ? { cycleBeats, launchRow: columnRun.launchRow ?? 0 } : { cycleBeats });
        const section = segments.flatMap((entry, index) =>
          entry.cellIndex >= range.start && entry.cellIndex <= range.end ? [index] : []);
        if (!segments.length) { stopPattern(id); return; }
        if (columnRun.startCell !== undefined) {
          const at = segments.findIndex((entry) => entry.cellIndex === columnRun.startCell);
          if (at >= 0) columnRun.segmentIndex = at;
          columnRun.startCell = undefined;
        }
        // Quantized clip-launch: a queued lane relaunches from its
        // Clip start at this segment boundary (its own grid), other
        // lanes keep playing. The sounding voice releases first so
        // the clip retriggers instead of seamlessly continuing.
        if (columnRun.pendingLaunch) {
          columnRun.pendingLaunch = false;
          columnRun.done = false;
          columnRun.exiting = undefined;
          columnRun.cycle = 1;
          const at = segments.findIndex((entry) => entry.cellIndex === range.start);
          if (at >= 0) columnRun.segmentIndex = at;
          window.clearTimeout(columnRun.gateTimer);
          if (columnRun.lockCardId) {
            setCardParameterLock(`${id}:${columnIndex}`, columnRun.lockCardId, null);
            columnRun.lockCardId = undefined;
          }
          columnRun.release?.();
          columnRun.release = undefined;
          columnRun.cardId = null;
          columnRun.regionKey = undefined;
          setPatternQueuedLane(id, columnIndex, false);
        }
        const rawSegment = segments[cue
          ? Math.min(columnRun.segmentIndex, segments.length - 1)
          : columnRun.segmentIndex % segments.length];
        const chancePct = liveKnobValue(id, "chainChance", chainSettings.chance ?? 100)
          * (column.chance ?? 100) / 100 * (rawSegment.chance ?? 100) / 100;
        const conditional = patternEverySounds(rawSegment.every, rawSegment.everyOffset, columnRun.cycle);
        const roll = chainSettings.seed !== undefined
          ? seededChanceRoll(chainSettings.seed, columnIndex, rawSegment.cellIndex, columnRun.cycle)
          : Math.random() * 100;
        const segment = rawSegment.cardId && (!conditional || roll >= chancePct)
          ? { ...rawSegment, cardId: null } : rawSegment;
        window.clearTimeout(columnRun.gateTimer);
        // P-lock: offsets for this step only; a step without locks (or a
        // Pause / failed Chance) restores the card's own values.
        const lockOwner = `${id}:${columnIndex}`;
        if (segment.cardId && (segment.lockPitch !== undefined
          || segment.lockLevel !== undefined || segment.lockPan !== undefined)) {
          if (columnRun.lockCardId && columnRun.lockCardId !== segment.cardId) {
            setCardParameterLock(lockOwner, columnRun.lockCardId, null);
          }
          setCardParameterLock(lockOwner, segment.cardId,
            { pitch: segment.lockPitch, level: segment.lockLevel, pan: segment.lockPan });
          columnRun.lockCardId = segment.cardId;
        } else if (columnRun.lockCardId) {
          setCardParameterLock(lockOwner, columnRun.lockCardId, null);
          columnRun.lockCardId = undefined;
        }
        const previousRelease = columnRun.release;
        const previousCardId = columnRun.cardId;
        // Seamless: trigger the next segment before releasing the
        // previous one. A Pause (or silent remainder) triggers nothing,
        // so its release is what silences the column.
        // A one-shot can finish while its column still owns the card.
        // Renew it on the next step, preserving sustained loops and shared holds.
        const region = segment.regionStart !== undefined
          ? { start: segment.regionStart, end: segment.regionEnd ?? 100 } : undefined;
        const regionKey = region ? `${region.start}-${region.end}` : "";
        const stepNote = { note: segment.note, pad: segment.pad };
        const stepVelocity = (segment.velocity ?? 100) / 100;
        const stepPlay = { mode: segment.playMode, startBar: segment.startBar };
        const offsetMs = segment.cardId && segment.offsetBeats
          ? patternStepSeconds(segment.offsetBeats,
            patternBpm(chainSettings, masterBpmRef.current)
              * liveKnobValue(id, "chainSpeed", chainSettings.speed ?? 100) / 100)
            * 1000 * (column.divider ?? 1)
          : 0;
        window.clearTimeout(columnRun.offsetTimer);
        const same = !offsetMs && segment.cardId && segment.cardId === previousCardId && previousRelease
          && segment.note === undefined && segment.pad === undefined
          && columnRun.regionKey === regionKey;
        const held = same && segment.cardId ? patternOwned.current.get(segment.cardId) : undefined;
        const sound = held ? nodesRef.current.find(node => node.id === segment.cardId)?.data : undefined;
        if (held && sound && segment.cardId) {
          const duration = (sound.sampleEnd - sound.sampleStart) / cardTempoRate(sound, masterBpmRef.current);
          if ((segment.retrigger && held.count === 1) ||
              (!sound.loop && (!sound.playing || columnRun.nextAt - held.startedAt >= duration * 1000 - 5))) {
            held.startedAt = columnRun.nextAt;
            const span = sound.sampleEnd - sound.sampleStart;
            void play(segment.cardId, sound.sourceId, region ? { ...sound,
              sampleStart: sound.sampleStart + span * region.start / 100,
              sampleEnd: sound.sampleStart + span * region.end / 100,
              loopStart: sound.sampleStart + span * region.start / 100,
              loopEnd: sound.sampleStart + span * region.end / 100, playheadStart: undefined } : sound, sound.tempo);
          }
          columnRun.release = previousRelease;
        } else if (offsetMs > 0 && segment.cardId) {
          // Offset: silence first, then the whole card starts late.
          previousRelease?.();
          columnRun.release = undefined;
          const cardId = segment.cardId;
          columnRun.offsetTimer = scheduler.scheduleAt(columnRun.nextAt + offsetMs, () => {
            if (patternRuns.current.get(id) !== run || columnRun.cardId !== cardId) return;
            columnRun.release = triggerPatternEntry(id, cardId, false, undefined,
              stepVelocity, region, stepNote, stepPlay);
          });
        } else if (segment.retrigger && segment.cardId === previousCardId && segment.cardId) {
          previousRelease?.();
          columnRun.release = triggerPatternEntry(id, segment.cardId, false, undefined, stepVelocity, region, stepNote, stepPlay);
        } else if (!offsetMs && segment.cardId !== null && segment.cardId === previousCardId && previousRelease
          && segment.note === undefined && segment.pad === undefined
          && columnRun.regionKey === regionKey) {
          // Same card across the boundary (e.g. loop wrap): keep the
          // sounding voice, no stop and no retrigger.
          columnRun.release = previousRelease;
        } else {
          columnRun.release = segment.cardId ? triggerPatternEntry(id, segment.cardId, false, undefined, stepVelocity, region, stepNote, stepPlay) : undefined;
          previousRelease?.();
        }
        columnRun.cardId = segment.cardId;
        columnRun.regionKey = regionKey;
        columnRun.cellIndex = segment.cellIndex;
        setNodes((nodes) => {
          const entry = nodes.find((candidate) => candidate.id === id);
          if (!entry) return nodes;
          const cells = entry.data.patternCells?.slice()
            ?? entry.data.pattern!.columns.map(() => undefined);
          // Same active cell: return the identical array so a pattern
          // step does not re-render the whole canvas.
          const cycles = entry.data.patternCycles?.slice()
            ?? entry.data.pattern!.columns.map(() => 1);
          if (entry.data.playing && cells[columnIndex] === segment.cellIndex
            && cycles[columnIndex] === columnRun.cycle) return nodes;
          cells[columnIndex] = segment.cellIndex;
          cycles[columnIndex] = columnRun.cycle;
          return nodes.map((candidate) => candidate.id === id
            ? { ...candidate, data: { ...candidate.data, playing: true, patternCells: cells, patternCycles: cycles } }
            : candidate);
        });
        columnRun.startedAt = columnRun.nextAt;
        const bpm = patternBpm(chainSettings, masterBpmRef.current) * liveKnobValue(id, "chainSpeed", chainSettings.speed ?? 100) / 100;
        const durationMs = patternStepSeconds(segment.beats, bpm) * 1000 * (column.divider ?? 1);
        const gatePct = segment.gate ?? column.gate
          ?? liveKnobValue(id, "chainGate", chainSettings.gate ?? 100);
        if (segment.cardId && gatePct < 100) {
          const gateCardId = segment.cardId;
          columnRun.gateTimer = scheduler.scheduleAt(columnRun.nextAt + durationMs * gatePct / 100, () => {
            if (patternRuns.current.get(id) !== run || columnRun.cardId !== gateCardId) return;
            window.clearTimeout(columnRun.offsetTimer);
            columnRun.release?.();
            if (columnRun.lockCardId) {
              setCardParameterLock(`${id}:${columnIndex}`, columnRun.lockCardId, null);
              columnRun.lockCardId = undefined;
            }
            columnRun.release = undefined; columnRun.cardId = null;
          });
        }
        const swing = liveKnobValue(id, "chainSwing", chainSettings.swing ?? 0) / 100;
        columnRun.nextAt += durationMs * (1 + (columnRun.segmentIndex % 2 === 0 ? swing : -swing));
        let nextIndex: number;
        let finished = false;
        if (cue) {
          const atSectionEnd = section.length > 0
            && columnRun.segmentIndex === section[section.length - 1] && !columnRun.exiting;
          if (atSectionEnd && !run.cuePending) {
            nextIndex = section[0];
            columnRun.cycle += 1;
            const at = columnRun.nextAt;
            scheduler.scheduleAt(at, () => {
              if (patternRuns.current.get(id) === run) fireChainEventRef.current(id, "chainWrap", columnIndex);
            });
          } else {
            if (atSectionEnd) {
              columnRun.exiting = true;
              const at = columnRun.nextAt;
              scheduler.scheduleAt(at, () => {
                if (patternRuns.current.get(id) === run) fireChainEventRef.current(id, "cueExit", columnIndex);
              });
            }
            nextIndex = columnRun.segmentIndex + 1;
            if (nextIndex >= segments.length) finished = true;
          }
        } else {
          nextIndex = (columnRun.segmentIndex + 1) % segments.length;
          if (nextIndex === 0) {
            columnRun.cycle += 1;
            if (chainSettings.loop !== false) {
              const at = columnRun.nextAt;
              scheduler.scheduleAt(at, () => {
                if (patternRuns.current.get(id) === run) fireChainEventRef.current(id, "chainWrap", columnIndex);
              });
            }
          }
          finished = !launch && chainSettings.loop === false && nextIndex === 0;
        }
        columnRun.segmentIndex = nextIndex;
        if (finished) {
          columnRun.timer = scheduler.scheduleAt(columnRun.nextAt, () => {
            if (patternRuns.current.get(id) !== run) return;
            window.clearTimeout(columnRun.gateTimer);
            if (columnRun.lockCardId) {
              setCardParameterLock(`${id}:${columnIndex}`, columnRun.lockCardId, null);
              columnRun.lockCardId = undefined;
            }
            columnRun.release?.(); columnRun.release = undefined; columnRun.cardId = null; columnRun.done = true;
            fireChainEventRef.current(id, "finished", columnIndex);
            if (run.columns.every((entry) => entry.done)) {
              fireChainEventRef.current(id, "finished");
              stopPattern(id);
            }
          });
        } else {
          columnRun.timer = scheduler.scheduleAt(columnRun.nextAt, step);
        }
      };
      columnRun.step = step;
      step();
    });
  }, [play, setNodes, setPatternQueuedLane, stopPattern, triggerPatternEntry]);

  const updatePattern = useCallback((id: string, settings: PatternSettings) => {
    if (operationInProgress.current) return;
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.pattern) return;
    const eligible = new Set(nodesRef.current
      .filter((entry) => (entry.data.sourceId || entry.data.pattern || entry.data.sequencer || entry.data.device
        || isPlayableEffect(entry.data.effect?.type)) && !entry.data.modulator
        && (!entry.data.effect || isPlayableEffect(entry.data.effect.type)))
      .map((entry) => entry.id));
    const blocked = blockedChildren(nodesRef.current.map(n => ({ id: n.id, pattern: n.data.pattern })), id);
    for (const key of blocked) eligible.delete(key);
    const known = new Set(nodesRef.current.map((entry) => entry.id));
    // Keep cells whose card was deleted (shown as missing); drop cells
    // pointing at cards that may not be referenced (including this card).
    const normalized = normalizePatternSettings(settings);
    const columns = normalized.columns
      .map((column) => ({
        ...column,
        cells: column.cells.filter((cell) => cell.cardId === null
          || eligible.has(cell.cardId) || !known.has(cell.cardId)),
      }))
      .filter((column) => column.cells.length);
    const next = { ...normalized, columns };
    if (JSON.stringify(next) === JSON.stringify(node.data.pattern)) return;
    // BPM/sync and mute/stop edits apply live; structural edits stop.
    if (JSON.stringify(patternStructure(next)) !== JSON.stringify(patternStructure(node.data.pattern))) {
      stopPattern(id);
    } else {
      // Silence a column/cell that was just stopped or muted, now —
      // its timer keeps running and picks up again at the next segment.
      const run = patternRuns.current.get(id);
      run?.columns.forEach((columnRun, columnIndex) => {
        const column = columns[columnIndex];
        if (!column || !columnRun.release) return;
        if (column.stopped || column.cells[columnRun.cellIndex]?.muted) {
          if (columnRun.lockCardId) {
            setCardParameterLock(`${id}:${columnIndex}`, columnRun.lockCardId, null);
            columnRun.lockCardId = undefined;
          }
          columnRun.release();
          columnRun.release = undefined;
          columnRun.cardId = null;
        }
      });
    }
    editNodes((current) => current.map((entry) => entry.id === id
      ? { ...entry, data: { ...entry.data, pattern: next } } : entry));
  }, [editNodes, stopPattern]);


  // Step sequencing (S4): a rack loops its own groove (pads trigger on
  // steps, live pads play over it); a Sequencer card rows trigger rack
  // grooves (restart) or instrument root notes. 16th steps on master BPM,
  // drift-corrected timer chains like Pattern columns. Step voices
  // release at the next step (step gate); live playing is untouched.
  type StepRun = { timer?: number; step: number; nextAt: number; releases: (() => void)[]; owner?: string;
    effectToggles?: Map<number, boolean>; timers?: number[]; held?: (() => void)[];
    /** Gate/Loop pads held across consecutive on-steps, by row/pad key. */
    heldPads?: Map<string, { release: () => void; mode: PadTriggerMode }> };
  const rackRuns = useRef(new Map<string, StepRun>());
  const sequencerRuns = useRef(new Map<string, StepRun>());

  const setSequenceState = useCallback((id: string, playing: boolean, step?: number) => {
    setNodes((current) => {
      const entry = current.find((candidate) => candidate.id === id);
      if (!entry || (entry.data.sequencePlaying === playing && entry.data.sequenceStep === step)) return current;
      return current.map((candidate) => candidate.id === id
        ? { ...candidate, data: { ...candidate.data, sequencePlaying: playing || undefined, sequenceStep: step } }
        : candidate);
    });
  }, [setNodes]);

  const stopRackSequence = useCallback((id: string) => {
    const run = rackRuns.current.get(id);
    if (!run) return;
    rackRuns.current.delete(id);
    childRuns.current.delete(id);
    window.clearTimeout(run.timer);
    for (const timer of run.timers ?? []) window.clearTimeout(timer);
    for (const release of run.releases) { try { release(); } catch { /* voice gone */ } }
    for (const held of run.heldPads?.values() ?? []) { try { held.release(); } catch { /* voice gone */ } }
    for (const release of run.held ?? []) { try { release(); } catch { /* voice gone */ } }
    setSequenceState(id, false, undefined);
  }, [setSequenceState]);

  const playRackSequence = useCallback(async (id: string, owner?: string, sceneLaunch = false, startStep = 0) => {
    if (operationInProgress.current) return;
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.rack?.sequence) return;
    stopRackSequence(id);
    const run: StepRun = { step: Math.max(0, Math.round(startStep)), nextAt: performance.now(), releases: [], owner };
    rackRuns.current.set(id, run);
    try { await resumeAudioEngine(); } catch { stopRackSequence(id); setMessage("Could not start audio."); return; }
    if (rackRuns.current.get(id) !== run) return;
    const djSync = owner ? undefined : nodesRef.current.find((entry) => entry.id === id)?.data.rack?.sequence?.djSync;
    if (!djSync) masterBeatPhase();
    if (!sceneLaunch && djSync) await new Promise((resolve) => window.setTimeout(resolve, msUntilQuantizedLaunch(djSync.quantize)));
    if (rackRuns.current.get(id) !== run) return;
    run.nextAt = performance.now();
    const tick = () => {
      if (rackRuns.current.get(id) !== run) return;
      const current = nodesRef.current.find((entry) => entry.id === id);
      const sequence = current?.data.rack?.sequence;
      if (!current || !sequence) { stopRackSequence(id); return; }
      for (const release of run.releases) { try { release(); } catch { /* voice gone */ } }
      run.releases = [];
      const step = run.step % sequence.length;
      // Follow each pad's trigger mode: Trigger fires every on-step;
      // Gate/Loop hold across consecutive on-steps and release on the
      // first off-step (or if the mode changed under the hold). Each
      // pad loops at its own length, so on-pads come from the
      // absolute step, not the longest cycle.
      const rack = current.data.rack!;
      const bpm = masterBpmRef.current * (sequence.clockRate ?? 1);
      // Each pad's roll is its own pitch roll: roll pads sound
      // their notes at their pitch (C4 = pad as-is) for their
      // drawn length, pads without a roll keep sounding their
      // groove steps below — both loop at their own cycle length.
      if (sequence.roll?.length) {
        for (const note of sequence.roll.filter((entry) =>
          run.step % rackPadLength(sequence, rackRollNotePad(entry)) === entry.step)) {
          try {
            const release = withExternalNote(rackRollNotePitch(note), note.velocity ?? 1,
              triggerDrumPad({ ...current.data, id, rack },
                rackRollNotePad(note), note.velocity ?? 1, rackRollNotePitch(note)));
            if (!release) continue;
            run.held ??= [];
            run.held.push(release);
            run.timers ??= [];
            run.timers.push(scheduler.scheduleIn(
              note.length * stepSeconds(bpm) * 1000, () => {
                try { release(); } catch { /* voice gone */ }
                run.held = run.held?.filter((entry) => entry !== release);
              }));
          } catch { /* pad bank disposed */ }
        }
      }
      const onPads = new Set(rackPadsAtStep(sequence, run.step)
        .filter((pad) => !rackPadHasRoll(sequence, pad)));
      run.heldPads ??= new Map();
      for (const [key, held] of [...run.heldPads]) {
        const pad = Number(key);
        const mode = padTriggerMode(rack, rack.samples?.[pad] ?? rackSlice(rack, pad, current.data.sampleEnd));
        if (padStepAction(mode, true, onPads.has(pad)) !== "hold" || mode !== held.mode) {
          try { held.release(); } catch { /* voice gone */ }
          run.heldPads.delete(key);
        }
      }
      for (const pad of onPads) {
        if (run.heldPads.has(String(pad))) continue; // tied step: keep holding
        try {
          const release = withExternalNote(36 + pad, 1,
            triggerDrumPad({ ...current.data, id, rack }, pad, 1));
          if (release) {
            const mode = padTriggerMode(rack, rack.samples?.[pad] ?? rackSlice(rack, pad, current.data.sampleEnd));
            run.heldPads.set(String(pad), { release, mode });
          }
        } catch { /* pad bank disposed */ }
      }
      setSequenceState(id, true, step);
      // Absolute step count (192 = LCM of every step length) so
      // shorter pads keep looping inside longer ones.
      run.step = advanceSequencerStep(run.step);
      run.nextAt += stepSeconds(bpm) * 1000;
      const nextStep = run.step % sequence.length;
      const grooveOffset = (sequence.groove?.offsets[nextStep] ?? 0) * (sequence.groove?.amount ?? 0);
      const delay = timingStepDelayMs(sequence.timing, nextStep, grooveOffset, bpm);
      run.timer = scheduler.scheduleAt(run.nextAt + delay, tick);
    };
    tick();
  }, [setSequenceState, stopRackSequence]);

  const stopSequencer = useCallback((id: string) => {
    const run = sequencerRuns.current.get(id);
    if (run) {
      sequencerRuns.current.delete(id);
      childRuns.current.delete(id);
      window.clearTimeout(run.timer);
      for (const timer of run.timers ?? []) window.clearTimeout(timer);
      for (const release of [...run.releases, ...(run.held ?? [])]) { try { release(); } catch { /* voice gone */ } }
      for (const held of run.heldPads?.values() ?? []) { try { held.release(); } catch { /* voice gone */ } }
    }
    for (const [rackId, rackRun] of [...rackRuns.current]) {
      if (rackRun.owner === id) stopRackSequence(rackId);
    }
    setEffectOverrides(id, null); // effect rows hand the card back as saved
    clearRouteSendGates(id); // Send rows reopen their inputs
    if (run) setSequenceState(id, false, undefined);
  }, [setEffectOverrides, setSequenceState, stopRackSequence]);

  const randomizeCard = useCallback((id: string, mode: RandomizeMode = "card") => {
    if (operationInProgress.current) return;
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node) return;
    // Chain/Sequencer dice is structural: stop first, like other
    // structural edits, so timers don't carry into the new shape.
    if (node.data.pattern) stopPattern(id);
    if (node.data.sequencer || node.data.ownSequence) stopSequencer(id);
    // One editNodes call: the whole roll is a single undo step.
    editNodes(current => current.map(entry => entry.id === id
      ? { ...entry, data: { ...entry.data, ...randomizedCard(entry.data, Math.random, mode) } } : entry));
    setMessage(mode === "pads" ? `Shuffled pads on ${node.data.sourceName} — Ctrl+Z to undo.`
      : mode === "knobs" ? `Randomized knobs on ${node.data.sourceName} — Ctrl+Z to undo.`
      : `Randomized ${node.data.sourceName} — Ctrl+Z to undo.`);
  }, [editNodes, stopPattern, stopSequencer]);

  const clearCard = useCallback((id: string) => {
    if (operationInProgress.current) return;
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node || !canClearCard(node.data)) return;
    // Structural like randomize: stop first so timers/voices don't
    // carry into the cleared shape.
    if (node.data.sequencer || node.data.ownSequence) stopSequencer(id);
    if (node.data.rack?.sequence) stopRackSequence(id);
    // One editNodes call: the whole clear is a single undo step.
    editNodes(current => current.map(entry => entry.id === id
      ? { ...entry, data: { ...entry.data, ...clearedCard(entry.data) } } : entry));
    setMessage(`Cleared ${node.data.sourceName} — Ctrl+Z to undo.`);
  }, [editNodes, stopRackSequence, stopSequencer]);
  const midiEffectToggles = useRef(new Map<string, boolean>());
  const triggerSequencerTarget = useCallback((sequencerId: string, cardId: string, row?: SequencerRow, velocity = 1): (() => void) | undefined => {
    const target = nodesRef.current.find((node) => node.id === cardId);
    if (target?.data.effect && row?.effect) {
      // MIDI-triggered effect row: Gate/Lock apply while held, Toggle flips.
      const base = target.data.effect;
      const source = `${sequencerId}:midi:${cardId}`;
      if (row.effect.mode === "toggle") {
        const next = !(midiEffectToggles.current.get(source) ?? base.bypass);
        midiEffectToggles.current.set(source, next);
        setEffectOverrides(source, new Map([[cardId, { ...base, bypass: next }]]));
        return undefined;
      }
      if (row.effect.mode === "send") {
        const sources = row.effect.sendSourceId ? [row.effect.sendSourceId]
          : nodesRef.current.filter((entry) => entry.data.outputEffectIds?.includes(cardId))
            .map((entry) => entry.id);
        for (const sourceId of sources) setRouteSendGate(source, sourceId, cardId, 1);
        return () => { for (const sourceId of sources) setRouteSendGate(source, sourceId, cardId, null); };
      }
      const settings = row.effect.mode === "lock"
        ? applyEffectLock(base, row.effect.parameter ?? defaultEffectParameter(base),
            row.effect.locks?.find((lock) => lock !== null) ?? row.effect.lockValue ?? 75)
        : { ...base, bypass: false };
      setEffectOverrides(source, new Map([[cardId, settings]]));
      return () => setEffectOverrides(source, null);
    }
    if (target?.data.device) {
      const releases = target.data.device.noteInputs
        .map((id) => triggerSequencerTarget(sequencerId, id,
          row?.note !== undefined ? { ...row, cardId: id } : undefined, velocity))
        .filter((release): release is () => void => Boolean(release));
      return releases.length ? () => { for (const release of releases) release(); } : undefined;
    }
    if (isPlayableEffect(target?.data.effect?.type) && !row?.effect) {
      // Note row (steps or Roll): step rows play the card root,
      // roll rows pass their drawn pitch as row.note.
      const note = row?.note ?? (target.data.effect.type === "synth"
        || target.data.effect.type === "resonator" ? target.data.effect.rootNote
        : target.data.effect.type === "physical" ? target.data.effect.pitch : 60);
      if (target.data.effect.type === "synth") {
        setSynthHeldState((current) => new Map(current).set(cardId,
          [...new Set([...(current.get(cardId) ?? []), note])].slice(-16)));
        void resumeAudioEngine().then(() => synthNote(cardId, note, 0.9 * velocity, true)).catch(() => {});
        return withExternalNote(note, velocity, () => {
          setSynthHeldState((current) => new Map(current).set(cardId,
            (current.get(cardId) ?? []).filter((entry) => entry !== note)));
          synthNote(cardId, note, 0, false);
        });
      }
      if (target.data.effect.type === "crossSynth" || target.data.effect.type === "physical") {
        setEffectHeldState((current) => new Map(current).set(cardId,
          [...new Set([...(current.get(cardId) ?? []), note])].slice(-16)));
        void resumeAudioEngine().then(() => effectNote(cardId, note, 0.9 * velocity, true)).catch(() => {});
        return withExternalNote(note, velocity, () => {
          setEffectHeldState((current) => new Map(current).set(cardId,
            (current.get(cardId) ?? []).filter((entry) => entry !== note)));
          effectNote(cardId, note, 0, false);
        });
      }
      setResonatorHeldState((current) => {
        const next = [...new Set([...(current.get(cardId) ?? []), note])].slice(-8);
        setResonatorNotes(cardId, next);
        return new Map(current).set(cardId, next);
      });
      return withExternalNote(note, velocity, () => setResonatorHeldState((current) => {
        const next = (current.get(cardId) ?? []).filter((entry) => entry !== note);
        setResonatorNotes(cardId, next);
        return new Map(current).set(cardId, next);
      }));
    }
    // Whole-card row: a card with its own Sequence (or a Chain /
    // Sequencer) plays that sequence; a plain sample one-shots.
    if (cardId !== sequencerId && row?.note === undefined && row?.pad === undefined
      && (target?.data.pattern || target?.data.sequencer
        || target?.data.ownSequence?.rows.length)) {
      return triggerChild.current(sequencerId, cardId);
    }
    if (!target?.data.sourceId) return undefined;
    if (target.data.rack) {
      const pad = row?.pad ?? (row?.note !== undefined ? Math.max(0, row.note - 36) : undefined);
      if (pad !== undefined) {
        // A pad row's note is its roll pitch; a whole-rack note
        // names the pad itself and plays it as-is.
        const pitch = row?.pad !== undefined ? row.note ?? 60 : 60;
        try { return withExternalNote(row?.note ?? 36 + pad, velocity,
          triggerDrumPad({ ...target.data, id: cardId, rack: target.data.rack }, pad, velocity, pitch)); }
        catch { return undefined; }
      }
      if (target.data.rack.sequence) void playRackSequence(cardId, sequencerId);
      return undefined;
    }
    if (target.data.instrument) return triggerPatternEntry(sequencerId, cardId, true, row?.note, velocity);
    return triggerPatternEntry(sequencerId, cardId, true, row?.note, velocity,
      undefined, undefined, { mode: "sample" });
  }, [playRackSequence, setEffectOverrides, triggerPatternEntry, withExternalNote]);

  const playSequencer = useCallback(async (id: string, sceneLaunch = false, startStep = 0) => {
    if (operationInProgress.current || sequencerRuns.current.has(id)) return;
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!(node?.data.sequencer ?? node?.data.ownSequence)?.rows.length) return;
    const run: StepRun = { step: Math.max(0, Math.round(startStep)), nextAt: performance.now(), releases: [] };
    sequencerRuns.current.set(id, run);
    try { await resumeAudioEngine(); } catch { stopSequencer(id); setMessage("Could not start audio."); return; }
    if (sequencerRuns.current.get(id) !== run) return;
    const djSync = nodesRef.current.find((entry) => entry.id === id)?.data.sequencer?.djSync
      ?? nodesRef.current.find((entry) => entry.id === id)?.data.ownSequence?.djSync;
    if (!djSync) masterBeatPhase();
    if (!sceneLaunch && djSync) await new Promise((resolve) => window.setTimeout(resolve, msUntilQuantizedLaunch(djSync.quantize)));
    if (sequencerRuns.current.get(id) !== run) return;
    run.nextAt = performance.now();
    const tick = () => {
      if (sequencerRuns.current.get(id) !== run) return;
      const current = nodesRef.current.find((entry) => entry.id === id);
      const settings = current?.data.sequencer ?? current?.data.ownSequence;
      if (!settings) { stopSequencer(id); return; }
      for (const release of run.releases) { try { release(); } catch { /* voice gone */ } }
      run.releases = [];
      const step = run.step % settings.length;
      // Gate/Loop pad rows hold across consecutive on-steps: release a
      // held pad when its row's step turns off, mutes, or goes away.
      if (run.heldPads?.size) {
        for (const [key, held] of [...run.heldPads]) {
          const row = settings.rows[Number(key.split(":")[0])];
          const target = row ? nodesRef.current.find((entry) => entry.id === row.cardId) : undefined;
          const mode = row?.pad !== undefined && target?.data.rack
            ? padTriggerMode(target.data.rack,
              target.data.rack.samples?.[row.pad] ?? rackSlice(target.data.rack, row.pad, target.data.sampleEnd))
            : undefined;
          const rowStep = row ? run.step % sequencerRowLength(settings, row) : step;
          // Every gates whole cycles; Chance was rolled at the run's
          // first step and must not cut a tied pad mid-hold.
          const cycleOk = !row?.every
            || Math.floor(run.step / sequencerRowLength(settings, row)) % row.every === 0;
          const on = Boolean(row && sequencerRowAudible(settings, row) && cycleOk
            && !row.roll?.length && row.steps[rowStep]
            && !row.durations?.[rowStep]);
          if (!mode || mode !== held.mode || padStepAction(mode, true, on) !== "hold") {
            try { held.release(); } catch { /* voice gone */ }
            run.heldPads.delete(key);
          }
        }
      }
      const gridAt = run.nextAt;
      const bpm = masterBpmRef.current * (settings.clockRate ?? 1);
      const grooveOffset = (settings.groove?.offsets[step] ?? 0) * (settings.groove?.amount ?? 0);
      // Per-row feel: captured raw offset (or groove) scaled by
      // Tightness, odd 16ths swung. Rows fire at grid + their delay;
      // the tick itself is scheduled at the earliest row delay so
      // early-played notes can sound before the grid.
      const rowDelay = (row: SequencerRow) => timingStepDelayMs(settings.timing, run.step,
        row.offsets?.[run.step % sequencerRowLength(settings, row)] ?? grooveOffset, bpm);
      const overrides = new Map<string, EffectSettings>();
      const applyOverrides = () => setEffectOverrides(id, overrides);
      let overridesPending = false;
      settings.rows.forEach((row, rowIndex) => {
        // Each row loops at its own length (polymeter).
        const rowStep = run.step % sequencerRowLength(settings, row);
        if (!sequencerRowAudible(settings, row)) {
          if (row.effect?.mode === "send") {
            const sources = row.effect.sendSourceId ? [row.effect.sendSourceId]
              : nodesRef.current.filter((entry) => entry.data.outputEffectIds?.includes(row.cardId))
                .map((entry) => entry.id);
            for (const sourceId of sources) setRouteSendGate(id, sourceId, row.cardId, null);
          }
          return;
        }
        const fire = () => {
          if (sequencerRuns.current.get(id) !== run) return;
          const sounds = sequencerRowStepSounds(row, run.step, sequencerRowLength(settings, row));
          if (!row.effect) {
            if (!sounds) return;
            // Steps and roll are one pattern: notes starting on this
            // step sound at their pitch for their drawn length.
            if (row.roll?.length) {
              for (const note of row.roll.filter((entry) => entry.step === rowStep)) {
                // Pad rows are pitch rolls for that pad (C4 = as-is);
                // whole-rack rows store pad columns as MIDI 36 + pad.
                const rackTarget = nodesRef.current.find((entry) => entry.id === row.cardId)?.data.rack;
                const release = triggerSequencerTarget(id, row.cardId,
                  rackTarget ? { ...row,
                      pad: note.pad ?? row.pad ?? Math.max(0, note.midi - 36),
                      note: note.pad !== undefined || row.pad !== undefined
                        ? (note.pad === undefined && note.midi === 36 + (row.pad ?? -1) ? 60 : note.midi)
                        : undefined }
                    : { ...row, note: note.midi, pad: undefined }, note.velocity ?? 1);
                if (!release) continue;
                run.held ??= [];
                run.held.push(release);
                run.timers ??= [];
                run.timers.push(scheduler.scheduleIn(note.length * stepSeconds(bpm) * 1000, () => {
                  try { release(); } catch { /* voice gone */ }
                  run.held = run.held?.filter((entry) => entry !== release);
                }));
              }
              return;
            }
            if (!row.steps[rowStep]) return;
            const duration = row.durations?.[rowStep];
            // Pad rows follow the pad's trigger mode: Gate/Loop tie
            // across consecutive on-steps instead of retriggering
            // (a captured duration keeps its own explicit length).
            const padTarget = row.pad !== undefined && !duration
              ? nodesRef.current.find((entry) => entry.id === row.cardId) : undefined;
            if (padTarget?.data.rack && row.pad !== undefined) {
              const mode = padTriggerMode(padTarget.data.rack,
                padTarget.data.rack.samples?.[row.pad]
                ?? rackSlice(padTarget.data.rack, row.pad, padTarget.data.sampleEnd));
              if (mode !== "trigger") {
                const key = `${rowIndex}:${row.cardId}:${row.pad}`;
                run.heldPads ??= new Map();
                if (run.heldPads.has(key)) return; // tied step: keep holding
                const release = triggerSequencerTarget(id, row.cardId, row,
                  row.velocities?.[rowStep] ?? 1);
                if (release) run.heldPads.set(key, { release, mode });
                return;
              }
            }
            const release = triggerSequencerTarget(id, row.cardId, row,
              row.velocities?.[rowStep] ?? 1);
            if (!release) return;
            // Per-step Gate cuts the voice at that % of the step;
            // a captured duration keeps its length unless Gate is
            // shorter. No gate/duration: release at the next tick.
            const gate = row.gates?.[rowStep];
            const heldSeconds = Math.min(
              duration ? duration * 60 / bpm : Number.POSITIVE_INFINITY,
              gate ? stepSeconds(bpm) * gate / 100 : Number.POSITIVE_INFINITY);
            if (Number.isFinite(heldSeconds)) {
              run.held ??= [];
              run.held.push(release);
              run.timers ??= [];
              run.timers.push(scheduler.scheduleIn(heldSeconds * 1000, () => {
                try { release(); } catch { /* voice gone */ }
                run.held = run.held?.filter((entry) => entry !== release);
              }));
            } else run.releases.push(release);
            return;
          }
          const base = nodesRef.current.find((entry) => entry.id === row.cardId)?.data.effect;
          if (!base) return;
          if (row.effect.mode === "send") {
            // Send gate: only the chosen input (or every input) feeds
            // the effect on on-steps; closing it never bypasses the
            // effect, so delay/reverb tails already inside ring on.
            const sources = row.effect.sendSourceId ? [row.effect.sendSourceId]
              : nodesRef.current.filter((entry) => entry.data.outputEffectIds?.includes(row.cardId))
                .map((entry) => entry.id);
            for (const sourceId of sources) {
              setRouteSendGate(id, sourceId, row.cardId, row.steps[rowStep] && sounds ? 1 : 0);
            }
            if (row.steps[rowStep] && sounds && base.bypass) {
              overrides.set(row.cardId, { ...base, bypass: false });
              applyOverrides();
            }
            return;
          }
          if (row.effect.mode === "gate") {
            overrides.set(row.cardId, { ...base, bypass: !(row.steps[rowStep] && sounds) });
          } else if (row.effect.mode === "toggle") {
            run.effectToggles ??= new Map();
            if (row.steps[rowStep] && sounds) {
              run.effectToggles.set(rowIndex, !(run.effectToggles.get(rowIndex) ?? base.bypass));
            }
            const bypass = run.effectToggles.get(rowIndex);
            if (bypass !== undefined) overrides.set(row.cardId, { ...base, bypass });
          } else if (row.steps[rowStep] && sounds) {
            overrides.set(row.cardId, applyEffectLock(base,
              row.effect.parameter ?? defaultEffectParameter(base),
              row.effect.locks?.[rowStep] ?? row.effect.lockValue ?? 75));
          }
          applyOverrides();
        };
        const wait = gridAt + rowDelay(row) - performance.now();
        if (wait <= 1) fire();
        else {
          overridesPending = overridesPending || Boolean(row.effect);
          run.timers ??= [];
          run.timers.push(scheduler.scheduleIn(wait, fire));
        }
      });
      if (!overridesPending) applyOverrides();
      setSequenceState(id, true, step);
      // Absolute counter (LCM wrap): shorter rows keep looping inside
      // longer ones without a phase jump at the longest row's wrap.
      run.step = advanceSequencerStep(run.step);
      run.nextAt += stepSeconds(bpm) * 1000;
      const nextStep = run.step % settings.length;
      const nextGroove = (settings.groove?.offsets[nextStep] ?? 0) * (settings.groove?.amount ?? 0);
      const delays = settings.rows.filter((row) => sequencerRowAudible(settings, row)).map((row) =>
        timingStepDelayMs(settings.timing, run.step,
          row.offsets?.[run.step % sequencerRowLength(settings, row)] ?? nextGroove, bpm));
      const delay = delays.length ? Math.min(...delays) : 0;
      run.timer = scheduler.scheduleAt(run.nextAt + delay, tick);
    };
    tick();
  }, [setEffectOverrides, setSequenceState, stopSequencer, triggerSequencerTarget]);

  const updateSequencer = useCallback((id: string, settings: SequencerSettings) => {
    if (operationInProgress.current) return;
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.sequencer && !node?.data.sourceId) return;
    const eligible = new Set(nodesRef.current
      .filter((entry) => entry.data.effect || entry.data.device || entry.data.pattern
        || entry.data.sequencer || entry.data.sourceId)
      .map((entry) => entry.id));
    const known = new Set(nodesRef.current.map((entry) => entry.id));
    const normalized = normalizeSequencerSettings(settings);
    const next = { ...normalized, rows: normalized.rows.filter((row) =>
      eligible.has(row.cardId) || !known.has(row.cardId)) };
    if (JSON.stringify(next) === JSON.stringify(node.data.sequencer ?? node.data.ownSequence)) return;
    // Muting/removing a rack row silences its groove now, unless a
    // duplicate unmuted row for the same card still drives it.
    for (const row of next.rows) {
      if (!sequencerRowAudible(next, row)
        && !next.rows.some((entry) => entry.cardId === row.cardId && sequencerRowAudible(next, entry))
        && rackRuns.current.get(row.cardId)?.owner === id) stopRackSequence(row.cardId);
    }
    for (const row of (node.data.sequencer ?? node.data.ownSequence)?.rows ?? []) {
      if (!next.rows.some((entry) => entry.cardId === row.cardId)
        && rackRuns.current.get(row.cardId)?.owner === id) stopRackSequence(row.cardId);
    }
    // Any effect-row edit hands effects/inputs back now; the next
    // tick reapplies whatever rows remain. (Removing a Send row or
    // switching its mode/source used to leave the old route gated
    // closed until the Sequencer stopped.)
    if ((node.data.sequencer ?? node.data.ownSequence)?.rows.some((row) => row.effect)
      || next.rows.some((row) => row.effect)) {
      setEffectOverrides(id, null);
      clearRouteSendGates(id);
    }
    editNodes((current) => current.map((entry) => entry.id === id
      ? { ...entry, data: entry.data.sequencer
        ? { ...entry.data, sequencer: next } : { ...entry.data, ownSequence: next } } : entry));
  }, [editNodes, setEffectOverrides, stopRackSequence]);

  // DJ nudge/bend for timer-driven cards: shift the next tick phase.
  const djNudge = useCallback((id: string, direction: -1 | 1) => {
    const shift = direction * 25;
    patternRuns.current.get(id)?.columns.forEach((column) => { column.nextAt += shift; });
    const seq = sequencerRuns.current.get(id); if (seq) seq.nextAt += shift;
    const rack = rackRuns.current.get(id); if (rack) rack.nextAt += shift;
  }, []);
  const djBend = useCallback((id: string, factor: number) => {
    if (factor === 1) return;
    djNudge(id, factor > 1 ? -1 : 1);
  }, [djNudge]);

  useEffect(() => () => {
    for (const run of patternRuns.current.values()) {
      for (const column of run.columns) {
        window.clearTimeout(column.timer);
        column.release?.();
      }
    }
    patternRuns.current.clear();
    patternOwned.current.clear();
    for (const run of [...rackRuns.current.values(), ...sequencerRuns.current.values()]) {
      window.clearTimeout(run.timer);
      for (const release of run.releases) { try { release(); } catch { /* voice gone */ } }
    }
    rackRuns.current.clear();
    sequencerRuns.current.clear();
  }, []);

  const updateSettings = useCallback((id: string, settings: Partial<PlaybackSettings>) => {
    const current = nodesRef.current.find((node) => node.id === id)?.data;
    if (!current) return;
    const changes = changedPlayback(current, { ...current, ...settings });
    if (!Object.keys(changes).length) return;
    if (changes.loop === false) cancelMidiLearning(id);
    if (Object.keys(changes).some((key) => key !== "volumeDb")) cancelOverdub(id);
    updateSoundThingSettings(id, changes);
    if (changes.volumeDb !== undefined) stopDrumRack(id);
    editNodes((nodes) => nodes.map((node) =>
      node.id === id ? { ...node, data: { ...node.data, ...changes } } : node,
    ));
  }, [cancelMidiLearning, cancelOverdub, editNodes]);

  const updateTempo = useCallback((id: string, tempo: SampleTempo | undefined) => {
    const current = nodesRef.current.find((node) => node.id === id)?.data;
    if (!current) return;
    const sameClock = sameTempoClock(current.tempo, tempo);
    // Seeding a free tempo (first BPM/Beat Offset turn on a card without
    // one, 0.139) or removing it again is not an audible clock change:
    // the loop was already playing free at its playback rate, so keep it
    // playing instead of stopping it like a SYNC on/off transition.
    const ratioChanged = Boolean(current.tempo?.linkReferenceId)
      && current.tempo?.linkReferenceId === tempo?.linkReferenceId
      && (current.tempo?.linkRatio ?? 1) !== (tempo?.linkRatio ?? 1);
    const changedPlacement = changedBeatPlacement(current.tempo, tempo);
    const changedLink = current.tempo?.linkReferenceId !== tempo?.linkReferenceId;
    // Live SYNC: toggling sync, quantize, or original BPM on a playing
    // loop hands off in place (transitionLoopSync) instead of stopping
    // the card; a paused loop keeps its resume point.
    const liveLoop = Boolean(current.loop && (current.playing || current.paused) && !changedLink);
    const keepsPlaying = sameClock || ratioChanged || liveLoop
      || (!current.tempo && tempo?.sync === "off")
      || (current.tempo?.sync === "off" && !tempo);
    if (sameClock && !changedPlacement && !changedLink) return;
    cancelOverdub(id);
    let transitionRate: number | undefined;
    if (keepsPlaying && tempo && changedPlacement && !changedLink && sameClock) updateSoundThingBeatTiming(id, current, current.tempo, tempo);
    else if (liveLoop && current.playing) transitionRate = transitionLoopSync(id, current, tempo);
    if (!keepsPlaying) stopSoundThing(id);
    const playbackRate = transitionRate
      ?? (changedLink && !tempo?.linkReferenceId ? getFreeLoopPlaybackRate(id) ?? current.playbackRate : current.playbackRate);
    editNodes((current) => current.map((node) => node.id === id
      ? { ...node, data: { ...node.data, tempo, playbackRate, ...(!keepsPlaying && { playing: false, paused: false }) } } : node));
  }, [cancelOverdub, editNodes]);


  // DJ decks: deck tempo drives member loops (BPM knob = playback
  // rate against each loop's original BPM; Sync = repitch to master;
  // Key lock = Stretch). Nudge bends loops and timer cards alike.
  const applyDeckTempo = useCallback((faderId: string, side: "a" | "b", deck: DeckSettings) => {
    const fader = nodesRef.current.find((node) => node.id === faderId)?.data.crossfader;
    if (!fader) return;
    const bpm = deck.sync ? masterBpmRef.current : deck.bpm ?? masterBpmRef.current;
    for (const memberId of fader[side]) {
      const member = nodesRef.current.find((node) => node.id === memberId)?.data;
      if (!member?.sourceId) continue;
      if (member.rack) {
        // Overall rack BPM: deck tempo drives every pad, Key lock = Stretch.
        const rack = { ...member.rack,
          playbackBpm: Math.abs(bpm - member.rack.bpm) < 0.001 ? undefined : bpm,
          stretch: Boolean(deck.keyLock) || undefined };
        updateDrumRackMix({ ...member, id: memberId, rack });
        editNodes((current) => current.map((node) => node.id === memberId
          ? { ...node, data: { ...node.data, rack } } : node));
        continue;
      }
      if (!member.loop) continue;
      const original = member.tempo?.originalBpm
        ?? deriveLoopTempo(member.sampleEnd - member.sampleStart, masterBpmRef.current)?.originalBpm
        ?? masterBpmRef.current;
      updateTempo(memberId, { originalBpm: original, sync: deck.sync ? "repitch" : "off",
        quantize: member.tempo?.quantize === "beat" ? "beat" : "bar",
        beatOrigin: member.tempo?.beatOrigin, offsetBeats: member.tempo?.offsetBeats });
      updateSettings(memberId, { playbackRate: Math.max(minPlaybackRate,
        Math.min(maxPlaybackRate, bpm / original)) });
      changeCard(memberId, { stretch: Boolean(deck.keyLock) || undefined });
    }
  }, [changeCard, editNodes, updateSettings, updateTempo]);
  const deckNudge = useCallback((faderId: string, side: "a" | "b", factor: number) => {
    const fader = nodesRef.current.find((node) => node.id === faderId)?.data.crossfader;
    if (!fader) return;
    for (const memberId of fader[side]) {
      setLoopBend(memberId, factor);
      djBend(memberId, factor);
    }
  }, [djBend]);

  const alignBeats = useCallback((targetId: string, referenceId: string) => {
    if (operationInProgress.current || targetId === referenceId) return;
    const target = nodesRef.current.find((node) => node.id === targetId)?.data;
    const reference = nodesRef.current.find((node) => node.id === referenceId)?.data;
    const targetTempo = target && runningLoopTempo(target);
    const referenceTempo = reference && runningLoopTempo(reference);
    if (!target || !reference || !targetTempo || !referenceTempo) {
      setMessage("Start both loops to align their beats.");
      return;
    }
    const bpm = masterBpmRef.current;
    if (!playbackBpmsMatch(loopPlaybackBpm(target, targetTempo, bpm), loopPlaybackBpm(reference, referenceTempo, bpm))) {
      setMessage("Match playback BPM first.");
      return;
    }
    const offset = readBeatAlignment(targetId, targetTempo, referenceId, referenceTempo);
    if (offset === undefined) {
      setMessage("Wait for both loops to start, then align their beats.");
      return;
    }
    updateTempo(targetId, { ...targetTempo, offsetBeats: offset || undefined });
    setMessage("");
  }, [updateTempo]);

  const linkTempo = useCallback((targetId: string, referenceId: string) => {
    if (operationInProgress.current) return;
    const link = proposedSyncLink(nodesRef.current, targetId, referenceId, masterBpmRef.current);
    if (!link) return;
    const { tempo, rate } = link;
    if (rate < minPlaybackRate || rate > maxPlaybackRate) {
      setMessage("The reference BPM is outside this loop's speed range.");
      return;
    }
    updateTempo(targetId, { ...tempo, linkReferenceId: referenceId, offsetBeats: undefined });
    setMessage("");
  }, [updateTempo]);

  const unlinkTempo = useCallback((id: string) => {
    const tempo = nodesRef.current.find((node) => node.id === id)?.data.tempo;
    if (tempo?.linkReferenceId) updateTempo(id, { ...tempo, linkReferenceId: undefined, linkRatio: undefined });
  }, [updateTempo]);

  // Playback event wires fire here. Actions run directly (no undo
  // entry per loop, no toast spam); bypass/randomize write node data
  // the same way playing flags do.
  const runEventAction = useCallback((link: EventLink) => {
    const target = nodesRef.current.find(({ id }) => id === link.targetId);
    if (!target) return;
    const { data } = target;
    if (link.action === "randomize") {
      if (data.pattern) stopPattern(link.targetId);
      if (data.sequencer || data.ownSequence) stopSequencer(link.targetId);
      setNodes((current) => current.map((node) => node.id === link.targetId
        ? { ...node, data: { ...node.data, ...randomizedCard(node.data, Math.random, "card") } } : node));
      return;
    }
    if (link.action === "bypass") {
      setNodes((current) => current.map((node) => {
        if (node.id !== link.targetId) return node;
        if (node.data.effect) return { ...node, data: { ...node.data,
          effect: { ...node.data.effect, bypass: !node.data.effect.bypass } as EffectSettings } };
        if (node.data.modulator) return { ...node, data: { ...node.data,
          modulator: { ...node.data.modulator, bypass: !node.data.modulator.bypass } } };
        return node;
      }));
      return;
    }
    if (link.action === "advance" && data.pattern) {
      const run = patternRuns.current.get(link.targetId);
      if (!run) { void playPattern(link.targetId); return; }
      // Wait-for-cue Chains: an advance event is the pedal cue to exit.
      if (data.pattern.cue) { cuePatternExit(link.targetId); return; }
      // Chain advance: every lane (or just the target lane) jumps
      // to its next segment now.
      for (const [lane, column] of run.columns.entries()) {
        if (link.targetLane !== undefined && lane !== link.targetLane) continue;
        window.clearTimeout(column.timer);
        column.nextAt = performance.now();
        column.step?.();
      }
      return;
    }
    const playing = data.pattern || data.sequencer || data.ownSequence ? data.playing || data.sequencePlaying : data.playing;
    const shouldPlay = link.action === "play" || (link.action === "toggle" && !playing);
    if (data.pattern) { if (shouldPlay) void playPattern(link.targetId); else stopPattern(link.targetId); }
    else if (data.sequencer || data.ownSequence) { if (shouldPlay) void playSequencer(link.targetId); else stopSequencer(link.targetId); }
    else if (data.rack) {
      if (shouldPlay) void playRackSequence(link.targetId);
      else { stopRackSequence(link.targetId); stop(link.targetId); }
    } else if (data.sourceId) {
      if (shouldPlay) void play(link.targetId, data.sourceId, data, data.tempo);
      else stop(link.targetId);
    }
  }, [cuePatternExit, play, playPattern, playRackSequence, playSequencer, setNodes, stop, stopPattern, stopRackSequence, stopSequencer]);
  fireChainEventRef.current = (id, trigger, lane) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    for (const entry of node?.data.eventOutputs ?? []) {
      if (entry.trigger !== trigger) continue;
      if (node?.data.bypassedWires?.includes(`event:${entry.targetId}`)) continue;
      // Lane finished fires lane links; whole finished fires whole
      // links. Wrap/cue-exit: a whole link fires on any lane.
      if (trigger === "finished"
        ? entry.sourceLane !== lane
        : entry.sourceLane !== undefined && entry.sourceLane !== lane) continue;
      const key = `${id}|${eventLinkKey({ sourceId: id, ...entry })}`;
      const count = (chainEventCounts.current.get(key) ?? 0) + 1;
      chainEventCounts.current.set(key, count);
      if (entry.every && count % entry.every !== 0) continue;
      runEventAction({ sourceId: id, ...entry });
    }
  };
  const eventPhases = useRef(new Map<string, number>());
  const eventLoopCounts = useRef(new Map<string, number>());
  const eventLevels = useRef(new Map<string, number>());
  useEffect(() => {
    const timer = window.setInterval(() => {
      for (const node of nodesRef.current) {
        const outputs = node.data.eventOutputs;
        if (!outputs?.length || !node.data.sourceId || node.data.rack) continue;
        if (!node.data.playing || node.data.paused || !node.data.loop) {
          eventPhases.current.delete(node.id);
          eventLoopCounts.current.delete(node.id);
          eventLevels.current.delete(node.id);
          continue;
        }
        const position = getSoundThingPlayhead(node.id);
        const { sampleStart, sampleEnd } = node.data;
        if (position === null || !(sampleEnd > sampleStart)) continue;
        const phase = Math.max(0, Math.min(1, (position - sampleStart) / (sampleEnd - sampleStart)));
        const previous = eventPhases.current.get(node.id);
        eventPhases.current.set(node.id, phase);
        if (previous === undefined) continue;
        const wrapped = previous > 0.8 && phase < 0.2;
        if (wrapped) eventLoopCounts.current.set(node.id,
          (eventLoopCounts.current.get(node.id) ?? 0) + 1);
        const loops = eventLoopCounts.current.get(node.id) ?? 0;
        const crossed = (at: number) => previous < at && phase >= at && phase - previous < 0.25;
        // Level trigger: rising edge through the threshold, with
        // hysteresis so a hovering level does not machine-gun.
        let level = 0;
        let previousLevel = 0;
        if (outputs.some((entry) => entry.trigger === "level")) {
          level = readCardLevel(node.id);
          previousLevel = eventLevels.current.get(node.id) ?? 0;
          eventLevels.current.set(node.id, level);
        }
        for (const entry of outputs.filter((entry) => !node.data.bypassedWires?.includes(`event:${entry.targetId}`))) {
          const every = entry.every ?? 1;
          // every-N: loop/marker/halfway fire on the Nth loop's pass;
          // level fires whenever, gated to Nth-loop windows.
          const inWindow = every <= 1 || (loops + 1) % every === 0;
          const fired = entry.trigger === "loop" ? wrapped && (every <= 1 || loops % every === 0)
            : entry.trigger === "halfway" ? crossed(0.5) && inWindow
            : entry.trigger === "marker" ? crossed(entry.marker ?? 0.25) && inWindow
            : previousLevel < (entry.threshold ?? 0.5) * 0.8
              && level >= (entry.threshold ?? 0.5) && inWindow;
          if (fired) runEventAction({ sourceId: node.id, ...entry });
        }
      }
    }, 33);
    return () => window.clearInterval(timer);
  }, [runEventAction]);

  const expandWireSource = useCallback((id: string, kind: string): string[] => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.device) return [id];
    if (kind === "audio") return node.data.device.audioOutputs;
    if (kind === "note") return node.data.device.noteOutputs;
    if (kind === "modulation") return node.data.device.modulationOutputs;
    return [];
  }, []);
  const expandWireTarget = useCallback((id: string, kind: string): string[] => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.device) return [id];
    if (kind === "audio") return node.data.device.audioInputs;
    if (kind === "note") return node.data.device.noteInputs;
    if (kind === "modulation") {
      // Modulation into a device drives every macro's targets.
      return [...new Set(node.data.device.macros.flatMap((macro) =>
        macro.targets.map((target) => target.targetId)))];
    }
    return [];
  }, []);
  const validConnection = useCallback(({ source, target, sourceHandle, targetHandle }: Connection | Edge) => {
    const kind = sourceHandle?.replace(/-out$/, "") ?? "";
    if (sourceHandle === "audio-out" && targetHandle === "audio-in") {
      return expandWireSource(source, kind).some((sourceId) =>
        expandWireTarget(target, kind).some((targetId) => validOutput(sourceId, targetId)));
    }
    if (sourceHandle === "control-out" && targetHandle === "control-in") return validControl(target, source);
    if (sourceHandle === "modulation-out" && targetHandle === "modulation-in") {
      return expandWireSource(source, kind).some((sourceId) =>
        expandWireTarget(target, kind).some((targetId) => availableParameters(sourceId, targetId).length > 0));
    }
    if (sourceHandle === "note-out" && targetHandle === "note-in") {
      return expandWireSource(source, kind).some((sourceId) =>
        expandWireTarget(target, kind).some((targetId) => validNoteLink(sourceId, targetId)));
    }
    if (sourceHandle === "event-out" && targetHandle === "event-in") {
      const actions = eventActionsFor(target);
      const sourceIsChain = Boolean(nodesRef.current.find((node) => node.id === source)?.data.pattern);
      return actions.length > 0 && actions.some((action) =>
        validEventLink({ sourceId: source, targetId: target,
          trigger: sourceIsChain ? "chainWrap" : "loop", action }));
    }
    if (sourceHandle === "sync-out" && targetHandle === "sync-in") {
      const link = proposedSyncLink(nodesRef.current, target, source, masterBpmRef.current);
      return Boolean(link && link.rate >= minPlaybackRate && link.rate <= maxPlaybackRate);
    }
    return false;
  }, [availableParameters, eventActionsFor, expandWireSource, expandWireTarget, validControl, validEventLink, validNoteLink, validOutput]);
  const connectWire = useCallback((wire: Connection) => {
    if (!validConnection(wire)) return;
    const kind = wire.sourceHandle?.replace(/-out$/, "") ?? "";
    if (wire.sourceHandle === "control-out") { setControlSource(wire.target, wire.source); return; }
    if (wire.sourceHandle === "event-out") {
      const actions = eventActionsFor(wire.target);
      const action = actions.includes("toggle") ? "toggle" : "bypass";
      const sourceIsChain = Boolean(nodesRef.current.find((node) => node.id === wire.source)?.data.pattern);
      addEventLink({ sourceId: wire.source, targetId: wire.target,
        trigger: sourceIsChain ? "chainWrap" : "loop", action });
      return;
    }
    if (wire.sourceHandle === "sync-out") { linkTempo(wire.target, wire.source); return; }
    const sources = expandWireSource(wire.source, kind);
    const targets = expandWireTarget(wire.target, kind);
    if (wire.sourceHandle === "modulation-out") {
      const deviceTarget = nodesRef.current.find((node) => node.id === wire.target)?.data.device;
      const macroTargets = deviceTarget?.macros.flatMap((macro) => macro.targets) ?? [];
      const additions = new Map<string, ModulationTarget[]>();
      for (const sourceId of sources) {
        for (const targetId of targets) {
          const parameters = availableParameters(sourceId, targetId);
          if (!parameters.length) continue;
          const wanted = deviceTarget
            ? macroTargets.filter((entry) => entry.targetId === targetId
                && parameters.includes(entry.parameter as ParameterId))
                .map((entry) => entry.parameter as ParameterId)
            : [parameters[0]];
          for (const parameter of wanted) {
            additions.set(sourceId, [...(additions.get(sourceId) ?? []), { targetId, parameter }]);
          }
        }
      }
      if (!additions.size) return;
      // A single plain mapping keeps the parameter picker flow.
      if (!deviceTarget && sources.length === 1 && targets.length === 1
        && !nodesRef.current.find((node) => node.id === wire.source)?.data.device) {
        const parameters = availableParameters(wire.source, wire.target);
        if (parameters.length === 1) mapParameter(wire.source, { targetId: wire.target, parameter: parameters[0] });
        else setPendingMapping({ sourceId: wire.source, targetId: wire.target });
        return;
      }
      editNodes((current) => current.map((node) => additions.has(node.id)
        ? { ...node, data: { ...node.data,
            modulationTargets: [...(node.data.modulationTargets ?? []), ...additions.get(node.id)!] } }
        : node));
      return;
    }
    if (wire.sourceHandle === "note-out") {
      const pairs = sources.flatMap((sourceId) => targets
        .filter((targetId) => validNoteLink(sourceId, targetId))
        .map((targetId) => ({ sourceId, targetId })));
      editNodes((current) => current.map((node) => {
        const add = pairs.filter((pair) => pair.sourceId === node.id).map((pair) => pair.targetId);
        return add.length ? { ...node, data: { ...node.data,
          noteOutputIds: [...new Set([...(node.data.noteOutputIds ?? []), ...add])] } } : node;
      }));
      return;
    }
    // Audio: one edit for every exposed endpoint pair.
    const pairs = sources.flatMap((sourceId) => targets
      .filter((targetId) => validOutput(sourceId, targetId))
      .map((targetId) => ({ sourceId, targetId })));
    if (!pairs.length) return;
    const outputs = signalOutputs(canvasRouting(nodesRef.current));
    editNodes((current) => current.map((node) => {
      const add = pairs.filter((pair) => pair.sourceId === node.id).map((pair) => pair.targetId);
      if (!add.length) return node;
      const closesCycle = add.some((targetId) => !canConnectSignal(outputs, node.id, targetId));
      return { ...node, data: { ...node.data,
        outputEffectIds: [...new Set([...(node.data.outputEffectIds ?? []), ...add])],
        masterOutput: closesCycle ? true : node.data.masterOutput } };
    }));
  }, [addEventLink, availableParameters, editNodes, eventActionsFor, expandWireSource, expandWireTarget, linkTempo, mapParameter,
    setControlSource, validConnection, validNoteLink, validOutput]);

  // Dropping a dragged wire anywhere on a card body connects it to that
  // card's matching port — no need to land exactly on the port ring.
  // Works for every wire kind, in either drag direction (from an output
  // onto the receiving card, or from an input onto the sending card).
  const wireDropConnection = useCallback((fromNodeId: string, fromHandleId: string,
    handleType: "source" | "target", overNodeId: string): Connection | null => {
    const kind = fromHandleId.replace(/-(?:in|out)$/, "");
    if (!["audio", "control", "modulation", "note", "sync", "event"].includes(kind)) return null;
    const wire: Connection = handleType === "source"
      ? { source: fromNodeId, target: overNodeId, sourceHandle: `${kind}-out`, targetHandle: `${kind}-in` }
      : { source: overNodeId, target: fromNodeId, sourceHandle: `${kind}-out`, targetHandle: `${kind}-in` };
    return validConnection(wire) ? wire : null;
  }, [validConnection]);
  const handleIdAtPoint = useCallback((x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest("[data-handleid]")?.getAttribute("data-handleid") ?? null, []);
  // One connection decision for hover highlight, release, and commit
  // (Bespoke-style common compatibility check): scan every card under
  // the point top-to-bottom and take the first that accepts this wire
  // kind. Two wide cards can overlap at fit zoom, so the topmost card
  // at the release point may be the source itself while the intended
  // target sits underneath — elementFromPoint alone lost that drop
  // (note-wire body drop, CI #473/#475). An exact port of a different
  // kind still wins: dropping on it stays invalid, never rerouted.
  const connectionDecisionAt = useCallback((drag: NonNullable<typeof wireDragRef.current>, x: number, y: number) => {
    const overHandle = handleIdAtPoint(x, y);
    const matching = `${drag.handleId.replace(/-(?:in|out)$/, "")}-${drag.handleType === "source" ? "in" : "out"}`;
    if (overHandle && overHandle !== matching) return null;
    const seen = new Set<string>();
    for (const element of document.elementsFromPoint(x, y)) {
      const id = element.closest(".react-flow__node")?.getAttribute("data-id");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const wire = wireDropConnection(drag.nodeId, drag.handleId, drag.handleType, id);
      if (wire) return { overId: id, wire };
    }
    return null;
  }, [handleIdAtPoint, wireDropConnection]);
  const trackWireDrag = useCallback((x: number, y: number) => {
    // Read/update the ref synchronously instead of inside a setState
    // updater: release must see the last highlighted card even if
    // React has not rendered the final pointermove yet (slow runner).
    const current = wireDragRef.current;
    if (!current) return;
    const decision = connectionDecisionAt(current, x, y);
    const overId = decision?.overId ?? null;
    if (overId === current.overId) return;
    wireDragRef.current = { ...current, overId, wire: decision?.wire ?? null };
    setWireDrag(wireDragRef.current);
  }, [connectionDecisionAt]);

  // One removal path for every wire kind: the x on a hovered/selected
  // wire, the port menu, Delete key, and drag-off all land here.
  const removeWire = useCallback((wire: Edge) => {
    const underlying = (wire.data as { underlying?: { source: string; target: string }[] } | undefined)?.underlying
      ?? [{ source: wire.source, target: wire.target }];
    if (wire.sourceHandle === "audio-out") {
      editNodes((current) => current.map((node) => {
        const remove = new Set(underlying.filter((pair) => pair.source === node.id).map((pair) => pair.target));
        if (!remove.size) return node;
        const outputEffectIds = (node.data.outputEffectIds ?? []).filter((id) => !remove.has(id));
        return { ...node, data: { ...node.data,
          outputEffectIds: outputEffectIds.length ? outputEffectIds : undefined,
          masterOutput: outputEffectIds.length ? node.data.masterOutput : undefined } };
      }));
    } else if (wire.sourceHandle === "control-out") setControlSource(wire.target, undefined);
    else if (wire.sourceHandle === "sync-out") unlinkTempo(underlying[0]?.target ?? wire.target);
    else if (wire.sourceHandle === "note-out") {
      editNodes((current) => current.map((node) => {
        const remove = new Set(underlying.filter((pair) => pair.source === node.id).map((pair) => pair.target));
        if (!remove.size) return node;
        const noteOutputIds = (node.data.noteOutputIds ?? []).filter((id) => !remove.has(id));
        return { ...node, data: { ...node.data,
          noteOutputIds: noteOutputIds.length ? noteOutputIds : undefined } };
      }));
    } else if (wire.sourceHandle === "event-out") {
      editNodes((current) => current.map((node) => {
        const remove = new Set(underlying.filter((pair) => pair.source === node.id).map((pair) => pair.target));
        if (!remove.size) return node;
        const eventOutputs = (node.data.eventOutputs ?? []).filter((entry) => !remove.has(entry.targetId));
        return { ...node, data: { ...node.data, eventOutputs: eventOutputs.length ? eventOutputs : undefined } };
      }));
    } else if (wire.sourceHandle === "modulation-out") {
      editNodes((current) => current.map((node) => {
        const remove = new Set(underlying.filter((pair) => pair.source === node.id).map((pair) => pair.target));
        return remove.size ? { ...node, data: { ...node.data,
          modulationTargets: node.data.modulationTargets?.filter((target) => !remove.has(target.targetId)) } } : node;
      }));
    }
    setSelectedWireId((current) => current === wire.id ? null : current);
    setWireHover((current) => current?.id === wire.id ? null : current);
    setPortMenu(null);
  }, [editNodes, setControlSource, unlinkTempo]);
  const removeWireById = useCallback((id: string) => {
    const wire = edges.find((edge) => edge.id === id);
    if (wire) removeWire(wire);
  }, [edges, removeWire]);
  // Right-click a wire → Bypass: the cable stays drawn (dashed) but
  // carries nothing; right-click again to enable. Stored on the
  // source card, saved in routing.bypassedWires (format 98).
  const toggleWireBypass = useCallback((wire: Edge) => {
    const kind = wire.sourceHandle?.replace(/-out$/, "") ?? "audio";
    const underlying = (wire.data as { underlying?: { source: string; target: string }[] } | undefined)?.underlying
      ?? [{ source: wire.source, target: wire.target }];
    const bypassed = Boolean((wire.data as { bypassed?: boolean } | undefined)?.bypassed);
    editNodes((current) => current.map((node) => {
      const targets = underlying.filter((pair) => pair.source === node.id).map((pair) => `${kind}:${pair.target}`);
      if (!targets.length) return node;
      const next = bypassed
        ? (node.data.bypassedWires ?? []).filter((entry) => !targets.includes(entry))
        : [...new Set([...(node.data.bypassedWires ?? []), ...targets])];
      return { ...node, data: { ...node.data, bypassedWires: next.length ? next : undefined } };
    }));
    setMessage(bypassed ? "Wire enabled." : "Wire bypassed — right-click it to enable.");
  }, [editNodes]);

  // Temporary multi-knob hold: hold H (or the transport Hold knobs
  // button) and every bookmarked knob jumps to its first bookmark;
  // release and they all return. No undo entry — it is a performance
  // gesture, not an edit. Bookmark keys that are parameter ids apply
  // through the same position mapping as Morph/MIDI.
  const knobHold = useRef<Map<string, SoundThingData> | null>(null);
  const [knobHolding, setKnobHolding] = useState(false);
  const startKnobHold = useCallback(() => {
    if (knobHold.current) return;
    const saved = new Map<string, SoundThingData>();
    let moved = 0;
    const next = nodesRef.current.map((node) => {
      const bookmarks = node.data.bookmarks;
      if (!bookmarks) return node;
      let data = node.data;
      for (const [key, positions] of Object.entries(bookmarks)) {
        if (!positions?.length || !(key in parameterRegistry)) continue;
        const parameter = key as ParameterId;
        if (!acceptsModulation(parameterTarget(node.data), parameter)
          && !(node.data.morph && (parameter === "morphX" || parameter === "morphY"))
          && !(node.data.device && /^macro[1-4]$/.test(parameter))) continue;
        data = applyParameterPositionToData(data, parameter, parameterPosition(parameter, positions[0]) * 100);
        moved++;
      }
      if (data === node.data) return node;
      saved.set(node.id, node.data);
      return { ...node, data };
    });
    if (!moved) { setMessage("No knob bookmarks yet — Alt-click a knob to bookmark it, then hold H."); return; }
    knobHold.current = saved;
    setKnobHolding(true);
    setNodes(next);
    setMessage(`Holding ${moved} bookmarked knob${moved === 1 ? "" : "s"} — release to return.`);
  }, [setNodes]);
  const endKnobHold = useCallback(() => {
    const saved = knobHold.current;
    if (!saved) return;
    knobHold.current = null;
    setKnobHolding(false);
    setNodes((current) => current.map((node) => {
      const data = saved.get(node.id);
      return data ? { ...node, data: { ...data, playing: node.data.playing, paused: node.data.paused } } : node;
    }));
  }, [setNodes]);
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() !== "h") return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      startKnobHold();
    };
    const up = (event: KeyboardEvent) => { if (event.key.toLowerCase() === "h") endKnobHold(); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", endKnobHold);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", endKnobHold); };
  }, [startKnobHold, endKnobHold]);

  // Mute is the stop-everything button: engaging it silences the final
  // output (masterLimiter) and stops everything — Chain runs stop,
  // held notes clear, players/loops stop (not pause), voices choke,
  // effect tails flush, metronome stops. Card playing flags reset so
  // UI matches silence. Unmuting only reopens the output.
  const stopAllSound = useCallback(() => {
    externalMidiRef.current.allOff();
    cancelScene();
    for (const id of [...notePlayerCleanups.current.keys()]) stopNotePlayer(id);
    stopHeldNoteFx();
    // A take finishing after Mute would save and start playing again;
    // same for tempo-audition clicks. Cancel both, and drop child
    // transport holds so a late release cannot restart a groove.
    cancelLoopCapture();
    stopTempoAudition();
    childRuns.current.clear();
    for (const id of [...patternRuns.current.keys()]) stopPattern(id);
    for (const id of [...sequencerRuns.current.keys()]) stopSequencer(id);
    for (const id of [...rackRuns.current.keys()]) stopRackSequence(id);
    patternOwned.current.clear();
    releaseAll();
    killLiveMonitors();
    stopAllAudioEngine();
    stopMetronome();
    setMetronome(false);
    setNodes((current) => current.map((node) => {
      const cleared = node.data.playing || node.data.paused || node.data.patternCells !== undefined
        ? { ...node, data: { ...node.data, playing: false, paused: false, patternCells: undefined, patternCue: undefined,
            sequencePlaying: undefined, sequenceStep: undefined } }
        : node;
      if (cleared.data.effect?.type === "liveInput" && cleared.data.effect.monitor)
        return { ...cleared, data: { ...cleared.data, effect: { ...cleared.data.effect, monitor: false } } };
      if (cleared.data.live?.monitor)
        return { ...cleared, data: { ...cleared.data, live: { ...cleared.data.live, monitor: false } } };
      return cleared;
    }));
    setMessage("Muted — all sound stopped.");
  }, [cancelLoopCapture, cancelScene, releaseAll, setNodes, stopNotePlayer, stopPattern, stopRackSequence, stopSequencer, stopTempoAudition]);
  const [masterMuted, setMasterMuted] = useState(() => emergencyMuteState().muted);
  const toggleMasterMute = useCallback(() => {
    setEmergencyMute(!emergencyMuteState().muted);
  }, []);
  useEffect(() => {
    let wasMuted = emergencyMuteState().muted;
    return subscribeEmergencyMute((state) => {
      setMasterMuted(state.muted);
      // Any path into mute — footer Mute, Ctrl/⌘+., Perform pad, or
      // the runaway-feedback auto-mute — stops all sound.
      if (state.muted && !wasMuted) stopAllSound();
      wasMuted = state.muted;
    });
  }, [stopAllSound]);

  // Bottom transport Play/Stop: start/stop every loop, Pattern,
  // Sequencer and rack groove (cards a Pattern/Sequencer drives are
  // left to that card). Stop is the gentle version of Mute — effect
  // tails and the metronome keep going.
  // A nested transport belongs to its parents only if they started it.
  // Several columns can hold it. A manual stop invalidates all old releases.
  triggerChild.current = (parent, id, startBar) => {
    const target = nodesRef.current.find(node => node.id === id)?.data;
    if (!target || blockedChildren(nodesRef.current.map(n => ({ id: n.id, pattern: n.data.pattern })), parent).has(id)) return;
    let hold = childRuns.current.get(id);
    if (!hold) {
      if (patternRuns.current.has(id) || sequencerRuns.current.has(id) || rackRuns.current.has(id)) return;
      const startStep = Math.max(0, ((startBar ?? 1) - 1) * 16);
      if (target.pattern?.columns.length) {
        let at = 0; let startCell = 0;
        const cells = target.pattern.columns[0]?.cells ?? [];
        for (let index = 0; index < cells.length; index++) {
          if (at >= (startBar ?? 1) * 4 - 4) { startCell = index; break; }
          at += cells[index].beats; startCell = index;
        }
        void playPattern(id, true, startBar && startBar > 1 ? startCell : undefined);
      }
      else if ((target.sequencer ?? target.ownSequence)?.rows.length) void playSequencer(id, true, startStep);
      else if (target.rack?.sequence) void playRackSequence(id, parent, true, startStep);
      else return;
      if (!patternRuns.current.has(id) && !sequencerRuns.current.has(id) && !rackRuns.current.has(id)) return;
      const stopChild = target.pattern ? stopPattern : target.sequencer || target.ownSequence ? stopSequencer : stopRackSequence;
      hold = { count: 0, stop: () => stopChild(id) };
      childRuns.current.set(id, hold);
    }
    const token = hold;
    token.count++;
    let released = false;
    return () => {
      if (released || childRuns.current.get(id) !== token) return;
      released = true;
      if (--token.count === 0) token.stop();
    };
  };

  const transportPlay = useCallback(() => {
    cancelScene();
    const current = nodesRef.current;
    const patternCards = new Set(current.flatMap((node) => node.data.pattern?.columns
      .flatMap((column) => column.cells.map((cell) => cell.cardId)) ?? []));
    const sequencerCards = new Set(current.flatMap((node) => node.data.sequencer?.rows.map((row) => row.cardId) ?? []));
    for (const node of current) {
      if (patternCards.has(node.id)) continue;
      if (node.data.pattern?.columns.length) void playPattern(node.id);
      else if (node.data.sequencer?.rows.length) void playSequencer(node.id);
      else if (node.data.ownSequence?.rows.length && !sequencerCards.has(node.id)) void playSequencer(node.id);
      else if (node.data.rack?.sequence && !sequencerCards.has(node.id)) void playRackSequence(node.id);
      else if (node.data.sourceId && node.data.loop && !node.data.rack
        && !node.data.effect && !node.data.modulator && !node.data.playing && !patternCards.has(node.id))
        void play(node.id, node.data.sourceId, node.data, node.data.tempo);
    }
  }, [cancelScene, play, playPattern, playRackSequence, playSequencer]);
  const transportStop = useCallback(() => {
    cancelScene();
    for (const id of [...patternRuns.current.keys()]) stopPattern(id);
    for (const id of [...sequencerRuns.current.keys()]) stopSequencer(id);
    for (const id of [...rackRuns.current.keys()]) stopRackSequence(id);
    patternOwned.current.clear();
    releaseAll();
    for (const node of nodesRef.current) if (node.data.playing && node.data.sourceId && !node.data.pattern) stop(node.id);
  }, [cancelScene, releaseAll, stop, stopPattern, stopRackSequence, stopSequencer]);

  // Export mix/stems: realtime capture of the master (post limiter)
  // and optionally each playable card's processed output as stems,
  // for a chosen number of bars plus effect tail. Starts transport
  // if nothing is playing and stops it again after.
  const exporting = useRef(false);
  // MIDI export: every Sequencer row, embedded Sequence and rack
  // groove becomes one track (one cycle each), drums on channel 10,
  // conductor carries master BPM + meter. Chain steps are launches,
  // not notes, so they stay out — the patterns they launch export.
  const exportMidi = useCallback((): FileExport | undefined => {
    const tracks: MidiExportTrack[] = [];
    const rootOf = (id: string): number => {
      const data = nodesRef.current.find((node) => node.id === id)?.data;
      if (data?.effect?.type === "synth" || data?.effect?.type === "resonator") return data.effect.rootNote;
      if (data?.effect?.type === "physical") return data.effect.pitch;
      return data?.instrument?.rootNote ?? 60;
    };
    const rowNotes = (row: SequencerRow): MidiFileNote[] => {
      if (row.roll?.length) return row.roll.map((note) => ({
        beat: note.step / 4, lengthBeats: note.length / 4,
        midi: note.pad !== undefined ? note.midi : note.midi,
        velocity: note.velocity ?? 1, channel: 0 }));
      return row.steps.flatMap((on, step): MidiFileNote[] => on ? [{
        beat: step / 4, lengthBeats: row.durations?.[step] ?? 0.25,
        midi: row.note ?? (row.pad !== undefined ? 36 + row.pad : rootOf(row.cardId)),
        velocity: row.velocities?.[step] ?? 1, channel: 0 }] : []);
    };
    for (const node of nodesRef.current) {
      const settings = node.data.sequencer ?? node.data.ownSequence;
      if (settings) {
        for (const row of settings.rows) {
          if (row.effect) continue;
          const notes = rowNotes(row);
          if (!notes.length) continue;
          const target = nodesRef.current.find((entry) => entry.id === row.cardId);
          tracks.push({ name: `${node.data.sourceName} · ${target?.data.sourceName ?? "row"}`,
            channel: target?.data.rack ? 9 : undefined, notes });
        }
      }
      const sequence = node.data.rack?.sequence;
      if (sequence) {
        const notes: MidiFileNote[] = [];
        for (const note of sequence.roll ?? []) notes.push({
          beat: note.step / 4, lengthBeats: note.length / 4,
          midi: rackRollNotePitch(note) === 60 ? 36 + rackRollNotePad(note) : rackRollNotePitch(note),
          velocity: note.velocity ?? 1, channel: 9 });
        for (let step = 0; step < sequence.length; step += 1) {
          for (const pad of rackPadsAtStep(sequence, step)) {
            if (rackPadHasRoll(sequence, pad)) continue;
            notes.push({ beat: step / 4, lengthBeats: 0.25, midi: 36 + pad, velocity: 1, channel: 9 });
          }
        }
        if (notes.length) tracks.push({ name: node.data.sourceName, channel: 9, notes });
      }
    }
    if (!tracks.length) {
      setMessage("No Sequencer, embedded Sequence or rack pattern notes to export as MIDI yet.");
      return undefined;
    }
    const meter = timeSignatureRef.current;
    const bytes = writeMidiFile(tracks, { bpm: masterBpmRef.current,
      meter: { numerator: meter.beats, denominator: meter.unit }, name: "SoundThing" });
    const stamp = new Date().toISOString().slice(0, 10);
    setMessage(`MIDI export: ${tracks.length} ${tracks.length === 1 ? "track" : "tracks"} at ${Math.round(masterBpmRef.current)} BPM.`);
    return { name: `soundthing-${stamp}.mid`,
      contents: async () => new Blob([bytes.buffer as ArrayBuffer], { type: "audio/midi" }) };
  }, []);

  const exportAudio = useCallback(async () => {
    if (exporting.current || operationInProgress.current) return;
    const bpm = masterBpmRef.current;
    const seconds = exportBars * meterBeatsPerBar(timeSignatureRef.current) * 60 / bpm;
    const routeNodes = nodesRef.current.map((entry) => ({ id: entry.id,
      outputEffectIds: entry.data.outputEffectIds, masterOutput: entry.data.masterOutput }));
    const stemCards = exportStems ? nodesRef.current.filter(({ data }) =>
      !data.effect && !data.modulator && (data.sourceId || data.pattern || data.sequencer || data.device)) : [];
    const chainEffects = nodesRef.current.flatMap(({ data }) => data.effect ? [data.effect] : []);
    const tail = Math.min(4, printTailSeconds(chainEffects, bpm));
    const wasPlaying = nodesRef.current.some(({ data }) => data.playing || data.sequencePlaying);
    exporting.current = true;
    setBusy(`Exporting ${exportBars} bars…`);
    let fallbackNote = "";
    try {
      // Fast render: offline reconstruction for loop cards through
      // supported effects. Anything it cannot represent falls back to
      // the realtime capture below, with a note in the result message.
      let captures: { channels: Float32Array[]; sampleRate: number; peak: number }[] | undefined;
      if (exportFast) {
        const nodes = nodesRef.current;
        const anyPlaying = nodes.some(({ data }) => data.playing || data.sequencePlaying);
        const plan = planOfflineEvents(nodes, seconds + tail, bpm, getDecodedAudio, anyPlaying, notePlayers);
        const blockers: string[] = [...plan.blockers];
        if (nodes.some(({ data }) => data.morph?.autoMutate)) blockers.push("Morph auto-mutate");
        if (nodes.some(({ id, data }) => data.live?.monitor && isLiveInputRunning(id))) blockers.push("Live input");
        const faders = nodes.flatMap(({ data }) => data.crossfader ? [data.crossfader] : []);
        const deckGains = blendGains(faders, new Set(nodes.filter(({ data }) =>
          !data.effect && !data.modulator).map(({ id }) => id)));
        const descriptors: OfflineCard[] = nodes
          .filter(({ data }) => !data.modulator && !data.pattern && !data.sequencer)
          .map(({ id, data }) => ({
            id,
            buffer: data.sourceId && !data.rack ? getDecodedAudio(data.sourceId) : undefined,
            start: data.sampleStart, end: data.sampleEnd,
            playheadStart: data.playheadStart, reverse: data.reversePlayback,
            rate: cardTempoRate(data, bpm) * 2 ** ((data.samplePitch ?? 0) / 12),
            levelDb: data.volumeDb, pan: data.pan ?? 0, width: data.width ?? 100,
            muted: data.muted, solo: data.solo, loop: data.loop,
            playing: Boolean(data.sourceId && data.loop && !data.rack && !data.effect
              && !plan.eventCardIds.has(id)
              && (anyPlaying ? data.playing : true)),
            effect: data.effect,
            deckGain: deckGains.get(id), deck: deckForCard(faders, id), controlSourceId: data.controlSourceId, drift: data.drift,
            outputs: data.outputEffectIds ?? [], masterOutput: data.masterOutput,
          }));
        // Device children: audio-output children feed the device card,
        // which carries the external wires onward.
        for (const node of nodes) {
          if (!node.data.device) continue;
          for (const childId of node.data.device.audioOutputs) {
            const child = descriptors.find((card) => card.id === childId);
            if (child && !child.outputs.includes(node.id)) {
              child.outputs = [...child.outputs, node.id];
              child.masterOutput = false;
            }
          }
        }
        const activeIds = new Set(descriptors.filter((card) => card.playing).map((card) => card.id));
        for (const id of plan.eventCardIds) activeIds.add(id);
        const editedActive = nodes.some(({ id, data }) => activeIds.has(id)
          && (data.sectionAutomation || data.spectralEdits?.length || data.playheads?.length));
        if (editedActive) blockers.push("section/spectral/head edits");
        // Stretch pitch correction is a live worklet; fast render would
        // repitch instead, so fall back rather than render wrong pitch.
        const stretchedActive = nodes.some(({ id, data }) => activeIds.has(id)
          && (data.rack ? data.rack.stretch && Math.abs(rackTempoRate(data.rack) - 1) > 0.001
            : data.stretch && Math.abs(cardTempoRate(data, bpm) - 1) > 0.001));
        if (stretchedActive) blockers.push("Stretch pitch correction");
        const reachable = new Set<string>();
        const queue = descriptors.filter((card) => activeIds.has(card.id))
          .flatMap((card) => card.outputs);
        while (queue.length) {
          const id = queue.pop()!;
          if (reachable.has(id)) continue;
          reachable.add(id);
          queue.push(...(descriptors.find((card) => card.id === id)?.outputs ?? []));
        }
        const unsupported = offlineUnsupported(descriptors.filter((card) =>
          card.effect && reachable.has(card.id)));
        if (unsupported) blockers.push(unsupported);
        if (!activeIds.size) blockers.push("nothing playing");
        if (blockers.length) {
          fallbackNote = ` Fast render can't do ${[...new Set(blockers)].join(", ")} yet — used realtime capture.`;
        } else {
          captures = await Promise.all([
            renderOffline(descriptors, seconds + tail, bpm, undefined, plan.events, plan.automation),
            ...stemCards.map((node) => renderOffline(descriptors, seconds + tail, bpm,
              node.id, plan.events, plan.automation)),
          ]);
        }
      }
      if (!captures) {
        if (!wasPlaying) { transportPlay(); await new Promise((resolve) => setTimeout(resolve, 350)); }
        captures = await Promise.all([
          capturePrintedOutput("master", 0, seconds + tail),
          ...stemCards.map((node) => {
            const roots = node.data.device?.audioOutputs ?? [node.id];
            const terminals = [...new Set(roots.flatMap((root) => printTerminalIds(routeNodes, root)))];
            return capturePrintedOutput(terminals, 0, seconds + tail);
          }),
        ]);
      }
      const [mix, ...stems] = captures;
      if (mix.peak < 0.0005) { setMessage("Export captured silence — play something first, then export."); return; }
      const mixBlob = await encodeExport(mix.channels, mix.sampleRate, exportFormat);
      if (!exportStems || !stemCards.length) {
        downloadFile(mixBlob, exportFileName("soundthing mix", exportFormat));
        setMessage(`Exported mix (${exportBars} bars, ${exportFormat.toUpperCase()}${exportFast && !fallbackNote ? ", fast render" : ""}).${fallbackNote}`);
      } else {
        const files: Record<string, Uint8Array> = {
          [exportFileName("mix", exportFormat)]: new Uint8Array(await mixBlob.arrayBuffer()),
        };
        for (let i = 0; i < stemCards.length; i++) {
          const base = stemCards[i].data.sourceName.replace(/\.[^.]+$/, "");
          const blob = await encodeExport(stems[i].channels, stems[i].sampleRate, exportFormat);
          files[exportFileName(base, exportFormat)] = new Uint8Array(await blob.arrayBuffer());
        }
        const zipped = zipSync(files, { level: 0 });
        downloadFile(new Blob([zipped as BlobPart], { type: "application/zip" }),
          exportFileName("soundthing stems", "wav").replace(/\.wav$/, ".zip"));
        setMessage(`Exported mix + ${stemCards.length} stems (${exportBars} bars, ${exportFormat.toUpperCase()}${exportFast && !fallbackNote ? ", fast render" : ""}).${fallbackNote}`);
      }
      setExportOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export audio.");
    } finally {
      if (!wasPlaying && fallbackNote !== undefined && !exportFast) transportStop();
      else if (!wasPlaying && exportFast && fallbackNote) transportStop();
      exporting.current = false;
      setBusy(null);
    }
  }, [exportBars, exportFast, exportFormat, exportStems, transportPlay, transportStop, notePlayers]);

  const sceneMembers = () => nodesRef.current.filter(({ id, data }) => {
    if (data.scenePinned || childRuns.current.has(id)) return false;
    if (data.pattern) return patternRuns.current.has(id);
    if (data.sequencer) return sequencerRuns.current.has(id);
    if (data.rack) return rackRuns.current.has(id) && !rackRuns.current.get(id)?.owner;
    return data.sourceId && data.loop && data.playing && !patternOwned.current.has(id);
  }).map(node => node.id);

  const captureScene = (label: string) => {
    const cards = sceneMembers();
    if (!cards.length) { setMessage("Play a loop, Chain, Sequencer or rack groove first."); return false; }
    let number = 1;
    while (scenes.some(scene => scene.name === "Scene " + number)) number++;
    const name = label.trim() || "Scene " + number;
    if (scenes.some(scene => scene.name === name)) { setMessage("Choose a different scene name."); return false; }
    setScenes([...scenes, { name, cards }]);
    return true;
  };

  const launchScene = async (scene: Scene, follow?: { start: number; end: number }) => {
    if (!follow && !suppressActionCapture.current) {
      recordRecentAction({ kind: "scene", beat: masterBeatPhase().beat,
        sceneName: scene.name, label: `Scene · ${scene.name}` });
    }
    cancelScene();
    if ((!follow && queuedScene === scene) || captureActive.current || operationInProgress.current) return;
    const generation = sceneGeneration.current;
    setQueuedScene(scene);
    const targets = () => nodesRef.current.filter(({ id, data }) => !data.scenePinned && scene.cards.includes(id)
      && (data.pattern?.columns.length || data.sequencer?.rows.length || data.rack?.sequence
        || (data.sourceId && data.loop && !data.rack)));
    try {
      // Decode only this scene and its pattern/sequence targets before switching.
      const ids = reachable(chainEdges(nodesRef.current.map(({ id, data }) =>
        ({ id, pattern: data.pattern, sequencer: data.sequencer }))), scene.cards);
      const links = nodesRef.current.flatMap(({ id: sourceId, data }) =>
        (data.noteOutputIds ?? []).map(targetId => ({ sourceId, targetId })));
      if (links.length) for (const id of [...ids]) {
        for (const target of noteLinkTargets(links, id)) ids.add(target);
      }
      const sources = new Set<string>();
      for (const { id, data } of nodesRef.current) if (ids.has(id)) {
        if (data.sourceId) sources.add(data.sourceId);
        for (const pad of Object.values(data.rack?.samples ?? {})) if (pad?.sourceId) sources.add(pad.sourceId);
      }
      await Promise.all([resumeAudioEngine(), ...Array.from(sources, async source => {
        if (!await ensureAudioSource(source)) throw new Error("Missing audio");
      })]);
    } catch {
      if (sceneGeneration.current === generation) {
        cancelScene();
        setMessage("Couldn't prepare this scene. Current playback kept.");
      }
      return;
    }
    if (sceneGeneration.current !== generation) return;
    const now = masterBeatPhase();
    const grid = scene.quantize === "beat" ? 1 : 4;
    const bar = follow?.end ?? (scene.quantize === "now" ? now.beat : (Math.floor(now.beat / grid) + 1) * grid);
    sceneWindow.current = follow ?? { start: now.beat, end: bar };
    const tick = () => {
      if (sceneGeneration.current !== generation) return;
      const { beat, bpm } = masterBeatPhase();
      const remaining = (bar - beat) * 60000 / bpm;
      if (remaining > 1) {
        sceneTimer.current = window.setTimeout(tick, Math.min(100, remaining));
        return;
      }
      cancelScene();
      if (captureActive.current || operationInProgress.current) return;
      const next = targets();
      if (!next.length) { setMessage("No playable cards left in this scene."); return; }
      const keep = new Set(next.map(node => node.id));
      // Variation switch: an outgoing loop hands its beat position to
      // incoming loops (wrapped by beats for unequal lengths) and both
      // sides crossfade, so related variations swap mid-phrase instead
      // of restarting. Pinned cards are absent from sceneMembers and
      // targets, so launches never start or stop them.
      const outgoing = sceneMembers().filter(id => !keep.has(id));
      const reference = outgoing.map(id => nodesRef.current.find(node => node.id === id))
        .find(node => node && !node.data.pattern && !node.data.sequencer && !node.data.rack && node.data.loop);
      const referencePosition = reference ? getSoundThingPlayhead(reference.id) : null;
      const referenceBeats = reference && referencePosition !== null
        ? (referencePosition - reference.data.sampleStart)
          * (reference.data.tempo?.originalBpm ?? masterBpmRef.current) / 60 : undefined;
      const crossfade = referenceBeats !== undefined ? 0.25 : undefined;
      for (const id of outgoing) {
        if (patternRuns.current.has(id)) stopPattern(id);
        else if (sequencerRuns.current.has(id)) stopSequencer(id);
        else if (rackRuns.current.has(id)) stopRackSequence(id);
        else stop(id, crossfade);
      }
      const running = new Set(sceneMembers());
      for (const { id, data } of next) {
        if (running.has(id)) continue;
        if (data.pattern) void playPattern(id, true);
        else if (data.sequencer) void playSequencer(id, true);
        else if (data.rack) void playRackSequence(id, undefined, true);
        else void play(id, data.sourceId, data, data.tempo && { ...data.tempo, quantize: "none" },
          crossfade ? { fadeIn: crossfade, offset: variationOffset(referenceBeats!,
            data.tempo?.originalBpm ?? masterBpmRef.current, data.sampleStart, data.sampleEnd) } : undefined);
      }
      lastScene.current = scene.name;
      const list = scenesRef.current;
      const index = list.indexOf(scene);
      const following = nextScene(list, index);
      if (following) {
        void launchScene(list[following.index], { start: bar, end: bar + meterBeatsPerBar(timeSignatureRef.current) * following.bars });
      }
    };
    tick();
  };

  const playingIds = new Set(scenes.length ? sceneMembers() : []);
  const pinnedIds = new Set(nodesRef.current.filter(node => node.data.scenePinned).map(node => node.id));
  const matches = playingIds.size ? scenes.filter(scene => {
    const members = scene.cards.filter(id => !pinnedIds.has(id));
    return members.length === playingIds.size && members.every(id => playingIds.has(id));
  }) : [];
  const activeScene = matches.find(scene => scene.name === lastScene.current) ?? matches[0];

  // Status text is a transient toast, not permanent footer text.
  // Toasts stack up to 3; undoable actions carry an Undo button.
  useEffect(() => {
    if (!message) { setToasts([]); return; }
    const undoable = history.canUndo
      && /Ctrl\+Z to undo|^Arranged:|^Lifted |^Extracted |^Picture converted|^Recorded .* movement|^Master tempo set/.test(message);
    const id = messageSeq;
    setToasts((current) => [...current.filter((toast) => toast.id !== id),
      { id, text: message, undoable }].slice(-3));
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, messageSeq]);

  // Delete/Backspace removes the selected wire (cards keep their own
  // React Flow delete handling; this only fires with a wire selected
  // and no card selected, outside text entry).
  useEffect(() => {
    if (!selectedWireId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (nodesRef.current.some((node) => node.selected)) return;
      event.preventDefault();
      removeWireById(selectedWireId);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [removeWireById, selectedWireId]);

  // Clicking a port (press + release on it without dragging a wire)
  // lists that port's wires with remove buttons.
  const portAt = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return undefined;
    const handle = target.closest(".react-flow__handle");
    const node = target.closest(".react-flow__node");
    const handleId = handle?.getAttribute("data-handleid");
    const nodeId = node?.getAttribute("data-id");
    return handleId && nodeId ? { nodeId, handleId } : undefined;
  };

  const tempoPanelValue = useMemo(() => {
    const playing = new Map<string, Pick<BeatReference, "bpm" | "following">>();
    const followerCounts = new Map<string, number>();
    for (const { id, data } of cardContents) {
      const tempo = runningLoopTempo(data);
      if (tempo) playing.set(id, { bpm: loopPlaybackBpm(data, tempo, masterBpm), following: Boolean(tempo.linkReferenceId) });
      const referenceId = data.tempo?.linkReferenceId;
      if (referenceId) followerCounts.set(referenceId, (followerCounts.get(referenceId) ?? 0) + 1);
    }
    const references = overdubInputs.flatMap((input) => {
      const timing = playing.get(input.id);
      return timing ? [{ ...input, ...timing }] : [];
    });
    const labels = new Map(overdubInputs.map(({ id, label }) => [id, label]));
    return { masterBpm, references, followerCounts, labels, align: alignBeats, link: linkTempo, unlink: unlinkTempo };
  }, [alignBeats, cardContents, linkTempo, masterBpm, overdubInputs, unlinkTempo]);

  const undoOverdub = useCallback(async (id: string) => {
    if (operationInProgress.current || captureActive.current) return;
    const data = nodesRef.current.find((node) => node.id === id)?.data;
    const last = data?.overdubs?.at(-1);
    const original = last && await ensureAudioSource(last.sourceId);
    if (!data || !last || !original) return;
    const waveform = describeAudio(original).waveform;
    const bounds = {
      ...(last.regionStart !== undefined && { sampleStart: last.regionStart }),
      ...(last.regionEnd !== undefined && { sampleEnd: last.regionEnd }),
      ...(last.loopEnd !== undefined && { loopEnd: last.loopEnd }),
    };
    if (data.playing && data.loop) swapLoopAudio(id, last.sourceId, { ...data, ...bounds });
    else if (data.playing) stop(id);
    const overdubs = data.overdubs?.slice(0, -1);
    const { layerSourceId: _layer, layerMode: _mode, regionStart: _rs, regionEnd: _re, loopEnd: _le, ...restored } = last;
    editNodes((nodes) => nodes.map((node) => node.id === id ? {
      ...node, data: { ...node.data, ...restored, waveform, duration: original.duration,
        ...bounds,
        overdubs: overdubs?.length ? overdubs : undefined },
    } : node));
    setMessage("");
  }, [captureActive, editNodes, stop]);

  const pause = useCallback((id: string) => {
    cancelOverdub(id);
    const didPause = pauseSoundThing(id);
    if (!didPause) return;
    setNodes((current) => current.map((node) =>
      node.id === id ? { ...node, data: { ...node.data, playing: false, paused: true } } : node,
    ));
  }, [cancelOverdub, setNodes]);

  const learnMidi = useCallback((id: string, action: LoopMidiAction) => {
    if (operationInProgress.current || captureActive.current) return;
    const next = { id, action };
    setMessage("");
    setLearningScene(null);
    learningRef.current = next;
    setLearning(next);
  }, [captureActive]);

  const clearMidi = useCallback((id: string, action: LoopMidiAction) => {
    if (operationInProgress.current || captureActive.current) return;
    cancelMidiLearning(id);
    editNodes((current) => current.map((node) => {
      if (node.id !== id || !node.data.midiBindings?.[action]) return node;
      const midiBindings = { ...node.data.midiBindings };
      delete midiBindings[action];
      return { ...node, data: { ...node.data, midiBindings: Object.keys(midiBindings).length ? midiBindings : undefined } };
    }));
  }, [cancelMidiLearning, captureActive, editNodes]);

  const updateScene = (scene: Scene, patch: Partial<Scene>) => {
    if (queuedScene) cancelScene();
    if (patch.name && lastScene.current === scene.name) lastScene.current = patch.name;
    setLearningScene(null);
    setScenes(list => list.map(item => item === scene ? { ...item, ...patch } : item));
  };
  const sceneMidi = useRef<(trigger: MidiTrigger, key: string) => boolean>(() => false);
  sceneMidi.current = (trigger, key) => {
    const bound = scenes.find(s => s.trigger && midiTriggerKey(s.trigger) === key);
    if (learningScene) {
      if ((bound && bound !== learningScene) || nodesRef.current.some(node =>
        Object.values(node.data.midiBindings ?? {}).some(binding => binding && midiTriggerKey(binding) === key))) {
        setMessage("That MIDI control is already assigned. Clear its binding to reuse it.");
      } else updateScene(learningScene, { trigger });
      return true;
    }
    if (!bound) return false;
    if (learningRef.current) setMessage("That MIDI control is assigned to a scene.");
    else void launchScene(bound);
    return true;
  };
  const onLoopMidi = useCallback((trigger: MidiTrigger) => {
    if (operationInProgress.current || document.visibilityState === "hidden") return false;
    const key = midiTriggerKey(trigger);
    const current = nodesRef.current;
    if (sceneMidi.current(trigger, key)) return true;
    const pending = learningRef.current;
    if (pending) {
      cancelMidiLearning();
      const target = current.find((node) => node.id === pending.id && !node.data.effect);
      if (!target) return false;
      const { data } = target;
      const allowed = pending.action === "record" ? !data.sourceId && !data.pattern : data.sourceId && data.loop && !data.rack;
      if (!allowed) return false;
      const collision = current.some((node) => allLoopMidiActions.some((action) => {
        const binding = node.data.midiBindings?.[action];
        return binding && midiTriggerKey(binding) === key && (node.id !== pending.id || action !== pending.action);
      }));
      if (collision) {
        setMessage("That MIDI control is already assigned. Clear its binding to reuse it.");
        return true;
      }
      editNodes((nodes) => nodes.map((node) => node.id === target.id
        ? { ...node, data: { ...node.data, midiBindings: { ...node.data.midiBindings, [pending.action]: trigger } } } : node));
      return true;
    }
    for (const { id, data } of current) {
      if (!data.midiBindings || data.effect) continue;
      const actions = !data.sourceId ? recordMidiActions : data.loop ? loopMidiActions : [];
      const action = actions.find((candidate) => {
        const binding = data.midiBindings?.[candidate];
        return binding && midiTriggerKey(binding) === key;
      });
      if (!action) continue;
      if (action === "record") {
        if (captureActive.current?.cardId === id) stopLoopCapture();
        else if (!captureActive.current) {
          const settings = data.loopRecording ?? defaultBlankLoop;
          let deviceId = "";
          try { deviceId = localStorage.getItem(`soundthing-blank-record-device:${id}`) ?? ""; } catch { /* private mode */ }
          void startCapture(id, { ...settings, ...(settings.source === "mic" && deviceId ? { deviceId } : {}) });
        }
      } else if (action === "overdub") overdub(id);
      else if (action === "undoOverdub") undoOverdub(id);
      else if (data.playing) stop(id);
      else void play(id, data.sourceId, data, data.tempo);
      return true;
    }
    return false;
  }, [cancelMidiLearning, captureActive, editNodes, overdub, play, startCapture, stop, stopLoopCapture, undoOverdub]);

  // Armed Sequencer: MIDI note 36 + row triggers that row (rack groove
  // restart / instrument root, released on note off). Other notes and
  // unarmed sequencers leave the instrument path untouched.
  const sequencerMidiReleases = useRef(new Map<number, () => void>());
  const midiEffectCleanups = useRef(new Map<string, (() => void)[]>());
  const onSequencerMidiNote = useCallback((note: Parameters<typeof onMidiNote>[0]) => {
    const primaryId = armedId ?? receiverId;
    const primaryNode = nodesRef.current.find((node) => node.id === primaryId);
    const starts = primaryNode?.data.device ? primaryNode.data.device.noteInputs : primaryId ? [primaryId] : [];
    // Synth/resonator reachable from the armed/selected card through
    // note wires receive the notes through any echo/FX chain on the
    // way (selected synth just plays).
    const effectTargets = effectNoteTargets(starts);
    for (const target of effectTargets) {
      const key = `${target.id}:${note.note}`;
      if (note.type === "on") {
        if (target.id === primaryId && note.type === "on") captureEvent(target.id, { note: note.note, velocity: note.velocity });
        if (target.id === primaryId && note.type !== "on") captureEventOff(target.id, { note: note.note });
        void resumeAudioEngine().catch(() => {});
        const cleanups = scheduleNoteChain(target.echo, target.fx, note.note, note.velocity,
          (atNote, velocity) => fireEffectNote(target.id, target.kind, atNote, velocity));
        midiEffectCleanups.current.set(key,
          [...(midiEffectCleanups.current.get(key) ?? []), ...cleanups]);
      } else {
        for (const cleanup of midiEffectCleanups.current.get(key) ?? []) cleanup();
        midiEffectCleanups.current.delete(key);
      }
    }
    const primaryIsEffect = isPlayableEffect(primaryNode?.data.effect?.type);
    if (primaryIsEffect) return;
    const sequencerNode = nodesRef.current.find((node) => starts.includes(node.id) && node.data.sequencer);
    if (!sequencerNode?.data.sequencer) { onMidiNote(note); return; }
    const row = sequencerNode.data.sequencer.rows[note.note - 36];
    if (!row || row.muted) return;
    if (note.type === "on") {
      sequencerMidiReleases.current.get(note.note)?.();
      void resumeAudioEngine().then(() => {
        const release = triggerSequencerTarget(sequencerNode.id, row.cardId, row);
        if (release) sequencerMidiReleases.current.set(note.note, release);
      }).catch(() => {});
    } else {
      sequencerMidiReleases.current.get(note.note)?.();
      sequencerMidiReleases.current.delete(note.note);
    }
  }, [armedId, receiverId, onMidiNote, triggerSequencerTarget, captureEvent, captureEventOff, effectNoteTargets, fireEffectNote, scheduleNoteChain]);
  const midi = useMidiInput(onSequencerMidiNote, releaseAll, onLoopMidi, onMidiPitchBend, onMidiControlChange);
  externalMidiRef.current = { send: midi.sendExternalNote, allOff: midi.allNotesOff };
  // Computer keys play an armed resonator/synth like an armed
  // instrument (E F T G Y H U J K = D#4..C5); WASD stays canvas pan.
  // Targets behind note wires sound through their echo/FX chain.
  const keyEffectCleanups = useRef(new Map<string, (() => void)[]>());
  useEffect(() => {
    const primaryId = armedId ?? receiverId;
    const primaryEntry = nodesRef.current.find((entry) => entry.id === primaryId);
    const starts = primaryEntry?.data.device ? primaryEntry.data.device.noteInputs : primaryId ? [primaryId] : [];
    const effectTargets = effectNoteTargets(starts);
    if (!effectTargets.length) return;
    const codes = ["KeyE", "KeyF", "KeyT", "KeyG", "KeyY", "KeyH", "KeyU", "KeyJ", "KeyK"];
    const down = (event: KeyboardEvent) => {
      const index = codes.indexOf(event.code);
      if (index < 0 || event.repeat || event.ctrlKey || event.altKey || event.metaKey
        || (event.target instanceof Element && event.target.closest("input:not([type=range]), select, textarea, [contenteditable]"))) return;
      event.preventDefault();
      void resumeAudioEngine().catch(() => {});
      const note = 63 + index;
      for (const target of effectTargets) {
        if (target.id === primaryId) captureEvent(target.id, { note, velocity: 0.9 });
        const cleanups = scheduleNoteChain(target.echo, target.fx, note, 0.9,
          (atNote, velocity) => fireEffectNote(target.id, target.kind, atNote, velocity));
        const key = `${event.code}:${target.id}`;
        keyEffectCleanups.current.set(key,
          [...(keyEffectCleanups.current.get(key) ?? []), ...cleanups]);
      }
    };
    const up = (event: KeyboardEvent) => {
      for (const target of effectTargets) {
        const key = `${event.code}:${target.id}`;
        for (const cleanup of keyEffectCleanups.current.get(key) ?? []) cleanup();
        keyEffectCleanups.current.delete(key);
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [armedId, receiverId, nodes, captureEvent, captureEventOff, effectNoteTargets, fireEffectNote, scheduleNoteChain]);
  const midiAvailable = Boolean(midi.input);
  const activeArmedId = armed?.id ?? (nodes.some((node) => node.id === armedId
    && (node.data.sequencer || isPlayableEffect(node.data.effect?.type)
      || isNoteProcessor(node.data.effect?.type))) ? armedId : null);
  const instrumentRoutingValue = useMemo(() => ({ armedId: activeArmedId, receiverId, midiInput: midiAvailable,
    resonatorHeld, setResonatorHeld, synthHeld, setSynthHeld, effectHeld, setEffectHeldNote, playNoteWire, captureEvent,
    notePlayers, toggleNotePlayer }),
    [activeArmedId, receiverId, midiAvailable, resonatorHeld, setResonatorHeld, synthHeld, setSynthHeld, effectHeld, setEffectHeldNote, playNoteWire, captureEvent, notePlayers, toggleNotePlayer]);
  useEffect(() => {
    if (!midiAvailable || capturing) {
      cancelMidiLearning();
      setLearningScene(null);
    }
  }, [cancelMidiLearning, midiAvailable, capturing]);
  const midiControls = useMemo(() => ({
    connected: midiAvailable, blocked: capturing, learning,
    openSettings: () => setSettingsOpen(true), learn: learnMidi, clear: clearMidi, cancel: cancelMidiLearning,
  }), [midiAvailable, capturing, learning, learnMidi, clearMidi, cancelMidiLearning]);

  const layoutFrame = useRef<number | null>(null);
  const resizedCards = useRef(new Set<string>());
  // Last full-card (non-overview) measured size per card. Arrange needs
  // real heights even when zoomed out to tiles, or pole rows land a
  // fixed-estimate error away from the pole (CI #462 canvas poles).
  const fullCardSizes = useRef(new Map<string, { width: number; height: number }>());
  // Restoring an existing layout must not reflow it merely because default card sizes changed.
  const restoredUnmeasured = useRef(new Set<string>());
  const cancelLayout = useCallback(() => {
    if (layoutFrame.current !== null) cancelAnimationFrame(layoutFrame.current);
    layoutFrame.current = null;
    resizedCards.current.clear();
    restoredUnmeasured.current.clear();
  }, []);

  useEffect(() => cancelLayout, [cancelLayout]);

  const onNodesChange = useCallback((incoming: NodeChange<SoundThingNode>[]) => {
    const changes = incoming.filter(change => change.type !== "position" || !lockedCardsRef.current.has(change.id));
    const moving = new Set(changes.flatMap((change) => change.type === "position" && change.position ? [change.id] : []));
    const current = nodesRef.current;
    // React Flow remeasures handles on mount and on re-entry into the view.
    // A repeated measurement must not rearrange a saved patch or dirty it.
    const measured = new Set<string>();
    for (const change of changes) {
      if (change.type !== "dimensions" || !change.dimensions) continue;
      // Above the overview band the measured size is the full card;
      // remember it for Arrange while zoomed out to tiles.
      if (getZoom() > 0.42) fullCardSizes.current.set(change.id, change.dimensions);
      const prior = current.find(node => node.id === change.id)?.measured;
      if (restoredUnmeasured.current.delete(change.id) || workspaceNeedsFit) continue;
      if (prior?.width !== change.dimensions.width || prior?.height !== change.dimensions.height) measured.add(change.id);
    }
    const snapDistance = Math.min(42, 22 / getZoom());
    // Deleting a device deletes everything inside it (undo restores all).
    const removedTop = changes.flatMap((change) => change.type === "remove" ? [change.id] : []);
    const removedExpanded = new Set(removedTop);
    for (const id of removedTop) for (const descendant of deviceDescendants(current, id)) removedExpanded.add(descendant);
    const expandedChanges = removedExpanded.size === removedTop.length ? changes
      : [...changes.filter((change) => change.type !== "remove"),
        ...[...removedExpanded].map((id) => ({ type: "remove" as const, id }))];
    let next = applyNodeChanges(expandedChanges, current);
    if (moving.size && canvasBackgroundRef.current === "poles") next = snapCardsToPoles(next, moving);
    else if (moving.size && (canvasBackgroundRef.current !== "none" || canvasTiledRef.current)) next = snapCardsToGrid(next, moving);
    if (moving.size) {
      const openId = openDevicePathRef.current.at(-1);
      const level = (nodes: SoundThingNode[]) => nodes.filter((node) =>
        (node.data.deviceParentId ?? undefined) === openId);
      const constrained = constrainCardMoves(level(current), level(next), moving, snapDistance);
      const positions = new Map(constrained.map((node) => [node.id, node.position]));
      next = next.map((node) => positions.has(node.id) ? { ...node, position: positions.get(node.id)! } : node);
    }
    const removed = removedExpanded;
    if (removed.size) {
      const removedOutputs = new Map(current.filter((node) => removed.has(node.id)).map(({ id, data }) => [id, data.outputEffectIds ?? []]));
      const surviving = (ids: readonly string[], seen = new Set<string>()): string[] => [...new Set(ids.flatMap((id) => {
        if (!removed.has(id)) return [id];
        if (seen.has(id)) return [];
        seen.add(id);
        return surviving(removedOutputs.get(id) ?? [], seen);
      }))];
      next = next.map((node) => {
        const outputEffectIds = surviving(node.data.outputEffectIds ?? []).filter((id) => id !== node.id || node.data.outputEffectIds?.includes(id));
        const controlSourceId = node.data.controlSourceId && !removed.has(node.data.controlSourceId) ? node.data.controlSourceId : undefined;
        const modulationTargets = node.data.modulationTargets?.filter(({ targetId }) => !removed.has(targetId));
        const noteOutputIds = node.data.noteOutputIds?.filter((id) => !removed.has(id));
        return JSON.stringify(outputEffectIds) === JSON.stringify(node.data.outputEffectIds ?? [])
          && controlSourceId === node.data.controlSourceId
          && modulationTargets?.length === node.data.modulationTargets?.length
          && noteOutputIds?.length === node.data.noteOutputIds?.length
          ? node : { ...node, data: { ...node.data,
            outputEffectIds: outputEffectIds.length ? outputEffectIds : undefined,
            noteOutputIds: noteOutputIds?.length ? noteOutputIds : undefined,
            masterOutput: outputEffectIds.length ? node.data.masterOutput : undefined, controlSourceId, modulationTargets } };
      });
    }
    if (removed.size) next = cleanDeviceRefs(next);
    if (changes.some((change) => change.type === "position" && change.dragging === true)) {
      cardGesture.current ??= Symbol();
    }
    const moved = moving.size > 0 && next.some((node, index) => moving.has(node.id) && (
      node.position.x !== current[index]?.position.x || node.position.y !== current[index]?.position.y
    ));
    if (next.length !== current.length || moved) recordEdit(cardGesture.current);
    if (changes.some((change) => change.type === "position" && change.dragging === false)) cardGesture.current = undefined;
    setNodes(next);
    if (!measured.size) return;
    for (const card of nodesRef.current) {
      if (measured.has(card.id) && card.measured?.height) resizedCards.current.add(card.id);
    }
    if (layoutFrame.current === null) {
      // Wait for React Flow to apply the measured sizes before moving adjacent cards.
      layoutFrame.current = requestAnimationFrame(() => {
        layoutFrame.current = null;
        const resized = resizedCards.current;
        resizedCards.current = new Set();
        setNodes((current) => {
          const parents = new Set(current.filter((node) => resized.has(node.id))
            .map((node) => node.data.deviceParentId ?? ""));
          let separated = current;
          for (const parent of parents) {
            const level = separated.filter((node) => (node.data.deviceParentId ?? "") === parent);
            const positions = new Map(separateMeasuredCards(level, resized)
              .map((node) => [node.id, node.position]));
            separated = separated.map((node) => positions.has(node.id)
              ? { ...node, position: positions.get(node.id)! } : node);
          }
          return separated;
        });
      });
    }
  }, [getZoom, recordEdit, setNodes, workspaceNeedsFit]);

  const applyHistory = useCallback((direction: HistoryDirection) => {
    if (operationInProgress.current || captureActive.current || cardGesture.current || rangeGesture.current) return;
    const current = nodesRef.current;
    const entry = history.step(direction, { nodes: current, bpm: masterBpmRef.current });
    if (!entry) return;
    cancelMidiLearning();
    cancelLayout();
    const present = new Map(current.map((node) => [node.id, node]));
    const retained = new Set(entry.nodes.map((node) => node.id));
    for (const id of [...patternRuns.current.keys()]) {
      const after = entry.nodes.find((node) => node.id === id)?.data;
      if (!after?.pattern || after.pattern !== present.get(id)?.data.pattern) stopPattern(id);
    }
    for (const node of current) {
      if (!retained.has(node.id)) {
        stopSoundThing(node.id);
        stopDrumRack(node.id);
        stopSequencer(node.id);
        stopRackSequence(node.id);
      }
    }
    for (const id of [...sequencerRuns.current.keys()]) {
      const after = entry.nodes.find((node) => node.id === id)?.data;
      if (!after?.sequencer && !after?.ownSequence) stopSequencer(id);
      else if ((after.sequencer ?? after.ownSequence)
        !== (present.get(id)?.data.sequencer ?? present.get(id)?.data.ownSequence)) {
        // Undoing past a Send/effect row must not leave its gate or
        // override stuck; the next tick reapplies remaining rows.
        setEffectOverrides(id, null);
        clearRouteSendGates(id);
      }
    }
    const restored = entry.nodes.map((node) => {
      const old = present.get(node.id);
      const oldData = old?.data;
      // Seeding/removing a free tempo (first BPM/Beat Offset turn, or
      // undoing it) is not a clock change: keep the loop playing.
      const tempoSeeded = (!oldData?.tempo && node.data.tempo?.sync === "off")
        || (oldData?.tempo?.sync === "off" && !node.data.tempo);
      const sameAudio = oldData?.sourceId === node.data.sourceId
        && (sameTempoClock(oldData?.tempo, node.data.tempo) || tempoSeeded);
      if (oldData && oldData.rack && (!sameAudio || oldData.rack !== node.data.rack || oldData.volumeDb !== node.data.volumeDb)) {
        if (sameAudio && node.data.rack && oldData.volumeDb === node.data.volumeDb && sameRackVoiceSettings(oldData.rack, node.data.rack)) {
          updateDrumRackMix({ ...node.data, id: node.id, rack: node.data.rack });
        } else stopDrumRack(node.id);
      }
      const sameLoop = oldData && oldData.tempo === node.data.tempo && oldData.loop && node.data.loop
        && (oldData.overdubs || node.data.overdubs)
        && (oldData.overdubs?.[0]?.sourceId ?? oldData.sourceId) === (node.data.overdubs?.[0]?.sourceId ?? node.data.sourceId);
      const swapped = !sameAudio && sameLoop && oldData.playing && swapLoopAudio(node.id, node.data.sourceId, node.data);
      if (sameAudio && oldData) {
        const changed = changedPlayback(oldData, node.data);
        if (Object.keys(changed).length) updateSoundThingSettings(node.id, changed);
        if (changedBeatPlacement(oldData.tempo, node.data.tempo)) {
          cancelOverdub(node.id);
          updateSoundThingBeatTiming(node.id, node.data, oldData.tempo,
            node.data.tempo ?? { ...oldData.tempo!, offsetBeats: undefined, beatOrigin: undefined });
        }
      } else if (oldData && !swapped && !(sameLoop && oldData.paused)) {
        stopSoundThing(node.id);
      }
      const live = nodesRef.current.find((liveNode) => liveNode.id === node.id)?.data;
      return { ...node, measured: old?.measured, selected: old?.selected ?? node.selected, dragging: false,
        data: { ...node.data,
          playing: node.data.pattern ? patternRuns.current.has(node.id)
            : (sameAudio || Boolean(swapped)) && Boolean(live?.playing),
          patternCells: node.data.pattern && patternRuns.current.has(node.id) ? live?.patternCells : undefined,
          patternCue: node.data.pattern && patternRuns.current.has(node.id) ? live?.patternCue : undefined,
          patternQueued: node.data.pattern && patternRuns.current.has(node.id) ? live?.patternQueued : undefined,
          sequencePlaying: (sequencerRuns.current.has(node.id) || rackRuns.current.has(node.id)) || undefined,
          sequenceStep: sequencerRuns.current.has(node.id) || rackRuns.current.has(node.id) ? live?.sequenceStep : undefined,
          paused: (sameAudio || Boolean(sameLoop)) && Boolean(live?.paused) } };
    });
    setArmedId((id) => id && retained.has(id) ? id : null);
    if (entry.bpm !== masterBpmRef.current) {
      masterBpmRef.current = entry.bpm;
      setMasterBpm(entry.bpm);
      setMasterTempo(entry.bpm);
    }
    setNodes(restored);
    refreshHistoryControls();
  }, [cancelLayout, cancelMidiLearning, cancelOverdub, captureActive, history, refreshHistoryControls, setNodes, stopPattern, stopRackSequence, stopSequencer]);

  useEffect(() => {
    function endRange(event: PointerEvent) {
      if (rangeGesture.current?.pointer === event.pointerId) rangeGesture.current = null;
    }
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.isComposing || (!event.ctrlKey && !event.metaKey)
        || (event.target instanceof Element && event.target.closest("input:not([type=range]), select, textarea, [contenteditable]"))) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      if (operationInProgress.current) return;
      event.preventDefault();
      applyHistory(key === "y" || event.shiftKey ? "redo" : "undo");
    }
    const clearRange = () => { rangeGesture.current = null; };
    window.addEventListener("blur", clearRange);
    window.addEventListener("pointerup", endRange);
    window.addEventListener("pointercancel", endRange);
    window.addEventListener("keydown", keydown);
    return () => {
      window.removeEventListener("blur", clearRange);
      window.removeEventListener("pointerup", endRange);
      window.removeEventListener("pointercancel", endRange);
      window.removeEventListener("keydown", keydown);
    };
  }, [applyHistory]);

  const readWorkspace = useCallback((): WorkspaceSnapshot => {
    const snapshot = {
      soundThings: storedSoundThings(nodesRef.current), masterBpm: masterBpmRef.current, timeSignature: timeSignatureRef.current, masterLimiter: masterLimiterRef.current, masterEq: masterEqRef.current, routing: canvasRouting(nodesRef.current), scenes: readScenes(scenesRef.current, nodesRef.current), performWidgets: performWidgetsRef.current.length ? performWidgetsRef.current : undefined, colorGroups: colorGroupsRef.current, projectTheme: projectThemeRef.current,
    };
    return { ...snapshot, ...currentProject.current, hasUnsavedChanges: snapshotKey(snapshot) !== lastSavedWorkspace.current };
  }, []);

  // Autosave: every canvas change (cards, positions, routing, modulation,
  // master BPM/limiter, un-made creation state) is written to the local
  // workspace shortly after it happens, so a reload or crash restores the
  // canvas as left. Saving a project file stays explicit; the snapshot
  // keeps hasUnsavedChanges until then.
  const flushAutosave = useCallback(() => {
    if (!workspaceReady.current || operationInProgress.current) return;
    autosavePendingSince.current = null;
    const snapshot = readWorkspace();
    const key = snapshotKey(snapshot);
    if (key === lastAutosavedKey.current) return;
    autosaveChain.current = autosaveChain.current.then(async () => {
      try {
        await saveWorkspace(snapshot);
        lastAutosavedKey.current = key;
        autosaveWarned.current = false;
        setAutosaveFailed(false);
      } catch {
        setAutosaveFailed(true);
        if (!autosaveWarned.current) {
          autosaveWarned.current = true;
          setMessage("Autosave could not write to browser storage (it may be full). Save a project file to keep this work.");
        }
      }
    });
  }, [readWorkspace]);
  useEffect(() => {
    if (!workspaceReady.current) return;
    // Debounce 600ms after the last change, but cap the wait at 1.5s
    // from the first pending change: a burst of edits spaced under
    // 600ms apart (deck toggles, knob drags) must not starve autosave
    // indefinitely, or a reload right after loses the whole burst —
    // the pagehide flush races navigation and can be aborted.
    const now = performance.now();
    autosavePendingSince.current ??= now;
    const delay = Math.max(0, Math.min(600, autosavePendingSince.current + 1500 - now));
    window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current = window.setTimeout(flushAutosave, delay);
    return () => window.clearTimeout(autosaveTimer.current);
  }, [nodes, masterBpm, timeSignature, masterLimiter, masterEq, busy, colorGroups, scenes, performWidgets, flushAutosave]);
  useEffect(() => {
    const flush = () => { window.clearTimeout(autosaveTimer.current); flushAutosave(); };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [flushAutosave]);
  useEffect(() => {
    const clearCarriedTheme = () => {
      const carried = projectThemeRef.current;
      if (!carried) return;
      if (JSON.stringify(readThemes().colors) === JSON.stringify(carried.colors)) return;
      projectThemeRef.current = undefined;
      void saveWorkspace(readWorkspace()).catch(() => { /* autosave retries on next change */ });
    };
    window.addEventListener(themeEvent, clearCarriedTheme);
    return () => window.removeEventListener(themeEvent, clearCarriedTheme);
  }, [readWorkspace]);

  // Ctrl/Cmd+D: duplicate every selected card with its settings. References
  // between duplicated cards (routes, modulation, pattern cells, control,
  // tempo link) point at the copies; references to cards outside the
  // selection keep pointing at the originals.
  const cloneCards = useCallback((top: SoundThingNode[]): SoundThingNode[] => {
    // All nodes, not just the viewed level: a duplicated device's
    // descendants live on deeper levels and must copy with it.
    const all = nodesRef.current;
    const expandedIds = new Set(top.map((node) => node.id));
    for (const node of top) for (const descendant of deviceDescendants(all, node.id)) expandedIds.add(descendant);
    const expanded = all.filter((node) => expandedIds.has(node.id));
    const ids = new Map(expanded.map((node) => [node.id, crypto.randomUUID()]));
    const remap = (id: string) => ids.get(id) ?? id;
    const clone = <T,>(value: T): T => value === undefined ? value : structuredClone(value);
    const topIds = new Set(top.map((node) => node.id));
    return expanded.map((original) => ({
      ...original,
      id: ids.get(original.id)!,
      selected: topIds.has(original.id),
      dragging: false,
      measured: topIds.has(original.id) ? original.measured : undefined,
      position: topIds.has(original.id)
        ? { x: original.position.x + 48, y: original.position.y + 48 } : original.position,
      data: {
        ...original.data,
        bookmarks: clone(original.data.bookmarks),
        instrument: clone(original.data.instrument),
        rack: clone(original.data.rack),
        parts: clone(original.data.parts),
        overdubs: clone(original.data.overdubs),
        overdubSource: original.data.overdubSource?.startsWith("card:")
          ? `card:${remap(original.data.overdubSource.slice(5))}` as OverdubSource : original.data.overdubSource,
        crossfader: original.data.crossfader && { ...original.data.crossfader,
          a: original.data.crossfader.a.map(remap), b: original.data.crossfader.b.map(remap) },
        morph: original.data.morph && remapMorph(original.data.morph, remap),
        macroXy: original.data.macroXy && remapMacroXy(original.data.macroXy, remap),
        creation: clone(original.data.creation),
        effect: clone(original.data.effect),
        modulator: clone(original.data.modulator),
        device: original.data.device ? remapDevice(clone(original.data.device), remap) : undefined,
        deviceParentId: original.data.deviceParentId && ids.has(original.data.deviceParentId)
          ? ids.get(original.data.deviceParentId) : undefined,
        tempo: original.data.tempo ? { ...original.data.tempo,
          linkReferenceId: original.data.tempo.linkReferenceId ? remap(original.data.tempo.linkReferenceId) : undefined } : undefined,
        pattern: original.data.pattern ? { ...clone(original.data.pattern), columns: original.data.pattern.columns.map((column) => ({
          ...column, cells: column.cells.map((cell) => ({ ...cell, cardId: cell.cardId ? remap(cell.cardId) : null })),
        })) } : undefined,
        patternCells: undefined,
        sequencer: original.data.sequencer ? { ...clone(original.data.sequencer),
          rows: original.data.sequencer.rows.map((row) => ({ ...row, cardId: remap(row.cardId), steps: [...row.steps],
            effect: row.effect ? { ...row.effect, locks: row.effect.locks ? [...row.effect.locks] : undefined,
              sendSourceId: row.effect.sendSourceId ? remap(row.effect.sendSourceId) : undefined } : undefined })) } : undefined,
        linkedTransform: remapLinkedTransform(clone(original.data.linkedTransform), remap),
        takes: clone(original.data.takes),
        ownSequence: original.data.ownSequence ? { ...clone(original.data.ownSequence),
          rows: original.data.ownSequence.rows.map((row) => ({ ...row, cardId: remap(row.cardId),
            steps: [...row.steps], roll: row.roll?.map((note) => ({ ...note })) })) } : undefined,
        sequencePlaying: undefined,
        sequenceStep: undefined,
        modulationTargets: clone(original.data.modulationTargets)?.map((target) => ({ ...target, targetId: remap(target.targetId) })),
        outputEffectIds: original.data.outputEffectIds?.map(remap),
        noteOutputIds: original.data.noteOutputIds?.map(remap),
        controlSourceId: original.data.controlSourceId ? remap(original.data.controlSourceId) : undefined,
        solo: undefined,
        midiBindings: undefined,
        midiCcBindings: undefined,
        playing: false,
        paused: false,
      },
    }));
  }, []);

  const duplicateSelected = useCallback(() => {
    const openId = openDevicePathRef.current.at(-1);
    const selected = nodesRef.current.filter((node) => node.selected
      && (node.data.deviceParentId ?? undefined) === openId);
    if (!selected.length || operationInProgress.current) return;
    const copies = cloneCards(selected);
    const topIds = new Set(copies.filter((copy) => copy.selected).map((copy) => copy.id));
    editNodes((current) => copies.reduce(
      (nodes, copy) => topIds.has(copy.id) ? appendCard(nodes, copy) : [...nodes, copy],
      current.map((node) => node.selected ? { ...node, selected: false } : node),
    ));
  }, [cloneCards, editNodes]);

  const duplicate = useCallback((id: string, keepSettings = false) => {
    const original = nodesRef.current.find((node) => node.id === id);
    if (!original) return;
    if (keepSettings && original.selected && nodesRef.current.some(node => node.selected && node.id !== id)) {
      duplicateSelected();
      return;
    }
    if (original.data.device) {
      const copies = cloneCards([original]);
      const topId = copies.find((copy) => copy.selected)?.id;
      editNodes((current) => copies.reduce(
        (nodes, copy) => copy.id === topId ? appendCard(nodes, copy) : [...nodes, copy],
        current.map((node) => node.selected ? { ...node, selected: false } : node),
      ));
      return;
    }
    const copy: SoundThingNode = {
      ...original,
      id: crypto.randomUUID(),
      selected: original.data.rack ? false : original.selected,
      position: { x: original.position.x + (original.measured?.width ?? wideCardWidth) + 40, y: original.position.y + 45 },
      data: {
        ...original.data,
        deviceParentId: undefined,
        ...(keepSettings ? {} : { playbackRate: 1, volumeDb: -6, loop: false, bookmarks: undefined, samplePitch: undefined, loopCrossfadeMs: undefined }),
        tempo: original.data.tempo ? { ...original.data.tempo, linkReferenceId: undefined, linkRatio: undefined } : undefined,
        solo: undefined,
        midiBindings: undefined,
        midiCcBindings: undefined,
        patternCells: undefined,
        sequencePlaying: undefined,
        sequenceStep: undefined,
        playing: false,
        paused: false,
      },
    };
    if (copy.data.ownSequence) copy.data.ownSequence = { ...structuredClone(copy.data.ownSequence),
      rows: copy.data.ownSequence.rows.map((row) => ({ ...row, cardId: copy.id })) };
    // A selected copy becomes the only selection (like duplicateSelected
    // and every other append): leaving the original selected too made
    // the keys/MIDI receiver ambiguous, so neither card played.
    editNodes((current) => appendCard(copy.selected
      ? current.map((node) => node.selected ? { ...node, selected: false } : node)
      : current, copy));
  }, [cloneCards, editNodes, duplicateSelected]);

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing
        || (event.target instanceof Element && event.target.closest("input:not([type=range]), select, textarea, [contenteditable]"))) return;
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        if (!event.repeat) selectAllCards();
      } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "d") {
        event.preventDefault();
        if (!event.repeat) duplicateSelected();
      } else if (event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        if (!event.repeat) zoomToSelection();
      } else if (event.key === "?" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        setShortcutsOpen((open) => !open);
      } else if (event.key === "Escape") {
        setShortcutsOpen(false);
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [duplicateSelected, selectAllCards, zoomToSelection]);

  // Sample and instrument are one card; this legacy action now just
  // duplicates the merged card (kept for playground compatibility).
  const createInstrument = useCallback((id: string) => {
    const original = nodesRef.current.find((node) => node.id === id);
    if (!original || !original.data.sourceId || original.data.rack || original.data.pattern || original.data.sequencer || operationInProgress.current) return;
    const copy: SoundThingNode = {
      id: crypto.randomUUID(), type: "soundThing", selected: true,
      position: { x: original.position.x + (original.measured?.width ?? wideCardWidth) + 40, y: original.position.y + 45 },
      data: { ...original.data, instrument: original.data.instrument ?? defaultInstrument,
        midiBindings: undefined,
        midiCcBindings: undefined, playing: false, paused: false },
    };
    editNodes((current) => appendCard(current.map((node) => node.selected ? { ...node, selected: false } : node), copy));
    setMessage("");
  }, [editNodes]);

  const createRack = useCallback(async (id: string) => {
    const original = nodesRef.current.find((node) => node.id === id);
    if (!original || original.data.rack || original.data.pattern || original.data.sequencer || operationInProgress.current) return;
    const { sourceId, sampleStart, sampleEnd, tempo } = original.data;
    const audio = await ensureAudioSource(sourceId);
    if (!audio) { setMessage("The source audio could not be loaded."); return; }
    const range = normalizePlaybackSettings({ sampleStart, sampleEnd }, audio.duration);
    const initial = normalizeDrumRack(undefined, range.sampleStart, range.sampleEnd);
    // Inherit the sample card's BPM: actual tempo (stated, else derived
    // from the loop length, else master) and the tempo it was playing
    // at (BPM knob / SYNC), plus Stretch — pads sound as the card did.
    initial.bpm = tempo?.originalBpm
      ?? (original.data.loop ? deriveLoopTempo(range.sampleEnd - range.sampleStart, masterBpmRef.current)?.originalBpm : undefined)
      ?? masterBpmRef.current;
    const inheritedPlayback = initial.bpm * cardTempoRate(original.data, masterBpmRef.current);
    if (Math.abs(inheritedPlayback - initial.bpm) > 0.001) initial.playbackBpm = Number(inheritedPlayback.toFixed(2));
    if (original.data.stretch) initial.stretch = true;
    const rack = sliceRack(initial, range.sampleStart, range.sampleEnd, audio);
    const copy: SoundThingNode = {
      id: crypto.randomUUID(), type: "soundThing", selected: true,
      position: { x: original.position.x + (original.measured?.width ?? wideCardWidth) + 40, y: original.position.y + 45 },
      data: { ...original.data, ...range, duration: audio.duration, volumeDb: original.data.volumeDb, tempo: undefined, instrument: undefined, samplePitch: undefined,
        fadeIn: undefined, fadeOut: undefined, fadeInCurve: undefined, fadeOutCurve: undefined, loopCrossfadeMs: undefined, sectionAutomation: undefined, spectralEdits: undefined,
        parts: undefined, overdubs: undefined, midiBindings: undefined,
        overdubSource: undefined, rack, playing: false, paused: false },
    };
    editNodes((current) => appendCard(current.map((node) => node.selected ? { ...node, selected: false } : node), copy));
  }, [editNodes]);

  const updateRack = useCallback((id: string, rack: DrumRackSettings, bookmarksOnly = false) => {
    const data = nodesRef.current.find(node => node.id === id)?.data;
    if (data?.rack && sameRackVoiceSettings(data.rack, rack)) updateDrumRackMix({ ...data, id, rack });
    else if (!bookmarksOnly) stopDrumRack(id);
    editNodes((current) => current.map((node) => node.id === id ? { ...node, data: { ...node.data, rack } } : node));
  }, [editNodes]);

  const changePadPage = useCallback((id: string, page: number) => {
    setNodes((current) => current.map((node) => node.id === id && node.data.padPage !== page
      ? { ...node, data: { ...node.data, padPage: page } } : node));
  }, [setNodes]);

  const appendOrEditParts = useCallback(async (id: string, parts: AudioRegion[], incoming?: {
    part: AudioRegion; fades: SampleFades; baseFades?: SampleFades;
  }) => {
    if (parts.length === 0 || parts.length + Number(Boolean(incoming)) > maxParts) { setMessage(`A card can hold up to ${maxParts} regions.`); return; }
    if (!beginOperation("Combining regions…")) return;
    try {
      if (incoming) {
        const added = await renderDraggedFades(incoming.part, incoming.fades);
        if (!added) return;
        if (incoming.baseFades) {
          const base = await renderDraggedFades(parts[0], incoming.baseFades);
          if (!base) return;
          parts = [base, ...parts.slice(1), added];
        } else parts = [...parts, added];
      }
      await Promise.all(parts.map((part) => ensureAudioSource(part.sourceId)));
      const audio = await manageAudio(await renderParts(parts, getDecodedAudio), "Combined regions.wav");
      if (!audio) return;
      stopSoundThing(id);
      editNodes((current) => current.map((node) => node.id === id ? {
        ...node, data: { ...node.data, ...audio, ...normalizePlaybackSettings({ playbackRate: node.data.playbackRate, volumeDb: node.data.volumeDb, loop: node.data.loop }, audio.duration),
          ...(incoming?.baseFades && { fadeIn: undefined, fadeOut: undefined, fadeInCurve: undefined, fadeOutCurve: undefined }), parts, overdubs: undefined, tempo: undefined, playing: false, paused: false },
      } : node));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not combine the regions.");
    } finally { finishOperation(); }
  }, [beginOperation, finishOperation, editNodes]);

  // Virtualized rendering means a card placed off-screen does not exist
  // in the DOM; bring a just-added card into view when placement (or
  // overlap avoidance) landed it outside the viewport.
  const revealCard = useCallback((id: string, onlyIfCulled = false) => {
    // Wait two frames: a just-added card is unmeasured, and guessing its
    // height (460) both misses short cards separated above the viewport
    // (Sequencer/Pattern are ~204 tall, so they looked partially visible
    // and stayed culled from the DOM, CI #308) and over-pans short cards
    // below it, pushing the previous card's header off-screen. React Flow
    // measures the card on its first render even off-screen, and the
    // measured-separation pass runs in the first frame, so by the second
    // frame position and height are real. Explicit add-card actions don't
    // pass onlyIfCulled: the user just asked for that card, so it gets
    // the minimum pan fully into view. Imports/Make-spawns keep the
    // user's viewport unless the card landed entirely off-screen.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const node = nodesRef.current.find((candidate) => candidate.id === id);
      if (!node) return;
      const top = flowToScreenPosition(node.position);
      const bottom = flowToScreenPosition({
        x: node.position.x + (node.measured?.width ?? defaultCardWidth),
        y: node.position.y + (node.measured?.height ?? 460),
      });
      // Measure the bars instead of assuming heights: the footer wraps
      // taller in Firefox, and a fixed 44px bottom margin left just-added
      // cards (Sequencer steps) underneath it.
      const bottomLimit = window.innerHeight
        - ((document.querySelector(".statusbar")?.getBoundingClientRect().height ?? 32) + 12);
      const visible = top.x >= 0 && top.y >= 0 && bottom.x <= window.innerWidth && bottom.y <= bottomLimit;
      // Wider sample cards (840px) mean a second card no longer fits
      // beside the first at zoom 1: panning to the new card culls the
      // one the user was working with (CI #460, 24 failures). On a
      // small canvas, fit everything instead of panning — zooming out
      // a little keeps every card rendered and reachable.
      const smallCanvas = nodesRef.current.filter((n) => !n.data.deviceParentId).length <= 8;
      const anyCulled = nodesRef.current.some((n) => {
        if (n.data.deviceParentId) return false;
        const t = flowToScreenPosition(n.position);
        const b = flowToScreenPosition({ x: n.position.x + (n.measured?.width ?? defaultCardWidth),
          y: n.position.y + (n.measured?.height ?? 460) });
        return b.x <= 0 || t.x >= window.innerWidth || b.y <= 0 || t.y >= window.innerHeight;
      });
      if (smallCanvas && (!visible || anyCulled)) {
        // Floor the fit above the overview band (full cards > 0.42):
        // with 840px sample cards a fit-all of three cards lands under
        // 0.40 and the just-added card arrives as an uneditable tile
        // (CI #532-#534 captured-pattern Sequencer). Slightly cropping
        // the far card beats tiling the new one.
        void fitView({ padding: 0.06, maxZoom: 1, minZoom: 0.43, duration: 0 });
        return;
      }
      if (visible) return;
      if (onlyIfCulled && bottom.x > 0 && top.x < window.innerWidth
        && bottom.y > 0 && top.y < window.innerHeight) return;
      // Pan the minimum needed to bring the card on screen. Centering it
      // pushes the cards the user was working with off-screen, where
      // virtualization culls them.
      const viewport = getViewport();
      const shiftX = top.x < 12 ? 12 - top.x
        : bottom.x > window.innerWidth - 12 ? window.innerWidth - 12 - bottom.x : 0;
      const shiftY = bottom.y - top.y > bottomLimit - 112 || top.y < 112 ? 112 - top.y
        : bottom.y > bottomLimit ? bottomLimit - bottom.y : 0;
      if (shiftX || shiftY) {
        void setViewport({ x: viewport.x + shiftX, y: viewport.y + shiftY, zoom: viewport.zoom }, { duration: 0 });
      }
    }));
  }, [fitView, flowToScreenPosition, getViewport, setViewport]);

  // Make sample card spawns a separate sample card beside the creation
  // card, which stays put (drawing/tool/knobs intact) so Alex can keep
  // playing around and make more. Creation knobs carry into the sample:
  // Level overrides the whole-audio default; Pitch/Pan/Width already live
  // on the node data and are copied with it.
  const spawnSampleCard = useCallback((id: string, audio: ManagedAudio, imageSound?: ImageSoundSettings) => {
    const original = nodesRef.current.find((node) => node.id === id);
    if (!original || original.data.sourceId || original.data.pattern || original.data.sequencer) return;
    const copy: SoundThingNode = {
      ...original,
      id: crypto.randomUUID(),
      selected: true,
      dragging: false,
      position: { x: original.position.x + (original.measured?.width ?? defaultCardWidth * 1.2) + 40, y: original.position.y + 45 },
      data: { ...original.data, ...wholeAudio(audio), volumeDb: original.data.volumeDb, imageSound,
        instrument: original.data.instrument ?? defaultInstrument,
        creation: undefined, midiBindings: undefined, loopRecording: undefined,
        solo: undefined, patternCells: undefined, playing: false, paused: false },
    };
    editNodes((current) => appendCard(current.map((node) => node.selected ? { ...node, selected: false } : node), copy));
    if (audio.detectedTempo) setMessage(`${tempoMessage(audio.detectedTempo)} Drag the beat marker to adjust.`);
    revealCard(copy.id, true);
  }, [editNodes, revealCard]);

  const writeCardAudio = useCallback(async (id: string, load: () => Promise<ManagedAudio | null>) => {
    if (captureActive.current?.cardId === id || !beginOperation("Preparing audio…")) return;
    try {
      const audio = await load();
      if (audio) spawnSampleCard(id, audio);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the sound.");
    } finally { finishOperation(); }
  }, [beginOperation, captureActive, finishOperation, spawnSampleCard]);

  // Creation edits update nodes directly (no undo entry per brush stroke);
  // autosave still captures them, and other edits snapshot the result.
  const changeCreation = useCallback((id: string, changes: Partial<CreationState>) => {
    setNodes((current) => current.map((node) => node.id === id && !node.data.sourceId && !node.data.pattern
      ? { ...node, data: { ...node.data, creation: normalizeCreationState({ ...defaultCreationState, ...node.data.creation, ...changes }) } }
      : node));
  }, [setNodes]);
  const stageCardFile = useCallback(async (id: string, file: File) => {
    if (captureActive.current?.cardId === id || !beginOperation("Preparing audio…")) return;
    try {
      if (isImageFile(file)) {
        const converted = await imageToSound(file, "spectrogram");
        const audio = await manageAudio(converted.wav, file.name.replace(/\.[^.]+$/, "") + ".wav");
        if (audio) spawnSampleCard(id, { ...audio, sourceName: file.name }, converted.settings);
        return;
      }
      const audio = await manageAudio(file, file.name);
      if (!audio) return;
      changeCreation(id, { tool: "file", staged: { sourceId: audio.sourceId, name: audio.sourceName,
        duration: audio.duration, waveform: audio.waveform,
        ...(audio.detectedTempo && { detectedTempo: audio.detectedTempo }) } });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the sound.");
    } finally { finishOperation(); }
  }, [beginOperation, captureActive, changeCreation, finishOperation, spawnSampleCard]);
  const makeStaged = useCallback((id: string) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    const staged = node?.data.creation?.staged;
    if (!node || !staged || operationInProgress.current) return;
    spawnSampleCard(id, { sourceId: staged.sourceId, sourceName: staged.name, duration: staged.duration,
      waveform: staged.waveform, ...(staged.detectedTempo && { detectedTempo: staged.detectedTempo }) });
  }, [spawnSampleCard]);
  const loadImpulse = useCallback(async (id: string, input: File | Exclude<ReverbImpulse, string>) => {
    if (!beginOperation("Loading impulse…")) return;
    try {
      let impulse: Exclude<ReverbImpulse, string>;
      if (input instanceof File) {
        const audio = await manageAudio(input, input.name);
        if (!audio) return;
        impulse = { sourceId: audio.sourceId, name: audio.sourceName, start: 0, end: audio.duration };
      } else impulse = input;
      editNodes((current) => current.map((node) => node.id === id && node.data.effect?.type === "reverb"
        ? { ...node, data: { ...node.data, effect: { ...node.data.effect, impulse } } } : node));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the impulse response.");
    } finally {
      finishOperation();
    }
  }, [beginOperation, editNodes, finishOperation]);
  const generateCardAudio = useCallback((id: string, shape: WaveShape, drawing: Float32Array, seconds: number, frequency: number) => {
    void writeCardAudio(id, async () => manageAudio(await generateWave(shape, drawing, seconds, frequency), `${shape === "Draw" ? "Drawn waveform" : shape}.wav`));
  }, [writeCardAudio]);

  const changeImageMode = useCallback(async (id: string, mode: ImageSoundMode) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.imageSound || node.data.imageSound.mode === mode || operationInProgress.current) return;
    if (!beginOperation("Converting picture…")) return;
    try {
      stop(id);
      const converted = await regenerateImageSound(node.data.imageSound, mode);
      const audio = await manageAudio(converted.wav, node.data.sourceName.replace(/\.[^.]+$/, "") + ".wav");
      if (!audio) return;
      editNodes((current) => current.map((entry) => entry.id === id ? {
        ...entry, data: { ...entry.data, sourceId: audio.sourceId, duration: audio.duration, waveform: audio.waveform,
          imageSound: converted.settings, parts: undefined, overdubs: undefined,
          ...normalizePlaybackSettings({ volumeDb: entry.data.volumeDb, loop: entry.data.loop }, audio.duration),
          playing: false, paused: false },
      } : entry));
      setMessage(`Picture converted: ${imageSoundModes.find((entry) => entry.value === mode)?.label}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not convert that picture.");
    } finally { finishOperation(); }
  }, [beginOperation, editNodes, finishOperation, stop]);

  const dropOnCard = useCallback(async (transfer: DataTransfer, id?: string, slot?: number) => {
    if (id === undefined || operationInProgress.current) return;
    const fromId = transfer.getData(cardAudioType);
    const file = transfer.files[0];
    const region = draggedRegion(nodesRef.current.find((node) => node.id === fromId)?.data, transfer);
    const into = nodesRef.current.find((node) => node.id === id)?.data;
    if (!into || captureActive.current?.cardId === id) return;
    if (into.pattern) {
      if (fromId) {
        const next = addPatternColumn(into.pattern, fromId);
        const cycle = patternSources.find(source => source.id === fromId)?.cycle;
        updatePattern(id, cycle && next !== into.pattern ? updatePatternCellBeats(next, into.pattern.columns.length, 0,
          cycle * patternBpm(into.pattern, masterBpm) / masterBpm) : next);
      }
      return;
    }
    if (into.effect) {
      const impulse = region ? { ...region.part, ...region.fades } : file;
      if (into.effect.type === "reverb" && impulse) await loadImpulse(id, impulse);
      return;
    }
    if (slot !== undefined && into.rack) {
      const rack = into.rack;
      if (slot >= rackPadCount(rack) || (fromId === id && readDraggedPad(transfer) === slot)
        || (!region && !file) || !beginOperation("Loading pad…")) return;
      try {
        const audio = region ? null : await manageAudio(file, file.name);
        const part = region?.part ?? (audio && { sourceId: audio.sourceId, name: audio.sourceName, start: 0, end: audio.duration });
        if (part) {
          const pad = rack.samples?.[slot] ?? rackSlice(rack, slot, into.sampleEnd);
          updateRack(id, { ...rack, samples: { ...rack.samples, [slot]: {
            ...part, ...padVoiceSettings(pad), ...region?.fades, volumeDb: pad?.volumeDb ?? 0, choke: pad?.choke ?? 0,
          } } });
        }
      } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load pad audio."); }
      finally { finishOperation(); }
      return;
    }
    if (into.rack || fromId === id) return;
    if (region) {
      if (into.sourceId) {
        await appendOrEditParts(id, into.parts ?? [selectedRegion(into)], {
          part: region.part, fades: region.fades, baseFades: into.parts ? undefined : normalizeSampleFades(into),
        });
      } else {
        cancelMidiLearning(id);
        editNodes((current) => current.map((node) => node.id === id ? {
          ...node, data: { ...node.data, sourceId: region.part.sourceId, sourceName: region.part.name, duration: region.duration,
            waveform: region.waveform, creation: undefined, midiBindings: undefined, loopRecording: undefined,
            ...normalizePlaybackSettings({ sampleStart: region.part.start, sampleEnd: region.part.end, ...region.fades, ...region.playback }, region.duration) },
        } : node));
      }
    } else if (file && !into.sourceId) {
      // Stage the dropped file on the New Sound card; Make sample card converts.
      await stageCardFile(id, file);
    }
    else if (file) setMessage("Drop files on a blank card, drum pad, or the canvas.");
  }, [appendOrEditParts, beginOperation, cancelMidiLearning, captureActive, finishOperation, stageCardFile, loadImpulse, editNodes, updatePattern, updateRack]);

  const editSoundAudio = useCallback(async (id: string, edit: AudioEdit, slot?: number) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.sourceId) return;
    const { data } = node;
    const { rack } = data;
    const sample = slot === undefined ? undefined : rack?.samples?.[slot];
    const pad = slot === undefined || !rack ? undefined : sample ?? rackSlice(rack, slot, data.sampleEnd);
    const status = typeof edit === "object" && "drawPoints" in edit ? "Drawing audio…" : edit === "normalize" ? "Normalizing audio…" : edit === "reverse" ? "Reversing audio…" : edit === "trim-silence" ? "Trimming silence…" : edit === "keep-selection" ? "Keeping selection…"
      : "silenceSelection" in edit ? "Silencing audio…" : "Adding a gap…";
    if ((rack && (!pad || edit === "keep-selection")) || !beginOperation(status)) return;
    cancelOverdub(id);
    try {
      const keepParts = !rack;
      const sourceId = sample?.sourceId ?? data.sourceId;
      const originalName = sample?.name ?? data.sourceName;
      const original = await ensureAudioSource(sourceId);
      if (!original) throw new Error("The audio source could not be loaded.");
      const trim = selectedRegion(data);
      const padRange = pad && rack && slot !== undefined ? {
        sourceId, name: originalName, start: pad.start,
        end: Math.min(original.duration, pad.end),
      } : undefined;
      const full = padRange ?? { ...trim, start: 0, end: original.duration };

      function applyAudio(audio: ManagedAudio, parts?: AudioRegion[], settings?: PlaybackSettings, beatOrigin = data.tempo?.beatOrigin) {
        if (rack && pad && slot !== undefined) {
          updateRack(id, { ...rack, samples: { ...rack.samples, [slot]: {
            ...padVoiceSettings(pad), sourceId: audio.sourceId, name: audio.sourceName, start: 0, end: audio.duration, volumeDb: pad.volumeDb, choke: pad.choke,
          } } });
        } else {
          stopSoundThing(id);
          const tempo = data.tempo && { ...data.tempo, beatOrigin: isBeatOrigin(beatOrigin, audio.duration) ? beatOrigin : undefined };
          editNodes((current) => current.map((entry) => entry.id === id ? {
            ...entry, data: { ...entry.data, ...audio, ...settings, parts: parts?.length ? parts : undefined,
              tempo, overdubs: undefined, playing: false, paused: false },
          } : entry));
        }
      }

      if (edit === "trim-silence") {
        const selection = padRange ?? trim;
        const channels = Array.from({ length: original.numberOfChannels }, (_, index) => original.getChannelData(index));
        const trimmed = trimSilenceRange(channels, original.sampleRate, selection.start, selection.end);
        if (!trimmed) { setMessage("No silence to trim at either end."); return; }
        const audio = await manageAudio(renderAudioRange(original, trimmed.start, trimmed.end), originalName);
        if (!audio) return;
        if (rack) { applyAudio(audio); return; }
        const parts = data.parts && rebaseAudioParts(data.parts, audio.sourceId, trimmed.start, audio.duration, false, original.sampleRate);
        const origin = data.tempo?.beatOrigin;
        applyAudio(audio, parts, normalizePlaybackSettings({
          ...data, sampleStart: 0, sampleEnd: audio.duration,
          loopStart: Math.max(0, data.loopStart - trimmed.start), loopEnd: Math.min(audio.duration, data.loopEnd - trimmed.start),
          sectionAutomation: shiftSectionAutomation(data.sectionAutomation, -trimmed.start, audio.duration),
          spectralEdits: shiftSpectralEdits(data.spectralEdits, -trimmed.start, audio.duration),
        }, audio.duration), origin === undefined ? undefined : Math.max(0, origin - trimmed.start));
        return;
      }

      if (edit === "normalize") {
        const selection = padRange ?? trim;
        // A pad normalizes its section in place: render the whole source
        // with only that section scaled, so a slice stays a slice on the
        // same pad (no new loaded pad) and neighbors are untouched.
        const wav = rack && pad
          ? renderNormalizedAudio(original, selection.start, selection.end, 0, original.duration)
          : renderNormalizedAudio(original, selection.start, selection.end, full.start, full.end);
        if (!wav) {
          setMessage("The selected audio is silent.");
          return;
        }
        const audio = await manageAudio(wav, originalName);
        if (!audio) return;
        if (rack && pad && slot !== undefined) {
          stopDrumRack(id);
          if (sample) {
            updateRack(id, { ...rack, samples: { ...rack.samples,
              [slot]: { ...sample, sourceId: audio.sourceId, name: audio.sourceName } } });
          } else {
            const parts = data.parts && rebaseAudioParts(data.parts, audio.sourceId, 0, audio.duration, false, original.sampleRate);
            editNodes((current) => current.map((entry) => entry.id === id ? {
              ...entry, data: { ...entry.data, sourceId: audio.sourceId, duration: audio.duration,
                waveform: audio.waveform, parts: parts?.length ? parts : undefined },
            } : entry));
          }
          return;
        }
        // The combined render already includes the clip boundaries and their rendered fades.
        const parts = data.parts && rebaseAudioParts(data.parts, audio.sourceId, 0, audio.duration, false, original.sampleRate);
        applyAudio(audio, parts);
        return;
      }

      if (typeof edit === "string") {
        const reverse = edit === "reverse";
        const range = reverse ? full : trim;
        const audio = await manageAudio(renderAudioRange(original, range.start, range.end, reverse), originalName);
        if (!audio) return;
        const parts = data.parts && rebaseAudioParts(data.parts, audio.sourceId, range.start, audio.duration, reverse, original.sampleRate);
        const region = reverse ? {
          sampleStart: audio.duration - data.sampleEnd, sampleEnd: audio.duration - data.sampleStart,
          loopStart: audio.duration - data.loopEnd, loopEnd: audio.duration - data.loopStart,
        } : { sampleStart: 0, sampleEnd: audio.duration, loopStart: data.loopStart - trim.start, loopEnd: data.loopEnd - trim.start };
        const origin = data.tempo?.beatOrigin;
        const nextOrigin = origin === undefined ? undefined
          : reverse ? Math.max(0, audio.duration - origin - 1 / original.sampleRate) : origin - range.start;
        applyAudio(audio, parts, normalizePlaybackSettings({ ...data, ...region,
          sectionAutomation: reverse ? reverseSectionAutomation(data.sectionAutomation, audio.duration)
            : shiftSectionAutomation(data.sectionAutomation, -range.start, audio.duration),
          spectralEdits: reverse ? reverseSpectralEdits(data.spectralEdits, audio.duration)
            : shiftSpectralEdits(data.spectralEdits, -range.start, audio.duration) }, audio.duration), nextOrigin);
        return;
      }

      if ("drawPoints" in edit) {
        const wav = renderDrawnAudio(original, edit.drawPoints, full.start, full.end);
        const edited = await manageAudio(wav, originalName);
        if (!edited) return;
        const parts = data.parts && rebaseAudioParts(data.parts, edited.sourceId, 0, edited.duration, false, original.sampleRate);
        applyAudio(edited, parts);
        return;
      }

      if ("silenceSelection" in edit) {
        const selection = padRange ?? trim;
        const wav = renderSilencedAudio(original, selection.start, selection.end, edit.smoothEdges, full.start, full.end);
        const edited = await manageAudio(wav, originalName);
        if (!edited) return;
        const parts = data.parts && await silenceClips(data.parts, trim.start, trim.end, edit.smoothEdges);
        if (data.parts && !parts) return;
        applyAudio(edited, parts);
        return;
      }

      const silence = createSilence(edit.lengthMs, original.sampleRate);
      const name = `Silence · ${edit.lengthMs} ms`;
      const gap: AudioRegion = { sourceId: "", name, start: 0, end: silence.duration };
      const sourceParts = data.parts ?? [full];
      const split = "afterRegion" in edit ? { parts: sourceParts, after: edit.afterRegion }
        : edit.at === full.end ? { parts: sourceParts, after: sourceParts.length - 1 }
        : splitSequenceForSilence(sourceParts, edit.at - full.start);
      let parts = joinWithSilence(split.parts, split.after, gap, edit.smoothEdges);

      if (keepParts) {
        const stored = await manageAudio(encodeWave([silence.getChannelData(0)], silence.sampleRate), name);
        if (!stored) return;
        parts = parts.map((part) => part === gap ? { ...part, sourceId: stored.sourceId, end: stored.duration } : part);
      }
      await Promise.all(parts.map((part) => ensureAudioSource(part.sourceId)));
      const wav = await renderParts(parts, (sourceId) => sourceId === "" ? silence : getDecodedAudio(sourceId), original.sampleRate);
      const audio = await manageAudio(wav, originalName);
      if (!audio) return;
      const origin = data.tempo?.beatOrigin;
      const rate = original.sampleRate;
      const gapStart = split.parts.slice(0, split.after + 1).reduce((seconds, part) => {
        const source = getDecodedAudio(part.sourceId);
        return seconds + Math.max(1, Math.round((Math.min(source?.duration ?? part.end, part.end) - part.start) * rate)) / rate;
      }, 0);
      const nextOrigin = origin !== undefined && origin >= gapStart ? origin + gap.end : origin;
      const selection = rangeAfterGap(data.sampleStart, data.sampleEnd, gapStart, gap.end, rate);
      const loopRange = rangeAfterGap(data.loopStart, data.loopEnd, gapStart, gap.end, rate);
      applyAudio(audio, keepParts ? parts : undefined, normalizePlaybackSettings({
        ...data, sampleStart: selection.start, sampleEnd: selection.end,
        loopStart: loopRange.start, loopEnd: loopRange.end,
        sectionAutomation: data.sectionAutomation && (() => {
          const section = rangeAfterGap(data.sectionAutomation.start, data.sectionAutomation.end, gapStart, gap.end, rate);
          return { ...data.sectionAutomation, start: section.start, end: section.end };
        })(),
        spectralEdits: shiftSpectralEditsAfter(data.spectralEdits, gapStart, gap.end, audio.duration),
      }, audio.duration), nextOrigin);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not edit the audio.");
    } finally { finishOperation(); }
  }, [beginOperation, cancelOverdub, editNodes, finishOperation, updateRack]);

  const playPad = useCallback(async (id: string, index: number, pitch?: number, velocity = 1) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    const rack = node?.data.rack;
    if (!rack || operationInProgress.current) return;
    try {
      await Promise.all([resumeAudioEngine(),
        node.data.sourceId ? ensureAudioSource(node.data.sourceId).catch(() => undefined) : undefined]);
      const current = nodesRef.current.find((entry) => entry.id === id)?.data;
      if (current?.rack && !operationInProgress.current) {
        captureEvent(id, { pad: index, velocity });
        return triggerDrumPad({ ...current, id, rack: current.rack }, index, velocity, pitch);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not play the pad.");
    }
  }, [captureEvent]);

  const padsToCardRef = useRef<(id: string, position?: { x: number; y: number }) => Promise<void>>(async () => {});
  const makeNode = useCallback((stored: StoredSoundThing): SoundThingNode => {
    const normalized = normalizeStoredSoundThing(stored);
    const settings = normalizePlaybackSettings(normalized, normalized.duration);
    return {
      id: normalized.id,
      type: "soundThing",
      position: normalized.position,
      data: {
        sourceId: normalized.sourceId,
        sourceName: normalized.sourceName,
        color: normalized.color, bookmarks: normalized.bookmarks, pan: normalized.pan, width: normalized.width,
        muted: normalized.muted, solo: normalized.solo, scenePinned: normalized.scenePinned,
        crossfader: normalized.crossfader, morph: normalized.morph, macroXy: normalized.macroXy, xyMode: normalized.xyMode, stretch: normalized.stretch,
        samplePitch: normalized.samplePitch ?? (normalized.instrument?.tune || undefined),
        onCardChange: changeCard,
        duration: normalized.duration,
        waveform: normalized.waveform,
        ...settings,
        instrument: normalized.sourceId && !normalized.rack && !normalized.pattern && !normalized.sequencer && !normalized.device
          ? normalizeInstrumentSettings({ ...normalized.instrument, tune: undefined }) : undefined,
        rack: normalized.rack,
        parts: normalized.parts,
        overdubs: normalized.overdubs,
        overdubSource: normalized.overdubSource,
        overdubMode: normalized.overdubMode,
        midiBindings: normalized.midiBindings,
        loopRecording: normalized.loopRecording,
        pattern: normalized.pattern,
        sequencer: normalized.sequencer,
        ownSequence: normalized.ownSequence,
        linkedTransform: normalized.linkedTransform,
        creation: normalized.creation,
        live: normalized.live,
        takes: normalized.takes,
        multisample: normalized.multisample,
        drift: normalized.drift,
        imageSound: normalized.imageSound,
        device: normalized.device,
        deviceParentId: normalized.deviceParentId,
        tempo: normalized.tempo,
        playing: false,
        paused: false,
        onPlay: play,
        onPause: pause,
        onStop: stop,
        onUndoOverdub: undoOverdub,
        onOverdub: overdub,
        onOverdubSource: setOverdubSource,
        onOverdubMode: setOverdubMode,
        onExtractLayer: (id: string) => void extractLayer(id),
        onLoopRecordingChange: changeLoopRecording,
        onDuplicate: duplicate,
        onCreateInstrument: createInstrument,
        onCreateRack: createRack,
        onMakeSynth: (id: string) => void makeSynth(id),
        onSynthReanalyze: (id: string) => void synthReanalyze(id),
        onSynthAudition: (id: string, which: "original" | "synth") => void synthAudition(id, which),
        onRackChange: updateRack,
        onPadPlay: playPad,
        onPadsToCard: (rackId: string) => { void padsToCardRef.current(rackId); },
        onPadPage: changePadPage,
        onAudioDrop: dropOnCard,
        onStageFile: (id: string, file: File) => void stageCardFile(id, file),
        onMakeStaged: makeStaged,
        onCreationChange: changeCreation,
        onGenerate: generateCardAudio,
        onPartsChange: appendOrEditParts,
        onAudioEdit: editSoundAudio,
        onArm: toggleArm,
        onInstrumentChange: updateInstrument,
        onPianoError: setMessage,
        onTempoChange: updateTempo,
        onSettingsChange: updateSettings,
        onEffectChange: updateEffect,
        onLoadImpulse: loadImpulse,
        onPatternChange: updatePattern,
        stepProgress: (id: string, lane: number) => {
          const step = patternRuns.current.get(id)?.columns[lane];
          if (step?.startedAt === undefined) return 0;
          return Math.max(0, Math.min(1, (performance.now() - step.startedAt) / (step.nextAt - step.startedAt)));
        },
        onPatternPlay: (patternId: string, startCell?: number) => {
          if (patternRuns.current.has(patternId)) stopPattern(patternId);
          void playPattern(patternId, false, startCell);
        },
        onPatternStop: stopPattern,
        onPatternLaunchLane: (patternId: string, lane: number) => {
          const node = nodesRef.current.find((entry) => entry.id === patternId);
          const pattern = node?.data.pattern;
          if (!pattern?.columns[lane]) return;
          const run = patternRuns.current.get(patternId);
          if (run) {
            // Quantized clip-launch: queue a relaunch from the lane's
            // Clip start at its next segment boundary; other lanes
            // keep playing. Pressing again cancels the queue.
            const columnRun = run.columns[lane];
            if (!columnRun) return;
            columnRun.pendingLaunch = !columnRun.pendingLaunch;
            setPatternQueuedLane(patternId, lane, columnRun.pendingLaunch);
            if (pattern.columns[lane].stopped) {
              updatePattern(patternId, { ...pattern, columns: pattern.columns.map((column, at) =>
                at === lane ? { ...column, stopped: undefined } : column) });
            }
            return;
          }
          updatePattern(patternId, { ...pattern, columns: pattern.columns.map((column, at) =>
            ({ ...column, stopped: at === lane ? undefined : true })) });
          const start = chainRange(pattern, pattern.columns[lane]).start;
          window.setTimeout(() => void playPattern(patternId, false, start), 30);
        },
        onPatternLaunchAll: (patternId: string) => {
          const node = nodesRef.current.find((entry) => entry.id === patternId);
          const pattern = node?.data.pattern;
          if (!pattern?.columns.length) return;
          const run = patternRuns.current.get(patternId);
          if (run) {
            // Launch-all while playing: every lane relaunches from
            // its Clip start at its own next segment boundary.
            run.columns.forEach((columnRun, lane) => {
              columnRun.pendingLaunch = true;
              setPatternQueuedLane(patternId, lane, true);
            });
            if (pattern.columns.some((column) => column.stopped)) {
              updatePattern(patternId, { ...pattern, columns: pattern.columns.map((column) =>
                ({ ...column, stopped: undefined })) });
            }
            return;
          }
          updatePattern(patternId, { ...pattern, columns: pattern.columns.map((column) =>
            ({ ...column, stopped: undefined })) });
          window.setTimeout(() => void playPattern(patternId, false, undefined, true), 30);
        },
        onPatternLaunchRow: (patternId: string, row: number) => {
          const node = nodesRef.current.find((entry) => entry.id === patternId);
          const pattern = node?.data.pattern;
          if (!pattern?.columns.length) return;
          updatePattern(patternId, { ...pattern, mode: "launch",
            launchRow: row > 0 ? row : undefined });
          const run = patternRuns.current.get(patternId);
          if (!run) {
            window.setTimeout(() => void playPattern(patternId), 30);
            return;
          }
          // Ableton-style: every lane switches to this row at its own
          // next segment boundary, then loops that step's whole card.
          run.columns.forEach((columnRun, lane) => {
            columnRun.pendingLaunchRow = row;
            setPatternQueuedLane(patternId, lane, true);
          });
        },
        onPatternCue: cuePatternExit,
        onSequencerChange: updateSequencer,
        onSequencerPlay: (sequencerId: string) => { void playSequencer(sequencerId); },
        onRollAudition: (cardId: string, midi: number, velocity: number) => {
          const sourceId = nodesRef.current.find((entry) => entry.id === cardId)?.data.sourceId;
          void Promise.all([resumeAudioEngine().catch(() => {}),
            sourceId ? ensureAudioSource(sourceId).catch(() => undefined) : undefined]).then(() => {
            const release = triggerPatternEntry(cardId, cardId, true, midi, velocity);
            if (release) window.setTimeout(() => { try { release(); } catch { /* voice gone */ } }, 450);
          }).catch(() => {});
        },
        onSequencerAudition: (sequencerId: string, rowIndex: number, midi?: number, velocity?: number) => {
          const row = nodesRef.current.find((entry) => entry.id === sequencerId)
            ?.data.sequencer?.rows[rowIndex];
          if (!row) return;
          void resumeAudioEngine().then(() => {
            const firstOn = row.steps.findIndex(Boolean);
            const release = triggerSequencerTarget(sequencerId, row.cardId,
              midi !== undefined ? { ...row, note: midi } : row,
              velocity ?? (firstOn >= 0 ? row.velocities?.[firstOn] : undefined) ?? 1);
            if (release) window.setTimeout(() => { try { release(); } catch { /* voice gone */ } },
              Math.max(250, stepSeconds(masterBpmRef.current) * 4000));
          }).catch(() => {});
        },
        onSequencerStop: stopSequencer,
        onRackSequencePlay: (rackId: string) => { void playRackSequence(rackId); },
        onRackSequenceStop: stopRackSequence,
        onDjNudge: djNudge,
        onDjBend: djBend,
        onDeckTempo: applyDeckTempo,
        onDeckNudge: deckNudge,
        onImageModeChange: (id: string, mode: ImageSoundMode) => void changeImageMode(id, mode),
        onRandomize: randomizeCard,
        onClearCard: clearCard,
        onMorph: handleMorph,
        onMacroXy: handleMacroXy,
        onLiveCapture: (id: string, bars: number, intoSelf?: boolean) => printRef.current?.(id, bars, intoSelf ? id : undefined),
        onTakesChange: (id: string, takes: TakesState | undefined) => void takesRef.current?.(id, takes),
        onTakeAudition: (id: string, takeId: string) => void auditionTakeRef.current?.(id, takeId),
        onMultisampleChange: (id: string, zones: MultisampleZone[] | undefined) => multisampleRef.current?.change(id, zones),
        onMultisampleAdd: (id: string, files: File[]) => void multisampleRef.current?.add(id, files),
        onMultisampleAudition: (id: string, zone: MultisampleZone) => void multisampleRef.current?.audition(id, zone),
        onDriftChange: (id: string, drift: LoopDrift | undefined) => editNodes((current) => current.map((node) =>
          node.id === id ? { ...node, data: { ...node.data, drift } } : node)),
        onLinkedTransform: (id: string, action: LinkedTransformAction) => linkedRef.current?.(id, action),
      },
    };
  }, [appendOrEditParts, changeCard, changeLoopRecording, changePadPage, createInstrument, createRack, dropOnCard, duplicate, editSoundAudio, generateCardAudio,
    loadImpulse, overdub, pause, play, playPad, randomizeCard, clearCard, handleMorph, handleMacroXy, playPattern, playRackSequence, playSequencer, setOverdubSource, stageCardFile, makeStaged, changeCreation, changeImageMode, stop, stopPattern, stopRackSequence, stopSequencer, djNudge, djBend, applyDeckTempo, deckNudge, toggleArm, undoOverdub, updateEffect, updateInstrument, updatePattern, updateRack, updateSequencer, updateSettings, updateTempo]);


  // Render every audible pad in order into one editable waveform card.
  const padsToCard = useCallback(async (id: string, position?: { x: number; y: number }) => {
    const original = nodesRef.current.find((node) => node.id === id);
    const rack = original?.data.rack;
    if (!original || !rack || operationInProgress.current) return;
    const sequence = rackPadSequence(rack, original.data.sampleEnd, original.data.sourceId);
    if (!sequence.length) { setMessage("This rack has no audible pads to render."); return; }
    if (!beginOperation("Rendering pads in order…")) return;
    try {
      await Promise.all(sequence.map((entry) => ensureAudioSource(entry.sourceId)));
      const wav = await renderSequence(sequence.map((entry) => ({
        sourceId: entry.sourceId, name: entry.name, start: entry.start, end: entry.end,
        gainDb: original.data.volumeDb + entry.volumeDb,
        playbackRate: 2 ** (entry.tune / 12),
        fadeInSeconds: entry.fadeIn, fadeOutSeconds: entry.fadeOut,
        fadeInCurve: entry.fadeInCurve, fadeOutCurve: entry.fadeOutCurve,
      })), getDecodedAudio);
      const audio = await manageAudio(wav, `${original.data.sourceName.replace(/\.[^.]+$/, "")} pads in order.wav`);
      if (!audio) return;
      // Keep the clip list (when it fits) so the waveform stays editable clip by clip.
      let elapsed = 0;
      const parts: AudioRegion[] = sequence.map((entry) => {
        const part = { sourceId: audio.sourceId, name: `Pad ${entry.index + 1} · ${entry.name}`, start: elapsed, end: elapsed + entry.seconds };
        elapsed += entry.seconds;
        return part;
      });
      const card = makeNode({ id: crypto.randomUUID(), sourceId: audio.sourceId, sourceName: audio.sourceName,
        duration: audio.duration, waveform: audio.waveform,
        ...normalizePlaybackSettings({ loop: true }, audio.duration),
        position: position ?? { x: original.position.x + (original.measured?.width ?? wideCardWidth) + 40, y: original.position.y + 45 } });
      editNodes((current) => appendCard(current.map((node) => node.selected ? { ...node, selected: false } : node),
        { ...card, selected: true, data: { ...card.data, parts: parts.length <= maxParts ? parts : undefined } }));
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not render the pads.");
    } finally { finishOperation(); }
  }, [beginOperation, editNodes, finishOperation]);

  padsToCardRef.current = padsToCard;
  const makeEffect = useCallback(({ id, name, position, settings, color, bookmarks, deviceParentId }: StoredEffect): SoundThingNode => {
    const node = makeNode({ id, sourceId: "", sourceName: name, color, bookmarks, deviceParentId, duration: 0, waveform: [], position,
      ...normalizePlaybackSettings({}, 0), mode: "empty" });
    return { ...node, data: { ...node.data, effect: settings } };
  }, [makeNode]);

  const makeModulator = useCallback(({ id, name, position, settings, color, bookmarks, deviceParentId }: StoredModulator): SoundThingNode => {
    const node = makeNode({ id, sourceId: "", sourceName: name, color, bookmarks, deviceParentId, duration: 0, waveform: [], position,
      ...normalizePlaybackSettings({}, 0), mode: "empty" });
    return { ...node, data: { ...node.data, modulator: settings } };
  }, [makeNode]);

  // Make synth (idea 8): analyze the selection (root, cycle harmonics,
  // envelope) and spawn an editable additive synth card beside the
  // original, which stays untouched.
  const makeSynth = useCallback(async (id: string) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node || !node.data.sourceId || node.data.rack || operationInProgress.current) return;
    try {
      const audio = await ensureAudioSource(node.data.sourceId);
      if (!audio) { setMessage("That audio is still loading — try Make synth again in a moment."); return; }
      const channels = Array.from({ length: audio.numberOfChannels }, (_, channel) => audio.getChannelData(channel));
      const analysis = analyzeSampleToSynth(channels, audio.sampleRate, node.data.sampleStart, node.data.sampleEnd);
      const base = node.data.sourceName.replace(/\.[^.]+$/, "");
      const card = makeEffect({ id: crypto.randomUUID(), name: `${base} synth`,
        position: { x: node.position.x + (node.measured?.width ?? wideCardWidth) + 40, y: node.position.y + 45 },
        settings: { ...analysis.settings, origin: { sourceId: node.data.sourceId,
          start: node.data.sampleStart, end: node.data.sampleEnd, cycle: 0 } },
        ...(node.data.color && { color: node.data.color }) });
      editNodes((current) => appendCard(current.map((entry) => entry.selected ? { ...entry, selected: false } : entry),
        { ...card, selected: true }));
      revealCard(card.id);
      setMessage(analysis.confident
        ? `Made synth from ${node.data.sourceName} — root ${noteName(analysis.settings.rootNote)} (${Math.round(analysis.frequency)} Hz). Original untouched; arm it and play.`
        : `Made synth from ${node.data.sourceName} — no clear pitch found, root set to ${noteName(analysis.settings.rootNote)}. Original untouched; arm it and play.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not make a synth from that card.");
    }
  }, [editNodes, makeEffect, revealCard]);

  // Manual root/cycle: re-extract the spectrum from the origin sample
  // at the card's root note and cycle offset, keeping envelope edits.
  const synthReanalyze = useCallback(async (id: string) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    const settings = node?.data.effect?.type === "synth" ? node.data.effect : undefined;
    if (!node || !settings?.origin || operationInProgress.current) return;
    try {
      const audio = await ensureAudioSource(settings.origin.sourceId);
      if (!audio) { setMessage("Origin audio is still loading — try again in a moment."); return; }
      const channels = Array.from({ length: audio.numberOfChannels }, (_, channel) => audio.getChannelData(channel));
      const analysis = analyzeSampleToSynth(channels, audio.sampleRate,
        settings.origin.start, settings.origin.end,
        { rootNote: settings.rootNote, cycle: settings.origin.cycle });
      editNodes((current) => current.map((entry) => entry.id === id && entry.data.effect?.type === "synth"
        ? { ...entry, data: { ...entry.data, effect: { ...entry.data.effect,
            harmonics: analysis.settings.harmonics, noise: analysis.settings.noise,
            transient: analysis.settings.transient, attackSamples: analysis.settings.attackSamples,
            attackSampleRate: analysis.settings.attackSampleRate } } }
        : entry));
      setMessage(`Re-analyzed at root ${noteName(settings.rootNote)}, cycle ${Math.round(settings.origin.cycle * 100)}%.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not re-analyze that synth.");
    }
  }, [editNodes]);

  // A/B audition at matched level: original selection vs synth root,
  // both normalized to the same RMS through the synth card output.
  const synthAudition = useCallback(async (id: string, which: "original" | "synth") => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    const settings = node?.data.effect?.type === "synth" ? node.data.effect : undefined;
    if (!node || !settings?.origin) return;
    await resumeAudioEngine().catch(() => {});
    const seconds = Math.min(4, Math.max(0.25, settings.origin.end - settings.origin.start));
    if (which === "synth") {
      synthNote(id, settings.rootNote, 0.9, true);
      window.setTimeout(() => synthNote(id, settings.rootNote, 0, false), seconds * 1000);
      return;
    }
    const audio = await ensureAudioSource(settings.origin.sourceId);
    if (!audio) { setMessage("Origin audio is still loading — try again in a moment."); return; }
    const start = Math.floor(settings.origin.start * audio.sampleRate);
    const end = Math.min(audio.length, start + Math.floor(seconds * audio.sampleRate));
    let sum = 0, peak = 0;
    const channel = audio.getChannelData(0);
    for (let index = start; index < end; index++) {
      sum += channel[index] ** 2;
      peak = Math.max(peak, Math.abs(channel[index]));
    }
    const rms = Math.sqrt(sum / Math.max(1, end - start));
    const gain = rms > 0 ? Math.min(0.25 / rms, peak > 0 ? 0.89 / peak : 1) : 1;
    auditionRegion(id, audio, settings.origin.start, settings.origin.start + seconds, gain);
  }, []);

  // Extract layer (idea 3): spawn the last recorded layer as its own
  // looping card; the original loop keeps the layer too. Layers recorded
  // since 0.207 carry their raw audio; older ones are recovered as
  // current-minus-previous over the recorded region.
  const extractLayer = useCallback(async (id: string) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    const last = node?.data.overdubs?.at(-1);
    if (!node || !last || operationInProgress.current) return;
    try {
      let audio: ManagedAudio | null;
      if (last.layerSourceId) {
        const buffer = await ensureAudioSource(last.layerSourceId);
        if (!buffer) { setMessage("That layer audio is still loading — try Extract layer again in a moment."); return; }
        const described = describeAudio(buffer);
        audio = { sourceId: last.layerSourceId, sourceName: "layer.wav", duration: described.duration, waveform: described.waveform };
      } else {
        const [current, previous] = await Promise.all([
          ensureAudioSource(node.data.sourceId), ensureAudioSource(last.sourceId)]);
        if (!current || !previous) { setMessage("That audio is still loading — try Extract layer again in a moment."); return; }
        const blob = extractLayerDifference(current, previous,
          last.regionStart ?? node.data.sampleStart, last.regionEnd ?? node.data.sampleEnd);
        if (!blob) { setMessage("Could not extract that layer."); return; }
        audio = await manageAudio(blob, "Overdub layer.wav");
        if (!audio) return;
      }
      const base = node.data.sourceName.replace(/\.[^.]+$/, "");
      const name = `${base} layer ${node.data.overdubs!.length}.wav`;
      const card = makeNode({
        id: crypto.randomUUID(), sourceId: audio.sourceId, sourceName: name,
        ...(node.data.color && { color: node.data.color }),
        duration: audio.duration, waveform: audio.waveform,
        position: { x: node.position.x + (node.measured?.width ?? wideCardWidth) + 40, y: node.position.y + 45 },
        ...normalizePlaybackSettings({ loop: true }, audio.duration),
        ...(node.data.tempo && { tempo: { originalBpm: node.data.tempo.originalBpm, sync: "off" as const, quantize: "none" as const } }),
      });
      editNodes((current) => appendCard(current.map((entry) => entry.selected ? { ...entry, selected: false } : entry),
        { ...card, selected: true }));
      revealCard(card.id);
      setMessage(`Extracted ${name} — the original loop keeps the layer; Undo last layer still removes it there.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not extract that layer.");
    }
  }, [editNodes, makeNode, revealCard]);

  // Print to Sound: right-click a card to capture its processed output
  // (downstream effects included, parallel Master send kept) into a new
  // sound card. Loops print one cycle after a warmup cycle so delay /
  // reverb tails are in steady state, plus the tail past the loop end.
  const printing = useRef(false);
  // targetId = re-render a linked print in place instead of spawning
  // a new card: same card, settings and link, fresh audio.
  const printToSound = useCallback(async (id: string, bars = 4, targetId?: string) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node || printing.current || operationInProgress.current) return;
    const { data } = node;
    const bpm = masterBpmRef.current;
    let cycle = 0;
    let loop = true;
    let tempoBpm = bpm;
    let start: (() => Promise<void> | void) | undefined;
    let stopPrinted: (() => void) | undefined;
    if (data.pattern) {
      const beats = patternTotalBeats(data.pattern);
      if (!beats) { setMessage("This Chain is empty — add a card before printing."); return; }
      tempoBpm = patternBpm(data.pattern, bpm);
      cycle = patternStepSeconds(beats, tempoBpm);
      start = () => playPattern(id);
      stopPrinted = () => stopPattern(id);
    } else if (data.sequencer) {
      if (!data.sequencer.rows.length) { setMessage("This Sequencer is empty — add a row before printing."); return; }
      cycle = data.sequencer.length * stepSeconds(bpm * (data.sequencer.clockRate ?? 1));
      start = () => playSequencer(id);
      stopPrinted = () => stopSequencer(id);
    } else if (data.rack?.sequence) {
      cycle = data.rack.sequence.length * stepSeconds(bpm * (data.rack.sequence.clockRate ?? 1));
      start = () => playRackSequence(id);
      stopPrinted = () => stopRackSequence(id);
    } else if (data.rack) {
      const sequence = rackPadSequence(data.rack, data.sampleEnd, data.sourceId);
      if (!sequence.length) { setMessage("This rack has no audible pads to print."); return; }
      cycle = sequence.reduce((sum, entry) => sum + entry.seconds, 0);
      loop = false;
      let release: (() => void) | undefined;
      start = () => { release = triggerPatternEntry(id, id); };
      stopPrinted = () => release?.();
    } else if (data.device) {
      if (!data.device.audioOutputs.length) { setMessage("This device has no audio outputs."); return; }
      cycle = 16 * 60 / bpm;
    } else if (data.live && isLiveInputRunning(id)) {
      // Live strip / Live tool: capture bars of the processed
      // output (live mixed with any sample on the card, downstream
      // effects included) at master tempo.
      cycle = bars * meterBeatsPerBar(timeSignatureRef.current) * 60 / bpm;
    } else if (data.effect) {
      // An effect prints whatever feeds it (Live Input Record loop
      // asks for one bar, Print for four) at master tempo.
      if (data.effect.type === "liveInput" && !isLiveInputRunning(id)) {
        setMessage("Start the Live Input first, then Record loop or Print to Sound — Monitor can stay off.");
        return;
      }
      cycle = bars * meterBeatsPerBar(timeSignatureRef.current) * 60 / bpm;
    } else if (data.sourceId) {
      const rate = cardTempoRate(data, bpm);
      const region = data.loop ? data.loopEnd - data.loopStart : data.sampleEnd - data.sampleStart;
      cycle = region / rate;
      loop = data.loop;
      tempoBpm = data.tempo ? loopPlaybackBpm(data, data.tempo, bpm) : bpm;
      start = () => play(id, data.sourceId, data, data.tempo);
      stopPrinted = () => stop(id);
    } else return;
    if (!(cycle > 0) || cycle > 120) { setMessage("That cycle is too long to print (over two minutes)."); return; }
    const routeNodes = nodesRef.current.map((entry) => ({ id: entry.id,
      outputEffectIds: entry.data.outputEffectIds, masterOutput: entry.data.masterOutput }));
    const roots = data.device?.audioOutputs ?? [id];
    const terminals = [...new Set(roots.flatMap(root => printTerminalIds(routeNodes, root)))];
    const chainIds = new Set(roots.flatMap(root => printChainIds(routeNodes, root)));
    const chainEffects = [...chainIds].flatMap((chainId) => {
      const effect = nodesRef.current.find((entry) => entry.id === chainId)?.data.effect;
      return effect ? [effect] : [];
    });
    const tail = printTailSeconds(chainEffects, bpm);
    const wasPlaying = Boolean(data.playing || data.sequencePlaying);
    // Live Input captures without Monitor: open a capture feed at the
    // Monitor level and hold the chain's Master sends silent for the
    // capture, so downstream effects print but nothing is heard (and
    // speakers cannot feed back). Monitor already on = audible as before.
    const liveCapture = data.effect?.type === "liveInput" || Boolean(data.live && isLiveInputRunning(id));
    const silentCapture = (data.effect?.type === "liveInput" && !data.effect.monitor)
      || Boolean(data.live && isLiveInputRunning(id) && !data.live.monitor);
    let restoreMaster: (() => void) | undefined;
    printing.current = true;
    setBusy(targetId ? `Re-rendering from ${data.sourceName}…` : `Printing ${data.sourceName}…`);
    // Re-rendering a linked print: the source is muted while Rendered
    // plays, so unmute it for the capture and restore after.
    const restoreMute = targetId && data.muted ? () => editNodes((current) => current.map(
      (entry) => entry.id === id ? { ...entry, data: { ...entry.data, muted: true } } : entry)) : undefined;
    if (restoreMute) {
      editNodes((current) => current.map((entry) => entry.id === id
        ? { ...entry, data: { ...entry.data, muted: undefined } } : entry));
      await new Promise((resolve) => window.setTimeout(resolve, 60));
    }
    try {
      if (!wasPlaying && start) await start();
      if (silentCapture) restoreMaster = muteMasterSends(terminals);
      if (liveCapture) beginLiveCapture(id);
      const warmup = loop && !data.effect && !data.device && !liveCapture ? cycle : 0;
      const { blob, peak } = await capturePrintedOutput(terminals, warmup, cycle + tail);
      if (peak < 0.0005) {
        setMessage(data.device ? "Play the device or feed it audio, then print again."
          : liveCapture ? "Live capture was silent — check the input level, Gate, Trim, and bypass, then try again."
          : data.effect
          ? "Nothing reached that effect while printing — play something through it, then print again."
          : "Print captured silence — check mute/solo and the card's output, then print again.");
        return;
      }
      const base = data.sourceName.replace(/\.[^.]+$/, "");
      const audio = await manageAudio(blob, `${base} print.wav`);
      if (!audio) return;
      const target = targetId ? nodesRef.current.find((entry) => entry.id === targetId) : undefined;
      if (target) {
        // Takes/comp live on the blank sound card (Alex's testing
        // ground), not on sample cards: a Live-tool capture from a
        // blank card (or a sound card that already has lanes) stacks
        // as a new take lane, newest take = comp. On a sample card
        // the same capture simply replaces the sample. (Linked-print
        // re-render into a different card keeps its old behaviour.)
        const intoSelf = target.id === id && !target.data.linkedTransform;
        const stacksTakes = intoSelf && (!target.data.sourceId || Boolean(target.data.takes));
        const droppedOldest = stacksTakes && (target.data.takes?.lanes.length ?? 0) >= maxTakes
          ? target.data.takes!.lanes[0].name : undefined;
        const lane: TakeLane = { id: crypto.randomUUID(),
          name: nextTakeName(target.data.takes),
          sourceId: audio.sourceId, duration: audio.duration, waveform: audio.waveform };
        const takes = stacksTakes ? appendTake(target.data.takes, lane) : target.data.takes;
        // Re-render in place: keep the card's name, mix, wires and
        // link; swap the audio and loop region for the fresh render.
        stop(target.id);
        editNodes((current) => current.map((entry) => entry.id === target.id ? { ...entry,
          selected: true,
          data: { ...entry.data, sourceId: audio.sourceId, duration: audio.duration,
            sourceName: entry.data.sourceId ? entry.data.sourceName : audio.sourceName,
            creation: entry.data.sourceId ? entry.data.creation : undefined,
            instrument: entry.data.instrument ?? normalizeInstrumentSettings(),
            waveform: audio.waveform, playing: false, paused: false, muted: undefined,
            ...normalizePlaybackSettings({ ...entry.data, loop, sampleStart: 0,
              sampleEnd: audio.duration, loopStart: 0,
              loopEnd: Math.min(cycle, audio.duration) }, audio.duration),
            ...(loop && { tempo: { originalBpm: tempoBpm, sync: "off" as const, quantize: "none" as const } }),
            ...(takes && { takes }),
            linkedTransform: entry.data.linkedTransform
              && { ...entry.data.linkedTransform, sourceName: data.sourceName, bars, live: undefined } },
        } : entry.selected ? { ...entry, selected: false } : entry));
        // Take stacking (loop takes especially) must not move the
        // card under the user's cursor every pass.
        if (!stacksTakes) revealCard(target.id);
        setMessage(target.data.linkedTransform
          ? `Re-rendered ${target.data.sourceName} from ${data.sourceName} — same card, fresh audio.`
          : stacksTakes && target.data.sourceId
            ? `Recorded ${lane.name} — it is the comp now; open Takes to comp parts of older takes in. The Live tool stays open.${droppedOldest ? ` Lane cap reached: ${droppedOldest} was dropped.` : ""}`
            : stacksTakes
              ? `Recorded ${lane.name} — this is a sound card now; record again with the Live tool and each capture stacks as a take lane for comping.`
              : `Recorded onto this sample card — the capture replaced the sample. Takes and comp live on the blank sound card.`);
        return;
      }
      const card = makeNode({
        id: crypto.randomUUID(), sourceId: audio.sourceId, sourceName: audio.sourceName,
        ...(data.color && { color: data.color }),
        duration: audio.duration, waveform: audio.waveform,
        position: { x: node.position.x + (node.measured?.width ?? wideCardWidth) + 40, y: node.position.y + 45 },
        ...normalizePlaybackSettings({ loop, sampleStart: 0, sampleEnd: audio.duration,
          loopStart: 0, loopEnd: Math.min(cycle, audio.duration) }, audio.duration),
        ...(loop && { tempo: { originalBpm: tempoBpm, sync: "off" as const, quantize: "none" as const } }),
        // Linked transform: the print remembers its live source.
        linkedTransform: { kind: "print" as const, sourceCardId: id, sourceName: data.sourceName, bars },
      });
      editNodes((current) => appendCard(current.map((entry) => entry.selected ? { ...entry, selected: false } : entry),
        { ...card, selected: true }));
      revealCard(card.id);
      setMessage(`Printed ${audio.sourceName} — linked to ${data.sourceName}: switch Rendered/Live, change the original and Re-render, or Branch a variation.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not print that card.");
    } finally {
      // Close the capture feed before unmuting Master: no blip.
      if (liveCapture) endLiveCapture(id);
      restoreMaster?.();
      restoreMute?.();
      if (!wasPlaying) stopPrinted?.();
      printing.current = false;
      setBusy(null);
    }
  }, [editNodes, makeNode, play, playPattern, playRackSequence, playSequencer, revealCard,
    stop, stopPattern, stopRackSequence, stopSequencer, triggerPatternEntry]);
  printRef.current = printToSound;

  // Takes & comp: a comp edit re-renders the card's sample from the
  // take lanes (whole-take comps just point at that take's audio).
  // Selection/loop fractions carry over so the card keeps its place.
  const changeTakes = useCallback(async (id: string, takes: TakesState | undefined) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node) return;
    const token = ++takesEditToken.current;
    // Deleting a lane that is not in the comp (or Use on the take
    // already whole) changes nothing audible: keep playing, no
    // re-render, just store the lanes.
    if (takes && node.data.takes
      && JSON.stringify(takes.comp) === JSON.stringify(node.data.takes.comp)) {
      editNodes((current) => current.map((entry) => entry.id === id
        ? { ...entry, data: { ...entry.data, takes } } : entry));
      setMessage(`Comp unchanged — ${takes.lanes.length} ${takes.lanes.length === 1 ? "take" : "takes"} on this sound card.`);
      return;
    }
    if (!takes) {
      editNodes((current) => current.map((entry) => entry.id === id
        ? { ...entry, data: { ...entry.data, takes: undefined } } : entry));
      return;
    }
    const whole = compWholeTake(takes);
    let audio: { sourceId: string; duration: number; waveform: number[] } | undefined;
    if (whole) {
      audio = { sourceId: whole.sourceId, duration: whole.duration, waveform: whole.waveform };
    } else {
      const buffers = new Map<string, AudioBuffer>();
      for (const lane of takes.lanes) {
        const buffer = await ensureAudioSource(lane.sourceId).catch(() => undefined);
        if (buffer) buffers.set(lane.id, buffer);
      }
      if (token !== takesEditToken.current) return; // a newer comp edit won
      const blob = renderComp(takes, buffers);
      if (!blob) { setMessage("Could not render that comp — a take's audio is missing."); return; }
      const base = node.data.sourceName.replace(/\.[^.]+$/, "");
      audio = await manageAudio(blob, `${base} comp.wav`) ?? undefined;
      if (!audio || token !== takesEditToken.current) return;
    }
    const old = node.data.duration || audio.duration;
    const scale = audio.duration / old;
    stop(id);
    editNodes((current) => current.map((entry) => entry.id === id ? { ...entry,
      data: { ...entry.data, takes, sourceId: audio!.sourceId, duration: audio!.duration,
        waveform: audio!.waveform, playing: false, paused: false,
        ...normalizePlaybackSettings({ ...entry.data,
          sampleStart: entry.data.sampleStart * scale, sampleEnd: entry.data.sampleEnd * scale,
          loopStart: entry.data.loopStart * scale, loopEnd: entry.data.loopEnd * scale,
        }, audio!.duration) },
    } : entry));
    setMessage(whole
      ? `Comp is ${whole.name} — drag across another lane to comp part of it in.`
      : `Comp updated — ${takes.comp.length} parts from ${takes.lanes.length} takes.`);
  }, [editNodes, stop]);
  takesRef.current = changeTakes;

  // Multisample zones live on the sample card, above Sequence/Roll/keys.
  const changeMultisample = useCallback((id: string, zones: MultisampleZone[] | undefined) => {
    editNodes((current) => current.map((node) => node.id === id
      ? { ...node, data: { ...node.data, multisample: zones?.length ? zones : undefined } } : node));
  }, [editNodes]);
  const addMultisample = useCallback(async (id: string, files: File[]) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node || node.data.takes || node.data.rack) return;
    const existing = node.data.multisample ?? [];
    const room = maxMultisampleZones - existing.length;
    if (room <= 0) { setMessage(`Multisample is full (${maxMultisampleZones} zones).`); return; }
    const added: MultisampleZone[] = [];
    if (!files.length) {
      // Use current: the card's own selection becomes a zone at its root.
      const rootNote = node.data.instrument?.rootNote ?? 60;
      added.push({ id: crypto.randomUUID(), name: node.data.sourceName,
        sourceId: node.data.sourceId, sourceName: node.data.sourceName, rootNote,
        lowNote: Math.max(0, rootNote - 6), highNote: Math.min(127, rootNote + 6),
        lowVelocity: 1, highVelocity: 127, duration: node.data.duration,
        start: node.data.sampleStart, end: node.data.sampleEnd, volumeDb: 0 });
    }
    for (const file of files.slice(0, room)) {
      const audio = await manageAudio(file, file.name).catch(() => null);
      if (!audio) { setMessage(`Could not add ${file.name} as a zone.`); continue; }
      const rootNote = rootNoteFromName(file.name) ?? node.data.instrument?.rootNote ?? 60;
      added.push({ id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ""),
        sourceId: audio.sourceId, sourceName: audio.sourceName, rootNote,
        lowNote: Math.max(0, rootNote - 6), highNote: Math.min(127, rootNote + 6),
        lowVelocity: 1, highVelocity: 127, duration: audio.duration,
        start: 0, end: audio.duration, volumeDb: 0 });
    }
    if (!added.length) return;
    // First zones get split ranges; adding to an existing set keeps the
    // ranges Alex already set and only ranges the newcomers among
    // themselves when the card had none.
    const zones = existing.length ? [...existing, ...added]
      : assignMultisampleRanges(added);
    changeMultisample(id, zones);
    setMessage(added.length === 1
      ? `Zone added at ${multisampleNoteName(added[0].rootNote)} — keys ${multisampleNoteName(zones[zones.length - 1].lowNote)}–${multisampleNoteName(zones[zones.length - 1].highNote)} play it, other keys play the base sample.`
      : `${added.length} zones added — ranges split between their roots.`);
  }, [changeMultisample]);
  const auditionMultisample = useCallback(async (id: string, zone: MultisampleZone) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.instrument) return;
    await Promise.all([resumeAudioEngine().catch(() => {}),
      ensureAudioSource(zone.sourceId).catch(() => undefined),
      ensureAudioSource(node.data.sourceId).catch(() => undefined)]);
    try {
      const bank = openInstrumentBank({ id, sourceId: node.data.sourceId,
        instrument: node.data.instrument, volumeDb: node.data.volumeDb,
        sampleStart: node.data.sampleStart, sampleEnd: node.data.sampleEnd,
        multisample: [zone] });
      const voice = bank.noteOn(zone.rootNote, 0.9, 0.9);
      window.setTimeout(() => { try { voice.release(); bank.dispose(); } catch { /* gone */ } }, 1200);
    } catch { setMessage("That zone could not play — its audio may still be loading."); }
  }, []);
  multisampleRef.current = { change: changeMultisample, add: addMultisample, audition: auditionMultisample };

  // Lane audition: hear one take solo through the card's output
  // (wires/effects included) without touching the comp. Same lane
  // again stops it; another lane switches.
  const auditionTake = useCallback(async (id: string, takeId: string) => {
    const key = `${id}:${takeId}`;
    if (takeAuditionKey.current === key) {
      takeAuditionStop.current?.(); takeAuditionStop.current = null; takeAuditionKey.current = "";
      return;
    }
    const lane = nodesRef.current.find((entry) => entry.id === id)?.data.takes?.lanes
      .find((entry) => entry.id === takeId);
    if (!lane) return;
    await resumeAudioEngine().catch(() => {});
    const buffer = await ensureAudioSource(lane.sourceId).catch(() => undefined);
    if (!buffer) { setMessage(`${lane.name} audio is still loading — try audition again in a moment.`); return; }
    takeAuditionStop.current?.();
    takeAuditionStop.current = auditionRegion(id, buffer, 0, buffer.duration, 1) ?? null;
    takeAuditionKey.current = key;
    setMessage(`Auditioning ${lane.name} — comp unchanged. Press ▶ again to stop.`);
  }, []);
  auditionTakeRef.current = auditionTake;

  // Linked transform actions on a printed card: Rendered <-> Live
  // switch (mute the other side, carry playback over), Re-render the
  // source into the same card, Branch a variation, or Unlink.
  const linkedTransformAction = useCallback((id: string, action: LinkedTransformAction) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    const link = node?.data.linkedTransform;
    if (!node || !link) return;
    if (action === "unlink") {
      editNodes((current) => current.map((entry) => entry.id === id
        ? { ...entry, data: { ...entry.data, linkedTransform: undefined, muted: undefined } } : entry));
      setMessage(`${node.data.sourceName} unlinked — plain sound card now.`);
      return;
    }
    if (action === "branch") {
      const branch = nextBranch(nodesRef.current.map((entry) => entry.data.linkedTransform), link.sourceCardId);
      const base = node.data.sourceName.replace(/\.[^.]+$/, "").replace(/ branch \d+$/, "");
      const copy: SoundThingNode = { ...node, id: crypto.randomUUID(), selected: true,
        position: { x: node.position.x + 48, y: node.position.y + (node.measured?.height ?? 460) + 40 },
        data: { ...node.data, sourceName: `${base} branch ${branch}.wav`,
          linkedTransform: { ...link, branch, live: undefined },
          ownSequence: node.data.ownSequence ? { ...structuredClone(node.data.ownSequence),
            rows: node.data.ownSequence.rows.map((row) => ({ ...row, cardId: "" })) } : undefined,
          solo: undefined, midiBindings: undefined, midiCcBindings: undefined,
          playing: false, paused: false, sequencePlaying: undefined, sequenceStep: undefined } };
      if (copy.data.ownSequence) copy.data.ownSequence = { ...copy.data.ownSequence,
        rows: copy.data.ownSequence.rows.map((row) => ({ ...row, cardId: copy.id })) };
      editNodes((current) => appendCard(
        current.map((entry) => entry.selected ? { ...entry, selected: false } : entry), copy));
      revealCard(copy.id);
      setMessage(`Branched ${copy.data.sourceName} — still linked to ${link.sourceName}, re-renders on its own.`);
      return;
    }
    const source = nodesRef.current.find((entry) => entry.id === link.sourceCardId);
    if (!source) {
      setMessage(`The source card (${link.sourceName}) is gone — Unlink to keep this as a plain sound card.`);
      return;
    }
    if (action === "rerender") {
      void printToSound(link.sourceCardId, link.bars, id);
      return;
    }
    const live = action === "live";
    if (Boolean(link.live) === live) return;
    const wasPlaying = Boolean(node.data.playing || node.data.sequencePlaying);
    const sourcePlaying = Boolean(source.data.playing || source.data.sequencePlaying);
    editNodes((current) => current.map((entry) => {
      if (entry.id === id) return { ...entry, selected: !live,
        data: { ...entry.data, muted: live ? true : undefined,
          linkedTransform: { ...link, live: live ? true : undefined } } };
      if (entry.id === source.id) return { ...entry, selected: live,
        data: { ...entry.data, muted: live ? undefined : true } };
      return entry.selected ? { ...entry, selected: false } : entry;
    }));
    if (live) {
      revealCard(source.id);
      if (wasPlaying) {
        stop(id);
        const data = source.data;
        if (data.pattern) void playPattern(source.id);
        else if (data.sequencer || data.ownSequence) void playSequencer(source.id);
        else if (data.rack) void playRackSequence(source.id);
        else if (data.sourceId) void play(source.id, data.sourceId, data, data.tempo);
      }
      setMessage(`Live: ${link.sourceName} is editable and sounding; the rendered loop is muted. Re-render when it sounds right.`);
    } else {
      revealCard(id);
      if (sourcePlaying) {
        if (source.data.pattern) stopPattern(source.id);
        else if (source.data.sequencer || source.data.ownSequence) stopSequencer(source.id);
        else if (source.data.rack) { stopRackSequence(source.id); stop(source.id); }
        else stop(source.id);
        void play(id, node.data.sourceId, node.data, node.data.tempo);
      }
      setMessage(`Rendered: ${node.data.sourceName} plays; ${link.sourceName} is muted.`);
    }
  }, [editNodes, play, playPattern, playRackSequence, playSequencer, printToSound, revealCard,
    stop, stopPattern, stopRackSequence, stopSequencer]);
  linkedRef.current = linkedTransformAction;

  // LooperRewriter: a looping sound card prints its processed output
  // (downstream effects included) back into itself every cycle, so the
  // loop gradually mutates through its own effect chain. Each capture
  // is peak-capped so recursive feedback cannot grow without bound.
  // Right-click the card again to stop; Mute/silence also ends it.
  const rewriting = useRef(new Set<string>());
  const [rewriteGenerations, setRewriteGenerations] = useState<Record<string, number>>({});
  const toggleRewriteLoop = useCallback((id: string) => {
    if (rewriting.current.has(id)) {
      rewriting.current.delete(id);
      setMessage("Loop rewriting stopped — the current generation keeps playing.");
      return;
    }
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.sourceId || !node.data.loop || node.data.rack || node.data.pattern || node.data.sequencer) {
      setMessage("Loop rewriting needs a looping sound card (Mode: Loop).");
      return;
    }
    rewriting.current.add(id);
    setRewriteGenerations((current) => ({ ...current, [id]: 0 }));
    setMessage(`Rewriting ${node.data.sourceName} each cycle through its effects — right-click it to stop.`);
    void (async () => {
      let generation = 0;
      try {
        if (!node.data.playing) await play(id, node.data.sourceId, node.data, node.data.tempo);
        while (rewriting.current.has(id)) {
          const current = nodesRef.current.find((entry) => entry.id === id);
          if (!current?.data.sourceId || !current.data.loop) break;
          const bpm = masterBpmRef.current;
          const cycle = (current.data.loopEnd - current.data.loopStart) / cardTempoRate(current.data, bpm);
          if (!(cycle > 0.05) || cycle > 120) break;
          const routeNodes = nodesRef.current.map((entry) => ({ id: entry.id,
            outputEffectIds: entry.data.outputEffectIds, masterOutput: entry.data.masterOutput }));
          const terminals = printTerminalIds(routeNodes, id);
          const { blob, peak } = await capturePrintedOutput(terminals, 0, cycle, 0.95);
          if (!rewriting.current.has(id)) break;
          if (peak < 0.0005) {
            setMessage("Loop rewriting stopped — the loop went silent.");
            break;
          }
          generation += 1;
          const base = current.data.sourceName.replace(/\.[^.]+$/, "");
          const audio = await manageAudio(blob, `${base} rewrite ${generation}.wav`);
          if (!audio || !rewriting.current.has(id)) break;
          const settings = normalizePlaybackSettings({ ...current.data, loop: true,
            sampleStart: 0, sampleEnd: Math.min(cycle, audio.duration),
            loopStart: 0, loopEnd: Math.min(cycle, audio.duration),
            playheadStart: undefined, sectionAutomation: undefined, spectralEdits: undefined }, audio.duration);
          editNodes((nodes) => nodes.map((entry) => entry.id === id ? { ...entry, data: {
            ...entry.data, ...settings, sourceId: audio.sourceId,
            duration: audio.duration, waveform: audio.waveform,
            parts: undefined, overdubs: undefined, playing: true, paused: false,
          } } : entry));
          setRewriteGenerations((value) => ({ ...value, [id]: generation }));
          await play(id, audio.sourceId, settings, current.data.tempo);
        }
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Loop rewriting stopped.");
      } finally {
        rewriting.current.delete(id);
      }
    })();
  }, [editNodes, play]);

  const [historyView, setHistoryView] = useState<ReturnType<typeof captureMix> | null>(null);
  const [eventView, setEventView] = useState<{ actions: ReturnType<typeof recentActions>; nowBeat: number } | null>(null);
  const [actionsReplaying, setActionsReplaying] = useState(false);
  const refreshEventView = useCallback(() => {
    setEventView({ actions: recentActions(), nowBeat: masterBeatPhase().beat });
  }, []);
  // Moments (Alex: second button beside Record): Recent audio and
  // Recent actions live in one tabbed panel, not behind Record.
  const [momentsTab, setMomentsTab] = useState<"audio" | "actions" | null>(null);
  const [lastMomentsTab, setLastMomentsTab] = useState<"audio" | "actions">("audio");
  const openMoments = useCallback((tab: "audio" | "actions") => {
    setMomentsTab(tab);
    setLastMomentsTab(tab);
    if (tab === "audio") { setEventView(null); setHistoryView(captureMix()); }
    else { setHistoryView(null); refreshEventView(); }
  }, [refreshEventView]);
  const closeMoments = useCallback(() => {
    setMomentsTab(null); setHistoryView(null); setEventView(null);
  }, []);
  const stopActionsReplay = useCallback(() => {
    for (const timer of actionsReplay.current.timers) window.clearTimeout(timer);
    for (const cleanup of actionsReplay.current.cleanups) cleanup();
    actionsReplay.current = { timers: [], cleanups: [] };
    suppressActionCapture.current = false;
    setActionsReplaying(false);
  }, []);
  // Replay the edited timeline: notes/pads sound again, knobs move,
  // mutes flip, scenes launch — at their captured beats. Capture is
  // suppressed throughout so replay never records itself.
  const replayActions = useCallback((bars: number) => {
    // Replay what the panel previews: the frozen snapshot, not a live
    // window that notes have aged out of since the panel opened.
    const timeline = recentActionsWindow(eventView?.actions ?? recentActions(), eventView?.nowBeat ?? masterBeatPhase().beat, bars, meterBeatsPerBar(timeSignatureRef.current));
    if (!timeline.length) { setMessage("Nothing in that window yet."); return; }
    stopActionsReplay();
    suppressActionCapture.current = true;
    setActionsReplaying(true);
    const msPerBeat = 60000 / masterBpmRef.current;
    const timers: number[] = [];
    const cleanups: (() => void)[] = [];
    for (const event of timeline) {
      timers.push(window.setTimeout(() => {
        if (event.kind === "note" && event.cardId && event.note !== undefined) {
          const cleanup = firePlayableNote(event.cardId, event.note, event.velocity ?? 0.9);
          if (cleanup) {
            cleanups.push(cleanup);
            timers.push(window.setTimeout(cleanup, event.durationBeats ? event.durationBeats * msPerBeat : Math.min(900, msPerBeat)));
          }
        } else if (event.kind === "pad" && event.cardId && event.pad !== undefined) {
          void playPad(event.cardId, event.pad);
        } else if (event.kind === "knob" && event.cardId && event.parameter && event.position !== undefined) {
          setParameterPosition({ targetId: event.cardId, parameter: event.parameter }, event.position);
        } else if (event.kind === "mute" && event.cardId) {
          editNodes((current) => current.map((node) => node.id === event.cardId
            ? { ...node, data: { ...node.data, muted: event.muted } } : node));
        } else if (event.kind === "scene" && event.sceneName) {
          const scene = scenesRef.current.find((entry) => entry.name === event.sceneName);
          if (scene) void launchScene(scene);
        }
      }, Math.max(0, event.beat * msPerBeat)));
    }
    timers.push(window.setTimeout(() => {
      stopActionsReplay();
      setMessage(`Replayed ${timeline.length} ${timeline.length === 1 ? "action" : "actions"}.`);
    }, bars * meterBeatsPerBar(timeSignatureRef.current) * msPerBeat + 50));
    actionsReplay.current = { timers, cleanups };
  }, [editNodes, eventView, firePlayableNote, launchScene, playPad, setParameterPosition, stopActionsReplay]);
  const applyWorkspace = useCallback((snapshot: WorkspaceSnapshot, audio: Map<string, PreparedAudioSource>, lazy?: Map<string, LazyAudioSource>) => {
    mixHistory.clear();
    clearRecentActions();
    setHistoryView(null);
    setEventView(null);
    for (const id of [...patternRuns.current.keys()]) stopPattern(id);
    for (const id of [...sequencerRuns.current.keys()]) stopSequencer(id);
    for (const id of [...rackRuns.current.keys()]) stopRackSequence(id);
    cancelLayout();
    cancelMidiLearning();
    history.clear();
    cardGesture.current = undefined;
    rangeGesture.current = null;
    refreshHistoryControls();
    const outputs = new Map<string, string[]>();
    for (const { soundId, filterId } of snapshot.routing?.routes ?? []) {
      outputs.set(soundId, [...(outputs.get(soundId) ?? []), filterId]);
    }
    const masterSends = new Set(snapshot.routing?.masterSends ?? []);
    const controlSources = new Map(snapshot.routing?.controls?.map(({ targetId, sourceId }) => [targetId, sourceId]));
    const noteOutputs = new Map<string, string[]>();
    for (const { sourceId, targetId } of snapshot.routing?.noteLinks ?? []) {
      noteOutputs.set(sourceId, [...(noteOutputs.get(sourceId) ?? []), targetId]);
    }
    const eventOutputs = new Map<string, Omit<EventLink, "sourceId">[]>();
    for (const { sourceId, ...entry } of snapshot.routing?.eventLinks ?? []) {
      eventOutputs.set(sourceId, [...(eventOutputs.get(sourceId) ?? []), entry]);
    }
    const nextNodes: SoundThingNode[] = snapshot.soundThings.map((stored) => {
      const source = audio.get(stored.sourceId);
      const node = makeNode((stored.mode === "sound" || stored.mode === "drumRack") && source ? { ...stored, duration: source.duration } : stored);
      return { ...node, data: { ...node.data, outputEffectIds: outputs.get(node.id),
        noteOutputIds: noteOutputs.get(node.id), eventOutputs: eventOutputs.get(node.id),
        masterOutput: masterSends.has(node.id) || undefined } };
    });
    const ccByTarget = new Map<string, Omit<MidiCcBinding, "targetId">[]>();
    for (const { targetId, ...binding } of snapshot.routing?.midiCcBindings ?? []) {
      ccByTarget.set(targetId, [...(ccByTarget.get(targetId) ?? []), binding]);
    }
    for (const node of nextNodes) node.data.midiCcBindings = ccByTarget.get(node.id);
    for (const effect of routingEffects(snapshot.routing)) {
      const node = makeEffect(effect);
      nextNodes.push({ ...node, data: { ...node.data, outputEffectIds: outputs.get(node.id),
        noteOutputIds: noteOutputs.get(node.id), midiCcBindings: ccByTarget.get(node.id),
        masterOutput: masterSends.has(node.id) || undefined, controlSourceId: controlSources.get(node.id) } });
    }
    const modulationTargets = new Map<string, ModulationTarget[]>();
    for (const { sourceId, ...target } of snapshot.routing?.modulations ?? []) {
      const targets = modulationTargets.get(sourceId) ?? [];
      targets.push(target);
      modulationTargets.set(sourceId, targets);
    }
    for (const modulator of snapshot.routing?.modulators ?? []) {
      const node = makeModulator(modulator);
      nextNodes.push({ ...node, data: { ...node.data, modulationTargets: modulationTargets.get(node.id), midiCcBindings: ccByTarget.get(node.id),
        controlSourceId: controlSources.get(node.id) } });
    }
    // Playhead-phase links live on their sound card.
    for (const node of nextNodes) {
      if (node.data.sourceId && !node.data.rack && modulationTargets.has(node.id)) {
        node.data.modulationTargets = modulationTargets.get(node.id);
      }
    }
    // Bypassed wires live on their source card.
    for (const key of snapshot.routing?.bypassedWires ?? []) {
      const match = /^(audio|control|note|event|modulation):(.+)->(.+)$/.exec(key);
      if (!match) continue;
      const source = nextNodes.find((node) => node.id === match[2]);
      if (source) source.data.bypassedWires = [...new Set([...(source.data.bypassedWires ?? []),
        `${match[1]}:${match[3]}`])];
    }
    cancelMapping();
    setTarget(null);
    setArmedId(null);
    setOpenDevicePath([]);
    cancelScene();
    setLearningScene(null);
    scenesRef.current = readScenes(snapshot.scenes, nextNodes);
    setScenes(scenesRef.current);
    performWidgetsRef.current = snapshot.performWidgets ?? [];
    setPerformWidgets(performWidgetsRef.current);
    // Respect older, tightly spaced projects instead of pushing their neighbours.
    for (const node of nextNodes) {
      if (!node.data.sourceId || node.data.rack) continue;
      const { x, y } = node.position;
      node.data.narrowLayout = nextNodes.some(other => other.data.deviceParentId === node.data.deviceParentId && other.position.x > x
        && other.position.x < x + wideCardWidth + 40
        && Math.abs(other.position.y - y) < 900);
    }
    projectThemeRef.current = snapshot.projectTheme;
    setPendingProjectTheme(undefined);
    colorGroupsRef.current = normalizeColorGroups(snapshot.colorGroups);
    setColorGroups(colorGroupsRef.current);
    const bpm = snapshot.masterBpm ?? defaultBpm;
    masterBpmRef.current = bpm;
    setMasterBpm(bpm);
    const meter = normalizeTimeSignature(snapshot.timeSignature);
    timeSignatureRef.current = meter;
    setTimeSignature(meter);
    applyMasterEq(snapshot.masterEq ?? defaultMasterEq);
    applyMasterLimiter(snapshot.masterLimiter ?? defaultMasterLimiter);
    disposeAudioEngine(bpm);
    setMasterMeter(meter);
    setMetronome(false);
    for (const [sourceId, source] of audio) retainAudioSource(sourceId, source);
    for (const [sourceId, source] of lazy ?? []) registerLazyAudioSource(sourceId, source);
    currentProject.current = { projectHandle: snapshot.projectHandle, downloadName: snapshot.downloadName };
    lastSavedWorkspace.current = snapshot.hasUnsavedChanges ? null
      : snapshotKey({ masterBpm: bpm, timeSignature: meter, masterLimiter: snapshot.masterLimiter ?? defaultMasterLimiter, masterEq: snapshot.masterEq ?? defaultMasterEq, soundThings: storedSoundThings(nextNodes), routing: canvasRouting(nextNodes), scenes: scenesRef.current, performWidgets: performWidgetsRef.current.length ? performWidgetsRef.current : undefined, colorGroups: colorGroupsRef.current });

    lastAutosavedKey.current = snapshotKey({ masterBpm: bpm, timeSignature: meter, masterLimiter: snapshot.masterLimiter ?? defaultMasterLimiter, masterEq: snapshot.masterEq ?? defaultMasterEq,
      soundThings: storedSoundThings(nextNodes), routing: canvasRouting(nextNodes), scenes: scenesRef.current, performWidgets: performWidgetsRef.current.length ? performWidgetsRef.current : undefined, colorGroups: colorGroupsRef.current });
    restoredUnmeasured.current = new Set(nextNodes.map(node => node.id));
    setNodes(nextNodes);
    setWorkspaceNeedsFit(nextNodes.length > 0);
  }, [applyMasterEq, applyMasterLimiter, cancelLayout, cancelMapping, cancelMidiLearning, history, makeEffect, makeModulator, makeNode, refreshHistoryControls, setNodes, setTarget, stopPattern, stopRackSequence, stopSequencer]);


  // Project snapshots: named save-points with branching lineage, stored
  // beside the workspace (their audio sources stay protected from the
  // unused-audio cleanup). Restore/Branch auto-snapshot the current
  // canvas first, so going back never loses the present.
  const refreshSnapshots = useCallback(async () => {
    setProjectSnapshots(await listProjectSnapshots());
  }, []);
  const takeSnapshot = useCallback(async (name: string, auto = false) => {
    const entry: ProjectSnapshot = {
      id: crypto.randomUUID(),
      name: name || `Snapshot ${projectSnapshots.length + 1}`,
      createdAt: new Date().toISOString(),
      parentId: activeSnapshotRef.current,
      ...(auto && { auto: true }),
      snapshot: { ...readWorkspace(), projectHandle: undefined },
    };
    await saveProjectSnapshot(entry);
    setActiveSnapshot(entry.id);
    await refreshSnapshots();
    return entry;
  }, [projectSnapshots.length, readWorkspace, refreshSnapshots, setActiveSnapshot]);
  const restoreSnapshot = useCallback(async (entry: ProjectSnapshot, branch: boolean) => {
    if (!beginOperation(branch ? "Branching…" : "Restoring snapshot…")) return;
    try {
      const now = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      await takeSnapshot(`Before ${branch ? "branch" : "restore"} · ${now}`, true);
      const snapshot = { ...entry.snapshot, hasUnsavedChanges: true };
      applyWorkspace(snapshot, new Map(), await lazyWorkspaceAudio(snapshot));
      await saveWorkspace(snapshot);
      if (branch) {
        const fork: ProjectSnapshot = {
          id: crypto.randomUUID(), name: `Branch of ${entry.name}`,
          createdAt: new Date().toISOString(), parentId: entry.id, snapshot,
        };
        await saveProjectSnapshot(fork);
        setActiveSnapshot(fork.id);
        setMessage(`Branched from “${entry.name}” — new snapshots grow this branch.`);
      } else {
        setActiveSnapshot(entry.id);
        setMessage(`Restored “${entry.name}”. The canvas you left is auto-snapshotted.`);
      }
      await refreshSnapshots();
    } catch {
      setMessage("Couldn't restore that snapshot — its audio may be missing.");
    } finally {
      finishOperation();
    }
  }, [applyWorkspace, beginOperation, finishOperation, refreshSnapshots, setActiveSnapshot, takeSnapshot]);
  const deleteSnapshot = useCallback(async (entry: ProjectSnapshot) => {
    await deleteProjectSnapshot(entry.id).catch(() => undefined);
    if (activeSnapshotRef.current === entry.id) setActiveSnapshot(undefined);
    await refreshSnapshots();
    setMessage(`Deleted snapshot “${entry.name}”.`);
  }, [refreshSnapshots, setActiveSnapshot]);

  // Instantiate a stored patch (one card, or a device + descendants) as
  // fresh nodes with new IDs. The root lands at `position` with no parent,
  // so editNodes nests it into the open device when there is one;
  // descendants keep their internal layout relative to the root.
  const instantiateStoredPatch = useCallback((
    sounds: StoredSoundThing[], routing: RoutingGraph | undefined,
    position: { x: number; y: number }, sourceMap?: Map<string, string>,
  ): SoundThingNode[] => {
    const remapSource = (id: string) => sourceMap?.get(id) ?? id;
    const remappedRouting = sourceMap ? remapRoutingSources(routing, sourceMap) : routing;
    const effects = remappedRouting ? routingEffects(remappedRouting) : [];
    const modulators = remappedRouting?.modulators ?? [];
    const ids = new Map([...sounds, ...effects, ...modulators]
      .map((card) => [card.id, crypto.randomUUID()]));
    const remap = (id: string) => ids.get(id) ?? id;
    const root = sounds.find((card) => !card.deviceParentId) ?? sounds[0];
    const delta = root ? { x: position.x - root.position.x, y: position.y - root.position.y } : { x: 0, y: 0 };
    const shift = (card: { position: { x: number; y: number } }) =>
      ({ x: card.position.x + delta.x, y: card.position.y + delta.y });
    const remapSound = (card: StoredSoundThing): StoredSoundThing => ({
      ...card,
      id: ids.get(card.id)!,
      position: card === root ? position : shift(card),
      sourceId: card.sourceId ? remapSource(card.sourceId) : card.sourceId,
      device: card.device ? remapDevice(structuredClone(card.device), remap) : undefined,
      deviceParentId: card.deviceParentId && ids.has(card.deviceParentId)
        ? ids.get(card.deviceParentId) : undefined,
      pattern: card.pattern ? { ...structuredClone(card.pattern), columns: card.pattern.columns.map((column) => ({
        ...column, cells: column.cells.map((cell) => ({ ...cell,
          cardId: cell.cardId && ids.has(cell.cardId) ? ids.get(cell.cardId)! : null })),
      })) } : undefined,
      sequencer: card.sequencer ? { ...structuredClone(card.sequencer),
        rows: card.sequencer.rows.filter((row) => ids.has(row.cardId))
          .map((row) => ({ ...row, cardId: ids.get(row.cardId)!,
            effect: row.effect ? { ...row.effect,
              sendSourceId: row.effect.sendSourceId && ids.has(row.effect.sendSourceId)
                ? ids.get(row.effect.sendSourceId)! : undefined } : undefined })) } : undefined,
      linkedTransform: card.linkedTransform ? { ...card.linkedTransform,
        sourceCardId: ids.has(card.linkedTransform.sourceCardId)
          ? ids.get(card.linkedTransform.sourceCardId)! : card.linkedTransform.sourceCardId } : undefined,
      ownSequence: card.ownSequence ? { ...structuredClone(card.ownSequence),
        rows: card.ownSequence.rows.map((row) => ({ ...row, cardId: ids.get(card.id)! })) } : undefined,
      crossfader: card.crossfader ? { ...card.crossfader,
        a: card.crossfader.a.filter((id) => ids.has(id)).map(remap),
        b: card.crossfader.b.filter((id) => ids.has(id)).map(remap) } : undefined,
      morph: card.morph ? remapMorph(card.morph, remap, new Set(ids.keys())) : undefined,
      macroXy: card.macroXy ? remapMacroXy(card.macroXy, remap, new Set(ids.keys())) : undefined,
      tempo: card.tempo ? { ...card.tempo,
        linkReferenceId: card.tempo.linkReferenceId && ids.has(card.tempo.linkReferenceId)
          ? ids.get(card.tempo.linkReferenceId) : undefined,
        linkRatio: card.tempo.linkReferenceId && ids.has(card.tempo.linkReferenceId)
          ? card.tempo.linkRatio : undefined } : undefined,
      overdubSource: card.overdubSource?.startsWith("card:")
        ? (ids.has(card.overdubSource.slice(5))
          ? `card:${ids.get(card.overdubSource.slice(5))}` as OverdubSource : undefined)
        : card.overdubSource,
      solo: undefined,
      midiBindings: undefined,
      rack: card.rack ? { ...structuredClone(card.rack), samples: Object.fromEntries(
        Object.entries(card.rack.samples ?? {}).map(([pad, sample]) => [pad,
          { ...sample, sourceId: sample.sourceId ? remapSource(sample.sourceId) : sample.sourceId }])) } : undefined,
      parts: card.parts?.map((part) => ({ ...part, sourceId: remapSource(part.sourceId) })),
    });
    const nodes = sounds.map((card) => makeNode(remapSound(card)));
    const effectNodes = effects.map((effect) => makeEffect({
      ...effect, id: ids.get(effect.id)!, position: shift(effect),
      deviceParentId: effect.deviceParentId && ids.has(effect.deviceParentId)
        ? ids.get(effect.deviceParentId) : undefined,
    }));
    const modulatorNodes = modulators.map((modulator) => makeModulator({
      ...modulator, id: ids.get(modulator.id)!, position: shift(modulator),
      deviceParentId: modulator.deviceParentId && ids.has(modulator.deviceParentId)
        ? ids.get(modulator.deviceParentId) : undefined,
    }));
    const all = [...nodes, ...effectNodes, ...modulatorNodes];
    const byId = new Map(all.map((node) => [node.id, node]));
    if (remappedRouting) {
      for (const route of remappedRouting.routes) {
        const source = ids.get(route.soundId), target = ids.get(route.filterId);
        if (!source || !target) continue;
        const node = byId.get(source)!;
        node.data = { ...node.data, outputEffectIds: [...(node.data.outputEffectIds ?? []), target] };
      }
      for (const id of remappedRouting.masterSends ?? []) {
        const mapped = ids.get(id);
        if (!mapped) continue;
        const node = byId.get(mapped)!;
        node.data = { ...node.data, masterOutput: true };
      }
      for (const link of remappedRouting.noteLinks ?? []) {
        const source = ids.get(link.sourceId), target = ids.get(link.targetId);
        if (!source || !target) continue;
        const node = byId.get(source)!;
        node.data = { ...node.data, noteOutputIds: [...(node.data.noteOutputIds ?? []), target] };
      }
      for (const entry of remappedRouting.controls ?? []) {
        const source = ids.get(entry.sourceId), target = ids.get(entry.targetId);
        if (!source || !target) continue;
        const node = byId.get(target)!;
        node.data = { ...node.data, controlSourceId: source };
      }
      for (const entry of remappedRouting.eventLinks ?? []) {
        const source = ids.get(entry.sourceId), target = ids.get(entry.targetId);
        if (!source || !target) continue;
        const node = byId.get(source)!;
        const { sourceId: _from, targetId: _to, ...rest } = entry;
        node.data = { ...node.data, eventOutputs: [...(node.data.eventOutputs ?? []),
          { targetId: target, ...rest }] };
      }
      for (const modulation of remappedRouting.modulations ?? []) {
        const source = ids.get(modulation.sourceId), target = ids.get(modulation.targetId);
        if (!source || !target) continue;
        const node = byId.get(source)!;
        node.data = { ...node.data, modulationTargets: [...(node.data.modulationTargets ?? []),
          { targetId: target, parameter: modulation.parameter,
            ...(modulation.strength !== undefined && { strength: modulation.strength }),
            ...(modulation.inverted && { inverted: true }) }] };
      }
    }
    return all;
  }, [makeEffect, makeModulator, makeNode]);

  const addFiles = useCallback(async (files: FileList | File[] | (() => Promise<File>), position: { x: number; y: number }) => {
    if (!beginOperation("Importing audio…")) return;
    try {
      const audioFiles = Array.from(typeof files === "function" ? [await files()] : files)
        .filter((file) => isAudioFile(file) || isImageFile(file) || isCardPreset(file.name) || isMidiFileName(file.name));
      if (audioFiles.length === 0) {
        setMessage("No supported file found. Try WAV, MP3, OGG, FLAC, M4A, AIFF, MIDI (.mid), or a picture (PNG, JPG, WebP, GIF).");
        return;
      }
      const importWarning = largeImportWarning(audioFiles);
      // Import a few files at a time (decode/hash overlap), keeping order.
      const slots = new Array<SoundThingNode[] | undefined>(audioFiles.length);
      const tempos = new Array<DetectedTempo | undefined>(audioFiles.length);
      let nextFile = 0;
      await Promise.all(Array.from({ length: Math.min(4, audioFiles.length) }, async () => {
        while (nextFile < audioFiles.length) {
          const index = nextFile++;
          const file = audioFiles[index];
          try {
          if (isCardPreset(file.name)) {
            const archive = await readProjectFile(file);
            const effects = routingEffects(archive.routing);
            const modulators = archive.routing?.modulators ?? [];
            const roots = archive.soundThings.filter((card) => !card.deviceParentId);
            const isDevicePatch = roots.length === 1 && Boolean(roots[0].device)
              && archive.soundThings.every((card) => card === roots[0] || card.deviceParentId);
            if (!isDevicePatch && archive.soundThings.length + effects.length + modulators.length !== 1) {
              throw new Error("A card preset must contain exactly one card or one device.");
            }
            const managed = new Map<string, string>();
            const usedSources = referencedSourceIds(archive.soundThings, archive.routing);
            const assets = archive.audioSources.filter((asset) => usedSources.has(asset.id));
            for (const asset of assets) {
              const audio = await manageAudio(asset.blob, asset.name);
              if (!audio) break;
              managed.set(asset.id, audio.sourceId);
            }
            if (managed.size !== assets.length) {
              setMessage(`Skipped ${file.name}.`);
              continue;
            }
            if (isDevicePatch) {
              slots[index] = instantiateStoredPatch(archive.soundThings, archive.routing, position, managed);
              continue;
            }
            const id = crypto.randomUUID();
            const [sound] = archive.soundThings;
            const [effect] = routingEffects(remapRoutingSources(archive.routing, managed));
            if (sound) slots[index] = [makeNode({ ...remapSources(standaloneSound(sound), managed), id, position })];
            else if (effect) slots[index] = [makeEffect({ ...effect, id, position })];
            else slots[index] = [makeModulator({ ...modulators[0], id, position })];
            continue;
          }
          if (isMidiFileName(file.name)) {
            // MIDI import: one Synth per track + a Sequencer whose
            // rows are the tracks' piano rolls (16th-quantized, up
            // to 256 steps). File tempo/meter become the master's.
            const parsed = parseMidiFile(new Uint8Array(await file.arrayBuffer()));
            const baseName = file.name.replace(/\.midi?$/i, "");
            const cards: SoundThingNode[] = [];
            const rows: SequencerRow[] = [];
            let truncated = false;
            parsed.tracks.slice(0, 16).forEach((track, trackIndex) => {
              const synthId = crypto.randomUUID();
              const { roll, length, truncated: cut } = midiNotesToRoll(track.notes);
              truncated = truncated || cut;
              if (!roll.length) return;
              cards.push(makeEffect({ id: synthId,
                name: track.name === `Track ${trackIndex + 1}` ? `${baseName} ${trackIndex + 1}` : track.name,
                position: { x: position.x + (trackIndex % 4) * 560, y: position.y + Math.floor(trackIndex / 4) * 460 },
                settings: structuredClone(defaultSynth) }));
              rows.push({ cardId: synthId, length,
                steps: Array.from({ length }, (_, step) => roll.some((note) => note.step === step)),
                roll });
            });
            if (!rows.length) throw new Error("That MIDI file's notes fall outside the first 256 steps.");
            const seqLength = Math.max(...rows.map((row) => row.length ?? 16));
            cards.push(makeNode({ id: crypto.randomUUID(), sourceId: "", duration: 0,
              sourceName: baseName, waveform: [], ...normalizePlaybackSettings({}, 0),
              mode: "sequencer", sequencer: { rows, length: seqLength },
              position: { x: position.x, y: position.y + Math.ceil(cards.length / 4) * 460 } }));
            if (parsed.bpm) {
              masterBpmRef.current = parsed.bpm;
              setMasterBpm(parsed.bpm);
              setMasterTempo(parsed.bpm);
            }
            if (parsed.meter && [2, 4, 8, 16].includes(parsed.meter.denominator)) {
              const signature = { beats: parsed.meter.numerator,
                unit: parsed.meter.denominator as TimeSignature["unit"] };
              timeSignatureRef.current = signature;
              setTimeSignature(signature);
            }
            slots[index] = cards;
            setMessage(`Imported ${file.name}: ${rows.length} ${rows.length === 1 ? "track" : "tracks"}`
              + `${parsed.bpm ? ` at ${parsed.bpm} BPM` : ""} — press Play on the Sequencer.`
              + `${truncated ? " Notes past 256 steps were left out." : ""}`);
            continue;
          }
          if (isImageFile(file)) {
            const converted = await imageToSound(file, "spectrogram");
            const audio = await manageAudio(converted.wav, file.name.replace(/\.[^.]+$/, "") + ".wav");
            if (!audio) { setMessage(`Skipped ${file.name}.`); continue; }
            slots[index] = [makeNode({ id: crypto.randomUUID(), ...wholeAudio({ ...audio, sourceName: file.name }),
              imageSound: converted.settings, position })];
            continue;
          }
          const audio = await manageAudio(file, file.name);
          if (!audio) {
            setMessage(`Skipped ${file.name}.`);
            continue;
          }
          tempos[index] = audio.detectedTempo;
          slots[index] = [makeNode({ id: crypto.randomUUID(), ...wholeAudio(audio), position })];
          } catch (error) {
            setMessage(error instanceof Error ? error.message : `Could not import ${file.name}.`);
          }
        }
      }));
      const batch = slots.flatMap((slot) => slot ?? []);
      const batchRoots = slots.flatMap((slot) => slot?.length ? [slot[0]] : []);
      if (batch.length) {
        // A drop anchors the top left. Fit a first sample after measurement so
        // its lower controls stay clear of the footer, even on short screens.
        if (!nodesRef.current.length && batch.length === 1) {
          firstImport.current = batch[0].id;
          setWorkspaceNeedsFit(true);
        }
        const rootIds = new Set(batchRoots.map((card) => card.id));
        editNodes((current) => batch.reduce((nodes, card) => rootIds.has(card.id)
          ? appendCard(nodes, { ...card, selected: true }) : [...nodes, card],
          current.map((node) => node.selected ? { ...node, selected: false } : node)));
        // Overlap avoidance can shift an imported card off-screen, where
        // virtualized rendering culls it and the import looks lost.
        revealCard(batch[0].id, true);
        const tempoIndex = tempos.findIndex(Boolean);
        if (tempoIndex >= 0) setMessage(tempoMessage(tempos[tempoIndex]!, audioFiles[tempoIndex].name));
      }
      if (importWarning) setMessage(importWarning);
    } catch {
      setMessage("Couldn't read that audio file. Refresh the folder and try again.");
    } finally {
      finishOperation();
    }
  }, [beginOperation, editNodes, finishOperation, instantiateStoredPatch, makeEffect, makeModulator, makeNode, revealCard]);

  const placeCard = useCallback(() => {
    const center = screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    const origin = { x: center.x - defaultCardWidth / 2, y: center.y - 180 };
    const candidates = [
      origin,
      { x: origin.x - wideCardWidth - 40, y: origin.y },
      { x: origin.x + wideCardWidth + 40, y: origin.y },
      { x: origin.x, y: origin.y - 450 },
      { x: origin.x, y: origin.y + 450 },
    ];
    return candidates.find((position) => {
      const top = flowToScreenPosition(position);
      const right = flowToScreenPosition({ x: position.x + wideCardWidth, y: position.y + 310 });
      return top.x >= 12 && top.y >= 112 && right.x <= window.innerWidth - 12 && right.y <= window.innerHeight - 44
        && nodesRef.current.filter((node) =>
          (node.data.deviceParentId ?? undefined) === openDevicePathRef.current.at(-1)).every((node) => (
          position.x + wideCardWidth + 16 <= node.position.x || node.position.x + (node.measured?.width ?? wideCardWidth) + 16 <= position.x
          || position.y + 436 <= node.position.y || node.position.y + (node.measured?.height ?? 420) + 16 <= position.y
        ));
    }) ?? { x: origin.x + 24, y: origin.y + 24 };
  }, [flowToScreenPosition, screenToFlowPosition]);

  const newCard = useCallback(() => {
    if (operationInProgress.current) return;
    const node = makeNode({ id: crypto.randomUUID(), sourceId: "", sourceName: "Blank sound", duration: 0,
      waveform: [], ...normalizePlaybackSettings({}, 0), mode: "empty", position: placeCard() });
    editNodes((current) => appendCard(current.map((card) => card.selected ? { ...card, selected: false } : card), { ...node, selected: true }));
    revealCard(node.id);
  }, [makeNode, placeCard, editNodes, revealCard]);

  const addPattern = useCallback(() => {
    if (operationInProgress.current) return;
    const names = new Set(nodesRef.current.filter((node) => node.data.pattern).map((node) => node.data.sourceName));
    let index = 1;
    while (names.has(`Chain ${index}`)) index += 1;
    const node = makeNode({ id: crypto.randomUUID(), sourceId: "", sourceName: `Chain ${index}`, duration: 0,
      waveform: [], ...normalizePlaybackSettings({}, 0), mode: "pattern", pattern: { columns: [] }, position: placeCard() });
    editNodes((current) => appendCard(current.map((card) => card.selected ? { ...card, selected: false } : card), { ...node, selected: true }));
    revealCard(node.id);
  }, [makeNode, placeCard, editNodes, revealCard]);

  const addCrossfader = () => {
    if (operationInProgress.current) return;
    const names = new Set(nodesRef.current.map(node => node.data.sourceName));
    let index = 1;
    while (names.has("Crossfader " + index)) index++;
    const node = makeNode({ id: crypto.randomUUID(), sourceId: "", sourceName: "Crossfader " + index, duration: 0,
      waveform: [], ...normalizePlaybackSettings({}, 0), mode: "empty", crossfader: { a: [], b: [], position: 50 }, position: placeCard() });
    editNodes(current => appendCard(current, node));
    revealCard(node.id);
  };

  const addMorph = () => {
    if (operationInProgress.current) return;
    const names = new Set(nodesRef.current.map(node => node.data.sourceName));
    let index = 1;
    while (names.has("XY Control " + index)) index++;
    const node = makeNode({ id: crypto.randomUUID(), sourceId: "", sourceName: "XY Control " + index, duration: 0,
      waveform: [], ...normalizePlaybackSettings({}, 0), mode: "empty", morph: structuredClone(defaultMorph), macroXy: structuredClone(defaultMacroXy), xyMode: "morph", position: placeCard() });
    editNodes(current => appendCard(current.map((card) => card.selected ? { ...card, selected: false } : card),
      { ...node, selected: true }));
    revealCard(node.id);
  };


  const addSequencer = useCallback(() => {
    if (operationInProgress.current) return;
    const names = new Set(nodesRef.current.filter((node) => node.data.sequencer).map((node) => node.data.sourceName));
    let index = 1;
    while (names.has(`Sequencer ${index}`)) index += 1;
    const node = makeNode({ id: crypto.randomUUID(), sourceId: "", sourceName: `Sequencer ${index}`, duration: 0,
      waveform: [], ...normalizePlaybackSettings({}, 0), mode: "sequencer", sequencer: { rows: [], length: 16 }, position: placeCard() });
    editNodes((current) => appendCard(current.map((card) => card.selected ? { ...card, selected: false } : card), { ...node, selected: true }));
    revealCard(node.id);
  }, [makeNode, placeCard, editNodes, revealCard]);

  const addEmptyRack = useCallback(() => {
    if (operationInProgress.current) return;
    const names = new Set(nodesRef.current.filter((node) => node.data.rack).map((node) => node.data.sourceName));
    let index = 1;
    while (names.has(`Empty rack ${index}`)) index += 1;
    const node = makeNode({ id: crypto.randomUUID(), sourceId: "", sourceName: `Empty rack ${index}`, duration: 0,
      waveform: [], ...normalizePlaybackSettings({}, 0), mode: "drumRack",
      rack: { mode: "manual", sensitivity: 60, bpm: masterBpmRef.current, beatDivision: 1, regions: 4, pads: [], slices: {} },
      position: placeCard() });
    editNodes((current) => appendCard(current.map((card) => card.selected ? { ...card, selected: false } : card), { ...node, selected: true }));
    revealCard(node.id);
    setMessage("Empty drum rack — drop audio onto pads or record a pad.");
  }, [makeNode, placeCard, editNodes, revealCard]);

  const captureEventsToSequencer = useCallback((bars: number) => {
    if (operationInProgress.current) return;
    // Capture what the panel previews (frozen snapshot), so notes
    // don't age out of the window between opening and clicking.
    const captured = actionsToSequencer(eventView?.actions ?? recentActions(), eventView?.nowBeat ?? masterBeatPhase().beat, bars, meterBeatsPerBar(timeSignatureRef.current));
    if (!captured.settings.rows.length) { setMessage("No played notes or pads in that window yet."); return; }
    const names = new Set(nodesRef.current.map((node) => node.data.sourceName));
    let index = 1;
    while (names.has(index === 1 ? "Captured pattern" : `Captured pattern ${index}`)) index += 1;
    const node = makeNode({ id: crypto.randomUUID(), sourceId: "", duration: 0,
      sourceName: index === 1 ? "Captured pattern" : `Captured pattern ${index}`,
      waveform: [], ...normalizePlaybackSettings({}, 0), mode: "sequencer",
      sequencer: captured.settings, position: placeCard() });
    editNodes((current) => appendCard(current.map((card) => card.selected ? { ...card, selected: false } : card), { ...node, selected: true }));
    setEventView(null); setMomentsTab(null);
    revealCard(node.id);
    setMessage(`Captured ${captured.eventCount} played ${captured.eventCount === 1 ? "event" : "events"} into a Sequencer — press Play on it, paint steps to edit.`);
  }, [eventView, makeNode, placeCard, editNodes, revealCard]);

  // Paired audio + MIDI capture (Alex): the last bars as BOTH a sound
  // card (the mix, trimmed to exactly that window, looping at master
  // BPM) and a Captured pattern (the notes/pads played in the same
  // window), side by side. Either half alone still lands: silent mix
  // with notes makes just the pattern, audio with no notes just the
  // sound card — a normal recording needs no MIDI to be useful.
  const capturePairedMoment = useCallback(async (bars: number) => {
    if (operationInProgress.current) return;
    const { beat, bpm } = masterBeatPhase();
    const { startBeat, endBeat } = pairedWindow(beat, bars, meterBeatsPerBar(timeSignatureRef.current));
    const captured = actionsToSequencerWindow(recentActions(), startBeat, endBeat);
    const snap = mixHistory.snapshot();
    const channels = snap ? slicePairedAudio(snap.channels, snap.rate, snap.startTime,
      masterTimeAtBeat(startBeat), masterTimeAtBeat(endBeat)) : undefined;
    const hasAudio = !!channels && !pairedAudioSilent(channels);
    if (!hasAudio && !captured.settings.rows.length) {
      setMessage(`Nothing sounding or played in the last ${bars} ${bars === 1 ? "bar" : "bars"} yet.`);
      return;
    }
    if (!beginOperation("Capturing paired moment…")) return;
    try {
      const names = new Set(nodesRef.current.map((node) => node.data.sourceName));
      const unique = (base: string) => {
        let name = base; let index = 2;
        while (names.has(name)) name = `${base} ${index++}`;
        names.add(name); return name;
      };
      const position = placeCard();
      const added: SoundThingNode[] = [];
      if (hasAudio) {
        const name = unique(`Paired take ${bars} ${bars === 1 ? "bar" : "bars"}`);
        const audio = await manageAudio(encodeWave(channels, snap!.rate, true), `${name}.wav`);
        if (audio) added.push(makeNode({ id: crypto.randomUUID(), ...wholeAudio(audio),
          ...normalizePlaybackSettings({ loop: true, volumeDb: 0 }, audio.duration),
          tempo: { originalBpm: bpm, sync: "off" as const, quantize: "none" as const },
          sourceName: name, position }));
      }
      if (captured.settings.rows.length) {
        added.push(makeNode({ id: crypto.randomUUID(), sourceId: "", duration: 0,
          sourceName: unique("Captured pattern"), waveform: [],
          ...normalizePlaybackSettings({}, 0), mode: "sequencer",
          sequencer: captured.settings,
          position: added.length ? { x: position.x + wideCardWidth + 40, y: position.y } : position }));
      }
      if (!added.length) { setMessage("That paired capture could not be prepared."); return; }
      editNodes((current) => added.reduce((nodes, node, index) =>
        appendCard(nodes, index === 0 ? { ...node, selected: true } : node),
        current.map((card) => card.selected ? { ...card, selected: false } : card)));
      setEventView(null); setHistoryView(null); setMomentsTab(null);
      revealCard(added[0].id);
      setMessage(added.length === 2
        ? `Paired capture: sound card + ${captured.eventCount} played ${captured.eventCount === 1 ? "event" : "events"} as a pattern, same ${bars} ${bars === 1 ? "bar" : "bars"}.`
        : hasAudio ? "Paired capture: sound card only — no notes or pads played in that window."
        : "Paired capture: pattern only — the mix was silent in that window.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "That paired capture could not be prepared.");
    } finally { finishOperation(); }
  }, [beginOperation, editNodes, finishOperation, makeNode, placeCard, revealCard]);

  // Groove extraction: onset-detect a sound card's region, quantize hits
  // to 16ths keeping their early/late offsets + velocities, and land
  // them in a Sequencer (new, or applied to an existing one) whose
  // steps then trigger with that feel. Amount scales it back to grid.
  const extractGrooveFromCard = useCallback(async (sourceId: string, targetSequencerId?: string) => {
    const source = nodesRef.current.find((node) => node.id === sourceId);
    if (!source?.data.sourceId || operationInProgress.current) return;
    if (!beginOperation("Extracting groove…")) return;
    try {
      const audio = await ensureAudioSource(source.data.sourceId);
      if (!audio) { setMessage("That card's audio could not be loaded."); return; }
      const start = source.data.sampleStart;
      const end = source.data.sampleEnd;
      const from = Math.floor(start * audio.sampleRate);
      const to = Math.min(audio.length, Math.ceil(end * audio.sampleRate));
      const mono = new Float32Array(Math.max(0, to - from));
      for (let channel = 0; channel < audio.numberOfChannels; channel++) {
        const data = audio.getChannelData(channel);
        for (let i = 0; i < mono.length; i++) mono[i] += data[from + i] / audio.numberOfChannels;
      }
      const bpm = source.data.tempo?.originalBpm ?? masterBpmRef.current;
      const extracted = extractGroove(mono, audio.sampleRate,
        { start: 0, end: mono.length / audio.sampleRate, bpm, name: source.data.sourceName });
      if (!extracted) { setMessage("No clear hits found in that region to extract a groove from."); return; }
      const row = { cardId: sourceId, steps: extracted.steps, velocities: extracted.velocities };
      if (targetSequencerId) {
        const target = nodesRef.current.find((node) => node.id === targetSequencerId);
        if (!target?.data.sequencer) return;
        updateSequencer(targetSequencerId, {
          rows: [...target.data.sequencer.rows.filter((entry) => entry.cardId !== sourceId), row]
            .slice(0, 16),
          length: extracted.length, groove: extracted.groove,
          djSync: target.data.sequencer.djSync,
        });
        setMessage(`Groove from “${source.data.sourceName}” applied — ${extracted.onsetCount} hits, offsets kept.`);
        return;
      }
      const names = new Set(nodesRef.current.map((node) => node.data.sourceName));
      let name = `${source.data.sourceName} groove`;
      let index = 2;
      while (names.has(name)) name = `${source.data.sourceName} groove ${index++}`;
      const node = makeNode({ id: crypto.randomUUID(), sourceId: "", duration: 0,
        sourceName: name, waveform: [], ...normalizePlaybackSettings({}, 0),
        mode: "sequencer", position: placeCard(),
        sequencer: { rows: [row], length: extracted.length, groove: extracted.groove } });
      editNodes((current) => appendCard(
        current.map((card) => card.selected ? { ...card, selected: false } : card),
        { ...node, selected: true }));
      revealCard(node.id);
      setMessage(`Extracted ${extracted.onsetCount} hits from “${source.data.sourceName}” — press Play, Amount dials the feel.`);
    } catch {
      setMessage("Couldn't extract a groove from that card.");
    } finally {
      finishOperation();
    }
  }, [beginOperation, editNodes, finishOperation, makeNode, placeCard, revealCard, updateSequencer]);

  const addEffect = useCallback((kind: "Filter" | "EQ" | "Delay" | "Reverb" | "Ducker" | "Drive" | "Compressor" | "Limiter" | "Resonator" | "Tape" | "Synth" | "Slicer" | "Granulator" | "Degrade" | "NoteEcho" | "NotePlayer" | "Vocoder" | "FreqShift" | "CrossSynth" | "Physical" | "Bus" | "LiveInput" | "ModulationFx" | "PitchShift" | "Transient" | "Gate") => {
    if (operationInProgress.current) return;
    const names = new Set(nodesRef.current.filter((node) => node.data.effect).map((node) => node.data.sourceName));
    const displayKind = kind === "NotePlayer" ? "Note FX" : kind === "NoteEcho" ? "Note FX"
       : kind === "FreqShift" ? "Shift" : kind === "CrossSynth" ? "Cross-synthesis"
      : kind === "Physical" ? "Physical modeling" : kind === "LiveInput" ? "Live Input" : kind === "ModulationFx" ? "Modulation FX" : kind === "PitchShift" ? "Shift" : kind === "Transient" ? "Transient shaper" : kind;
    let index = 1;
    while (names.has(`${displayKind} ${index}`)) index += 1;
    const settings = { Filter: defaultFilter, EQ: defaultEq, Delay: defaultDelay, Reverb: defaultReverb, Ducker: defaultDucker,
      Drive: defaultDistortion, Compressor: defaultCompressor, Limiter: defaultLimiter, Resonator: defaultResonator, Tape: defaultTape, Synth: defaultSynth, Slicer: defaultShuffler, Granulator: defaultGranulator, Degrade: defaultBitcrush, NoteEcho: defaultNoteEcho,
      NotePlayer: noteFxPresets.NotePlayer, Vocoder: defaultVocoder,
      FreqShift: defaultFreqShift, CrossSynth: defaultCrossSynth, Physical: defaultPhysical, Bus: defaultBus, LiveInput: defaultLiveInput, ModulationFx: defaultModulationFx, PitchShift: defaultPitchShift, Transient: defaultTransient, Gate: defaultGate };
    const card = makeEffect({ id: crypto.randomUUID(), name: `${displayKind} ${index}`, position: placeCard(), settings: settings[kind] });
    editNodes((current) => appendCard(current.map((node) => node.selected ? { ...node, selected: false } : node), { ...card, selected: true }));
    revealCard(card.id);
    return card.id;
  }, [editNodes, makeEffect, placeCard, revealCard]);

  const addModulator = useCallback((type: ModulatorSettings["type"], target?: ModulationTarget) => {
    if (operationInProgress.current) return;
    if (target) {
      const kind = parameterTarget(nodesRef.current.find(({ id }) => id === target.targetId)?.data);
      if (!acceptsModulation(kind, target.parameter) || nodesRef.current.some(({ data }) =>
        data.modulationTargets?.some((mapping) => modulationTargetKey(mapping) === modulationTargetKey(target)))) return;
    }
    const name = type === "lfo" ? "LFO" : type === "envelope" ? "Envelope follower" : "Automation";
    const names = new Set(nodesRef.current.filter(({ data }) => data.modulator).map(({ data }) => data.sourceName));
    let index = 1;
    while (names.has(`${name} ${index}`)) index++;
    const node = makeModulator({ id: crypto.randomUUID(), name: `${name} ${index}`, position: placeCard(),
      settings: { ...(type === "lfo" ? defaultLfo : type === "envelope" ? defaultEnvelope : defaultPattern), ...(target && { bypass: true }) } });
    editNodes((current) => target
      ? appendCard(current, { ...node, data: { ...node.data, modulationTargets: [target] } })
      : appendCard(current.map((card) => card.selected ? { ...card, selected: false } : card), { ...node, selected: true }));
    revealCard(node.id);
    return node.id;
  }, [editNodes, makeModulator, placeCard, revealCard]);

  // Gesture automation: record one bar of knob movement into an
  // Automation card mapped to that knob (created or overwritten).
  const [gestureRecording, setGestureRecording] = useState<ModulationTarget | null>(null);
  const gestureRef = useRef<{ target: ModulationTarget; startedAt: number; durationMs: number;
    startPosition: number; samples: { at: number; position: number }[]; timer: number; interval: number } | null>(null);
  const knobPosition = useCallback((target: ModulationTarget) => {
    const node = nodesRef.current.find(({ id }) => id === target.targetId);
    const control = document.querySelector<HTMLInputElement>(
      `.react-flow__node[data-id="${CSS.escape(target.targetId)}"] input[data-modulation-parameter="${target.parameter}"]`);
    if (!control || !node) return undefined;
    const value = control.valueAsNumber;
    if (target.parameter === "sampleStart" || target.parameter === "sampleEnd") {
      return node.data.duration > 0 ? Math.max(0, Math.min(1, value / node.data.duration)) : 0;
    }
    if (target.parameter === "attack" || target.parameter === "decay" || target.parameter === "envRelease") {
      return parameterPosition(target.parameter, value * 1000);
    }
    if (target.parameter === "sustain") return Math.max(0, Math.min(1, value));
    return parameterPosition(target.parameter, value);
  }, []);
  const finishGesture = useCallback(() => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    gestureRef.current = null;
    window.clearTimeout(gesture.timer);
    window.clearInterval(gesture.interval);
    setGestureRecording(null);
    const steps = gestureToSteps(gesture.samples, gesture.durationMs, gesture.startPosition, gestureSteps);
    const settings: ModulatorSettings = { type: "pattern", bars: gestureBars, curve: "ramp", steps, bypass: false };
    const existing = nodesRef.current.find(({ data }) => data.modulator?.type === "pattern"
      && data.modulationTargets?.some((entry) => modulationTargetKey(entry) === modulationTargetKey(gesture.target)));
    if (existing) {
      editNodes((current) => current.map((node) => node.id === existing.id
        ? { ...node, data: { ...node.data, modulator: settings } } : node));
    } else {
      const names = new Set(nodesRef.current.filter(({ data }) => data.modulator).map(({ data }) => data.sourceName));
      let index = 1;
      while (names.has(`Automation ${index}`)) index++;
      const node = makeModulator({ id: crypto.randomUUID(), name: `Automation ${index}`,
        position: placeCard(), settings });
      editNodes((current) => appendCard(current,
        { ...node, data: { ...node.data, modulationTargets: [gesture.target] } }));
      revealCard(node.id);
    }
    setMessage(`Recorded ${parameterRegistry[gesture.target.parameter].label} movement — looping over ${gestureBars} bar.`);
  }, [editNodes, makeModulator, placeCard, revealCard]);
  const startGesture = useCallback((target: ModulationTarget) => {
    if (operationInProgress.current || gestureRef.current) return;
    const startPosition = knobPosition(target);
    if (startPosition === undefined) { setMessage("That knob is not on screen to record."); return; }
    const durationMs = gestureBars * meterBeatsPerBar(timeSignatureRef.current) * 60_000 / masterBpmRef.current;
    const gesture = { target, startedAt: performance.now(), durationMs, startPosition,
      samples: [] as { at: number; position: number }[], timer: 0, interval: 0 };
    gesture.interval = window.setInterval(() => {
      const position = knobPosition(target);
      if (position !== undefined) gesture.samples.push({ at: performance.now() - gesture.startedAt, position });
    }, 30);
    gesture.timer = window.setTimeout(finishGesture, durationMs);
    gestureRef.current = gesture;
    setGestureRecording(target);
    setMessage(`Recording ${parameterRegistry[target.parameter].label} movement — drag the knob for one bar.`);
  }, [finishGesture, knobPosition]);

  const addRecording = useCallback(async (file: File, paired = false) => {
    if (!beginOperation("Preparing recording…")) { setMessage("The recording is ready. Choose Add recorded take when the current operation finishes."); return false; }
    try {
      const audio = await manageAudio(file, file.name);
      if (!audio) return false;
      const position = placeCard();
      const node = makeNode({ id: crypto.randomUUID(), ...wholeAudio(audio), position });
      const added: SoundThingNode[] = [{ ...node, selected: true }];
      // Paired take (Alex): a normal recording while playing a card
      // also brings the notes/pads played during the take as a
      // pattern beside it. No notes played = just the take, as before.
      if (paired) {
        const { beat, bpm } = masterBeatPhase();
        const takeBeats = audio.duration * bpm / 60;
        if (takeBeats > 0 && takeBeats <= 16) {
          const captured = actionsToSequencerWindow(recentActions(), beat - takeBeats, beat);
          if (captured.settings.rows.length) {
            const names = new Set(nodesRef.current.map((entry) => entry.data.sourceName));
            let name = "Captured pattern"; let index = 2;
            while (names.has(name)) name = `Captured pattern ${index++}`;
            added.push(makeNode({ id: crypto.randomUUID(), sourceId: "", duration: 0,
              sourceName: name, waveform: [], ...normalizePlaybackSettings({}, 0),
              mode: "sequencer", sequencer: captured.settings,
              position: { x: position.x + wideCardWidth + 40, y: position.y } }));
            setMessage(`Recording + ${captured.eventCount} played ${captured.eventCount === 1 ? "event" : "events"} as a pattern beside it.`);
          }
        }
      }
      editNodes((current) => added.reduce((nodes, entry) => appendCard(nodes, entry),
        current.map((card) => card.selected ? { ...card, selected: false } : card)));
      revealCard(node.id);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The recording could not be added.");
      return false;
    } finally { finishOperation(); }
  }, [beginOperation, finishOperation, makeNode, placeCard, editNodes, revealCard]);

  useEffect(() => {
    let cancelled = false;
    const access = openWorkspaceAccess();
    workspaceAccess.current = access;
    function releaseOnExit(event: PageTransitionEvent) {
      if (!event.persisted) access.close();
    }
    window.addEventListener("pagehide", releaseOnExit);
    async function restore() {
      try {
        await access.ready;
        if (cancelled) return;
        const { current, previous, currentExists } = await loadWorkspaces();
        if (cancelled) return;
        setHasPreviousWorkspace(previous !== null);
        // First run only: no saved workspace record at all. The demo is
        // ephemeral until edited (autosave adopts it on first change) and
        // never replaces real work. E2E runs opt in with ?demo=1.
        const demoWanted = !currentExists && previous === null
          && (import.meta.env.VITE_TEST_HOOKS !== "1"
            || new URLSearchParams(window.location.search).get("demo") === "1");
        if (demoWanted) {
          try {
            const demo = await buildDemoWorkspace(manageAudio);
            if (cancelled) return;
            if (demo) {
              // applyWorkspace disposes retained buffers and re-retains only
              // this map; the demo must pass its decoded audio or Play finds
              // no buffer (Firefox demo bug: cards silent, new cards fine).
              applyWorkspace(demo, await prepareWorkspaceAudio(demo));
              return;
            }
          } catch { /* fall through to the empty canvas */ }
        }
        let lazy: Map<string, LazyAudioSource>;
        try {
          lazy = await lazyWorkspaceAudio(current);
        } catch (error) {
          if (!cancelled) applyWorkspace(current, new Map());
          throw error;
        }
        if (cancelled) return;
        applyWorkspace(current, new Map(), lazy);
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : "Could not restore the saved workspace.");
      } finally {
        if (!cancelled) {
          workspaceReady.current = true;
          finishOperation();
          // Indexing older sources for reuse reads every blob; keep it off
          // the restore path so cards are usable immediately.
          void backfillSourceHashes().catch(() => {
            if (!cancelled) setMessage("Some older audio sources could not be indexed for reuse.");
          });
        }
      }
    }
    void restore();
    return () => {
      cancelled = true;
      window.removeEventListener("pagehide", releaseOnExit);
      access.close();
    };
  }, [applyWorkspace, finishOperation]);

  const saveProject = useCallback(async (saveAs = false, downloadFilename?: string) => {
    if (!beginOperation("Saving project…")) return;
    try {
      const locationBeforeSave = currentProject.current;
      let handle = saveAs ? undefined : locationBeforeSave.projectHandle;
      const suggestion = suggestedProjectName(locationBeforeSave.projectHandle?.name ?? locationBeforeSave.downloadName, saveAs);
      const filename = downloadFilename ?? `${suggestion}.soundthing`;

      // Ask for access during the click, before preparing the archive.
      if (handle) await requestProjectWriteAccess(handle);
      else if (!downloadFilename && (saveAs || !locationBeforeSave.downloadName)) {
        // Save overwrites the current project: with a known handle or
        // download name there is no picker/prompt. Only Save As (or a
        // first-ever save) asks where the new file goes.
        handle = await chooseProjectToSave(filename);
        if (saveAs && !handle) {
          setDownloadSuggestion(suggestion);
          return;
        }
      }

      const snapshot = readWorkspace();
      const { soundThings, masterBpm, masterLimiter: limiterSettings, masterEq: eqSettings, routing } = snapshot;
      const sources = await loadAudioSources([...referencedSourceIds(soundThings, routing)]);
      const embeddedTheme = includeThemeInProject()
        ? projectThemeRef.current ?? portableTheme(activeThemeName(readThemes()), readThemes().colors)
        : undefined;
      const project = await createProjectFile(soundThings, sources, masterBpm ?? defaultBpm, routing, limiterSettings, snapshot.colorGroups, eqSettings ?? defaultMasterEq, snapshot.scenes, embeddedTheme, snapshot.timeSignature, snapshot.performWidgets);
      const location = handle ? { projectHandle: handle } : { downloadName: filename };
      if (handle) {
        await writeFile(handle, project);
        currentProject.current = location;
        lastSavedWorkspace.current = snapshotKey(snapshot);
      }
      try {
        await saveWorkspace({ soundThings, masterBpm, timeSignature: snapshot.timeSignature, masterLimiter: limiterSettings, masterEq: eqSettings, routing, scenes: snapshot.scenes, performWidgets: snapshot.performWidgets, colorGroups: snapshot.colorGroups, projectTheme: embeddedTheme, ...location, hasUnsavedChanges: false });
        lastAutosavedKey.current = snapshotKey(snapshot);
      } catch (error) {
        if (!handle) throw error;
        rememberProject(handle.name, handle);
        setMessage(`Saved ${handle.name}. Browser workspace recovery could not be updated.`);
        return;
      }
      if (!handle) {
        downloadFile(project, filename);
        currentProject.current = location;
        lastSavedWorkspace.current = snapshotKey(snapshot);
      }
      projectThemeRef.current = embeddedTheme;
      rememberProject(handle?.name ?? filename, handle);
      setMessage(handle ? `Saved ${handle.name}.` : `Saved and downloaded a project containing ${soundThings.length} sound thing(s).`);
    } catch (error) {
      setMessage(error instanceof DOMException && error.name === "AbortError" ? "Save canceled."
        : error instanceof Error ? error.message : "Project could not be saved.");
    } finally { finishOperation(); }
  }, [beginOperation, finishOperation, readWorkspace, rememberProject]);

  useEffect(() => {
    function onSaveKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      if (!event.repeat && downloadSuggestion === undefined) void saveProject(event.shiftKey);
    }
    window.addEventListener("keydown", onSaveKey);
    return () => window.removeEventListener("keydown", onSaveKey);
  }, [saveProject, downloadSuggestion]);

  const audioProtection = useCallback(() => {
    const { soundThings, routing } = readWorkspace();
    const projectSources = referencedSourceIds(soundThings, routing);
    const protectedSources = new Set(projectSources);
    for (const { nodes } of history.snapshots()) {
      for (const id of referencedSourceIds(storedSoundThings(nodes), canvasRouting(nodes))) protectedSources.add(id);
    }
    return { projectSources, protectedSources };
  }, [history, readWorkspace]);

  useEffect(() => {
    if (!settingsOpen || busy !== null) return;
    let active = true;
    const { projectSources, protectedSources } = audioProtection();
    setStorageSummary(null);
    setStorageError(false);
    void summarizeAudioStorage(projectSources, protectedSources).then(
      (summary) => { if (active) setStorageSummary(summary); },
      () => { if (active) setStorageError(true); },
    );
    return () => { active = false; };
  }, [settingsOpen, busy, cardContents, historyControls, audioProtection]);

  const cleanAudio = useCallback(async () => {
    if (captureActive.current || !beginOperation("Checking unused audio…")) return;
    try {
      const result = await workspaceAccess.current?.exclusively(async () => {
        if (hasAudioInUse()) return "Stop playback, including paused sounds, before cleaning audio.";
        const { protectedSources } = audioProtection();
        const unused = await listUnusedAudioSources(protectedSources);
        if (!unused.length) return "There is no unused audio to remove.";
        const noun = unused.length === 1 ? "audio source" : "audio sources";
        if (!window.confirm(`Remove ${unused.length} unused ${noun} from this browser? Close any older SoundThing tabs before continuing.`)) return "Kept the unused audio.";
        const removed = await deleteUnusedAudioSources(unused, protectedSources);
        releaseAudioSources(removed);
        return `Removed ${removed.length} unused ${removed.length === 1 ? "audio source" : "audio sources"}.`;
      });
      setMessage(result === null ? "Close the other SoundThing tabs to clean unused audio." : result ?? "Audio cleanup is unavailable in this browser.");
    } catch { setMessage("Audio cleanup could not finish."); }
    finally { finishOperation(); }
  }, [beginOperation, finishOperation, audioProtection, captureActive]);

  const openProject = useCallback(async (selectedFile?: File, selectedHandle?: FileSystemFileHandle) => {
    if (captureActive.current || !beginOperation("Opening project…")) return;
    try {
      const projectHandle = selectedHandle ?? (selectedFile ? undefined : await chooseProjectToOpen());
      const file = selectedFile ?? await projectHandle?.getFile();
      if (!file) return;
      const project = await readProjectFile(file);
      const previous = readWorkspace();
      if (previous.hasUnsavedChanges && !window.confirm(
        "Open this project? Your unsaved canvas will be kept under Restore previous workspace.",
      )) {
        setMessage("Kept the current workspace.");
        return;
      }
      const sourceIdMap = new Map<string, string>();
      const importedSources: AudioSourceRecord[] = [];
      // Lazy open: hash (for dedupe/sharing) a few at a time, but decode
      // nothing — duration + waveform peaks are already in the project
      // file, so cards render immediately and audio decodes on first use.
      let nextSource = 0;
      const hashed = new Array<AudioSourceRecord>(project.audioSources.length);
      await Promise.all(Array.from({ length: Math.min(4, project.audioSources.length) }, async () => {
        while (nextSource < project.audioSources.length) {
          const index = nextSource++;
          const source = project.audioSources[index];
          const bytes = await source.blob.arrayBuffer();
          hashed[index] = { ...source, id: crypto.randomUUID(), contentHash: await hashAudioBytes(bytes) };
        }
      }));
      for (const [index, record] of hashed.entries()) {
        sourceIdMap.set(project.audioSources[index].id, record.id);
        importedSources.push(record);
      }

      const importedThings = project.soundThings.map((thing) => remapSources(thing, sourceIdMap));
      const routing = remapRoutingSources(project.routing, sourceIdMap);
      const result = await replaceWorkspace({ soundThings: importedThings, hasUnsavedChanges: false,
        masterBpm: project.masterBpm, timeSignature: project.timeSignature, masterLimiter: project.masterLimiter, masterEq: project.masterEq, routing, scenes: project.scenes, performWidgets: project.performWidgets, colorGroups: project.colorGroups, projectTheme: project.theme, projectHandle, downloadName: projectHandle ? undefined : file.name }, previous, importedSources);
      applyWorkspace(result.current, new Map(), await lazyWorkspaceAudio(result.current));
      rememberProject(file.name, projectHandle);
      // Offer the embedded theme only when it would actually change the
      // look; the recipient's own theme stays until they pick otherwise.
      if (project.theme && JSON.stringify(project.theme.colors) !== JSON.stringify(readThemes().colors)) {
        setPendingProjectTheme(project.theme);
      }
      setSettingsOpen(false);
      setHasPreviousWorkspace(true);
      setMessage(`Opened ${file.name}: ${importedThings.length} sound thing(s) and ${new Set(result.remappedIds.values()).size} audio source(s).`);
    } catch (error) {
      setMessage(error instanceof DOMException && error.name === "AbortError" ? "Open canceled."
        : error instanceof Error ? error.message : "Project could not be opened.");
    } finally {
      finishOperation();
    }
  }, [applyWorkspace, beginOperation, captureActive, finishOperation, readWorkspace, rememberProject]);

  const openRecentProject = useCallback(async (entry: RecentProject) => {
    if (entry.handle) {
      try {
        if (await requestProjectReadAccess(entry.handle)) {
          await openProject(undefined, entry.handle);
          return;
        }
      } catch {
        // Fall through to asking for the file.
      }
      setMessage(`Couldn't reopen ${entry.name} directly. Choose the file to open it.`);
    } else {
      setMessage(`Choose ${entry.name} to open it.`);
    }
    if (canOpenProjectFile) void openProject();
    else projectInput.current?.click();
  }, [openProject]);

  const clearRecent = useCallback(() => {
    setRecentProjects([]);
    void clearRecentProjects();
  }, []);

  const selectCanvasSound = useCallback((id: string) => {
    setNodes((current) => current.map((node) => ({ ...node, selected: node.id === id })));
    void fitView({ nodes: [{ id }], padding: 0.15, maxZoom: 1.6, duration: 220 });
  }, [fitView, setNodes]);

  const restorePreviousWorkspace = useCallback(async () => {
    if (captureActive.current || !beginOperation("Restoring previous workspace…")) return;
    try {
      const { previous } = await loadWorkspaces();
      if (!previous) {
        setHasPreviousWorkspace(false);
        setMessage("There is no previous workspace to restore.");
        return;
      }
      const current = readWorkspace();
      if (current.hasUnsavedChanges && !window.confirm(
        "Restore the previous workspace? Your unsaved canvas will take its place in the recovery slot.",
      )) {
        setMessage("Kept the current workspace.");
        return;
      }
      const lazy = await lazyWorkspaceAudio(previous);
      const restored = await replaceWorkspace(previous, current);
      applyWorkspace(restored.current, new Map(), lazy);
      setSettingsOpen(false);
      setMessage("Restored the previous workspace.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not restore the previous workspace.");
    } finally {
      finishOperation();
    }
  }, [applyWorkspace, beginOperation, captureActive, finishOperation, readWorkspace]);

  const newProject = useCallback(async () => {
    if (captureActive.current || !beginOperation("Starting new project…")) return;
    try {
      const current = readWorkspace();
      const hasWork = current.soundThings.length > 0 || routingEffects(current.routing).length > 0
        || (current.routing?.modulators?.length ?? 0) > 0;
      if (!hasWork && !current.hasUnsavedChanges) {
        setMessage("Already a blank project.");
        return;
      }
      if (!window.confirm(
        "Start a new project? The current canvas will be kept under Restore previous workspace.",
      )) {
        setMessage("Kept the current workspace.");
        return;
      }
      const blank: WorkspaceSnapshot = { soundThings: [], hasUnsavedChanges: false,
        masterBpm: defaultBpm, masterLimiter: defaultMasterLimiter, masterEq: defaultMasterEq };
      const result = await replaceWorkspace(blank, current);
      applyWorkspace(result.current, new Map());
      setSettingsOpen(false);
      setHasPreviousWorkspace(true);
      setMessage("New blank project. The previous canvas is under Restore previous workspace in Settings.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "New project could not be started.");
    } finally {
      finishOperation();
    }
  }, [applyWorkspace, beginOperation, captureActive, finishOperation, readWorkspace]);

  const startFileDrag = (transfer: DataTransfer, read: () => Promise<File>) => {
    const id = crypto.randomUUID();
    folderDrag.current = { id, read };
    transfer.setData(folderAudioType, id);
    transfer.effectAllowed = "copy";
  };

  const onDrop = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (operationInProgress.current) return;
    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const deviceId = event.dataTransfer.getData(deviceDragType);
    if (deviceId) { insertDeviceAt.current?.(deviceId, position); return; }
    const file = folderDrag.current;
    if (file && event.dataTransfer.getData(folderAudioType) === file.id) {
      folderDrag.current = null;
      void addFiles(file.read, position);
      return;
    }
    const id = event.dataTransfer.getData(cardAudioType);
    if (carriesPadSequence(event.dataTransfer)) { void padsToCard(id, position); return; }
    const region = draggedRegion(nodesRef.current.find((node) => node.id === id)?.data, event.dataTransfer);
    if (region) {
      const card = makeNode({ id: crypto.randomUUID(), sourceId: region.part.sourceId, sourceName: region.part.name, duration: region.duration,
        waveform: region.waveform, ...normalizePlaybackSettings({ sampleStart: region.part.start, sampleEnd: region.part.end, ...region.fades, ...region.playback }, region.duration), position });
      editNodes((current) => appendCard(current, card));
    } else if (event.dataTransfer.files.length) void addFiles(event.dataTransfer.files, position);
  }, [addFiles, makeNode, padsToCard, screenToFlowPosition, editNodes]);

  const onDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }, []);

  function showParameterMenu(element: EventTarget | null, x?: number, y?: number) {
    if (!(element instanceof Element) || operationInProgress.current) return false;
    const control = element.closest<HTMLInputElement>("input[data-modulation-parameter]");
    // Knobs open their own menu (automation + bookmark + reset) via
    // knobMenuEvent; this path serves the Morph/Macro XY sliders.
    if (!control || control.dataset.knob) return false;
    const id = control.closest(".react-flow__node")?.getAttribute("data-id");
    const card = nodesRef.current.find((node) => node.id === id);
    const kind = parameterTarget(card?.data);
    const parameter = control.dataset.modulationParameter;
    const macroParam = parameter === "macro1" || parameter === "macro2" || parameter === "macro3" || parameter === "macro4";
    if (!id || !parameter || !(macroParam ? card?.data.device || card?.data.macroXy : acceptsModulation(kind, parameter))) return false;
    const rect = control.getBoundingClientRect();
    setParameterMenu({ target: { targetId: id, parameter: parameter as MacroParameter }, control,
      x: Math.max(8, Math.min(x ?? rect.right, window.innerWidth - 210)),
      y: Math.max(8, Math.min(y ?? rect.bottom, window.innerHeight - 320)) });
    return true;
  }
  // Every knob's right-click menu. Automation items appear only when
  // the knob is a real modulation target; bookmark/reset always do.
  useEffect(() => {
    const open = (event: Event) => {
      if (operationInProgress.current) return;
      const knob = (event as CustomEvent<KnobMenuDetail>).detail;
      const card = nodesRef.current.find((node) => node.id === knob.nodeId);
      const parameter = knob.parameter;
      const macroParam = parameter === "macro1" || parameter === "macro2" || parameter === "macro3" || parameter === "macro4";
      const accepted = Boolean(knob.nodeId && parameter
        && (macroParam ? card?.data.device || card?.data.macroXy
          : acceptsModulation(parameterTarget(card?.data), parameter)));
      event.preventDefault();
      setParameterMenu({ knob, control: knob.control,
        ...(accepted && { target: { targetId: knob.nodeId!, parameter: parameter as MacroParameter } }),
        x: Math.max(8, Math.min(knob.x, window.innerWidth - 210)),
        y: Math.max(8, Math.min(knob.y, window.innerHeight - 340)) });
    };
    window.addEventListener(knobMenuEvent, open);
    return () => window.removeEventListener(knobMenuEvent, open);
  }, []);
  function closeParameterMenu(restoreFocus = true) {
    if (restoreFocus) parameterMenu?.control.focus({ preventScroll: true });
    setParameterMenu(undefined);
  }
  const menuIsMacro = parameterMenu?.target?.parameter === "macro1" || parameterMenu?.target?.parameter === "macro2"
    || parameterMenu?.target?.parameter === "macro3" || parameterMenu?.target?.parameter === "macro4";
  const menuSource = parameterMenu?.target && nodes.find(({ data }) => data.modulationTargets?.some((entry) =>
    modulationTargetKey(entry) === modulationTargetKey(parameterMenu.target as ModulationTarget)));

  // Arrange layout: sound cards grouped by named color on the left
  // (stable palette order), each group a grid sized by its count
  // (2 cards = 2x1, 4 = 2x2, 6 = 3x2, sqrt columns). Right zone:
  // modulators on top, effects below them, each following the same
  // count-sized grid rule. Pattern/Sequencer/New Sound live in the
  // sound zone.
  const applyMasterBpm = useCallback((bpm: number | undefined, group?: symbol) => {
    if (bpm === undefined || bpm === masterBpmRef.current || operationInProgress.current
      || captureActive.current?.fixed || captureActive.current?.countIn) return;
    recordEdit(group);
    if (tempoRampBars > 0) {
      // Glide over the chosen bars, phase preserved; the displayed
      // BPM follows the ramp, sequencers read the live value.
      setMasterTempo(bpm, tempoRampBars, (current, done) => {
        masterBpmRef.current = current;
        setMasterBpm(Math.round(current * 10) / 10);
        if (done) { masterBpmRef.current = bpm; setMasterBpm(bpm); }
      });
    } else {
      masterBpmRef.current = bpm;
      setMasterBpm(bpm);
      setMasterTempo(bpm);
    }
    setNodes(nodesRef.current);
  }, [recordEdit, setNodes, tempoRampBars]);

  // Tap tempo: each tap averages the recent intervals into master BPM;
  // a pause over tapTempoResetMs starts a fresh series. One undo step
  // per series (grouped history record).
  const tapTempo = useCallback(() => {
    if (operationInProgress.current || captureActive.current?.fixed || captureActive.current?.countIn) return;
    const now = performance.now();
    const series = tapSeries.current;
    if (!series.times.length || now - series.times[series.times.length - 1] > tapTempoResetMs) {
      series.times = [];
      series.group = Symbol();
    }
    series.times = [...series.times, now].slice(-9);
    setTapCount(series.times.length);
    window.clearTimeout(series.timer);
    series.timer = window.setTimeout(() => { series.times = []; setTapCount(0); }, tapTempoResetMs);
    const bpm = tapTempoBpm(series.times);
    if (bpm !== undefined) {
      applyMasterBpm(bpm, series.group);
      setMessage(`Tap tempo ${bpm} BPM`);
    }
  }, [applyMasterBpm]);

  const arrangeCards = useCallback(() => {
    if (operationInProgress.current || !nodesRef.current.length) return;
    // Arrange the viewed level only: device children are real nodes but
    // hidden behind their device card, so counting them would leave
    // gaps in the visible grids and scramble the inside layout.
    const openId = openDevicePathRef.current.at(-1);
    const all = nodesRef.current.filter(node => (node.data.deviceParentId ?? undefined) === openId);
    if (!all.length) return;
    // Measured size is the overview tile when zoomed out; arrange math
    // needs the full card size or zones overlap (CI #460). Height must
    // be the real full height, not a fixed estimate: in Poles mode the
    // estimate error put card bottoms off the pole (CI #462). Use the
    // measured height when the card is full-size, else the last
    // full-size measurement, else a per-kind estimate.
    const fullWidthOf = (node: SoundThingNode) => node.data.rack ? rackCardWidth
      : node.data.pattern ? chainCardWidth
      : node.data.effect || node.data.modulator || node.data.sequencer || node.data.device
        ? defaultCardWidth : wideCardWidth;
    // Actual size, never an underestimate: the widest/tallest of the
    // live measurement (only when it is the full card, not an
    // overview tile), the last full-size measurement, the per-kind
    // CSS width, and a generous per-kind height estimate. Arrange
    // overlapping came from trusting one of these alone.
    const widthOf = (node: SoundThingNode) => Math.max(
      fullWidthOf(node),
      fullCardSizes.current.get(node.id)?.width ?? 0,
      (node.measured?.width ?? 0) >= fullWidthOf(node) * 0.85 ? node.measured!.width! : 0);
    const heightOf = (node: SoundThingNode) => Math.max(
      node.data.rack ? 760 : node.data.effect || node.data.modulator ? 460
        : node.data.pattern || node.data.sequencer ? 560 : node.data.device ? 300 : 900,
      fullCardSizes.current.get(node.id)?.height ?? 0,
      (node.measured?.width ?? 0) >= fullWidthOf(node) * 0.85 ? node.measured?.height ?? 0 : 0);
    const gap = 56, zoneGap = 240;
    const sounds = all.filter(node => !node.data.effect && !node.data.modulator);
    const modulators = all.filter(node => node.data.modulator);
    const effects = all.filter(node => node.data.effect);
    const positions = new Map<string, { x: number; y: number }>();
    // One count-sized grid (sqrt columns) for every Arrange zone:
    // sound color groups, modulators, and effects all follow it.
    const layoutGrid = (group: SoundThingNode[], originX: number, originY: number) => {
      if (!group.length) return { width: 0, height: 0 };
      const cols = Math.ceil(Math.sqrt(group.length));
      // Column/row pitches are grid-pitch multiples (card + gap
      // rounded up), so Arrange positions are already on the snap
      // grid and snapping cannot round neighbours into each other.
      const pitchOf = (size: number) =>
        Math.ceil((size + gap) / canvasGridPitch) * canvasGridPitch;
      const colWidths = Array.from({ length: cols }, (_, col) =>
        Math.max(...group.filter((_, i) => i % cols === col).map(widthOf)));
      const colPitches = colWidths.map(pitchOf);
      const rows = Math.ceil(group.length / cols);
      const rowHeights = Array.from({ length: rows }, (_, row) =>
        Math.max(...group.slice(row * cols, row * cols + cols).map(heightOf)));
      // Poles mode: each grid row sits on a pole — row bottoms land on
      // pole tops, rows pushed to the next pole when they would crowd.
      const poles = canvasBackgroundRef.current === "poles";
      const rowY: number[] = [];
      let cursor = originY;
      for (const rowHeight of rowHeights) {
        if (poles) {
          const bottom = Math.ceil((cursor + rowHeight) / canvasPolePitch) * canvasPolePitch;
          rowY.push(bottom - rowHeight);
          cursor = bottom + gap;
        } else {
          rowY.push(cursor);
          cursor += pitchOf(rowHeight);
        }
      }
      group.forEach((node, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        positions.set(node.id, {
          x: originX + colPitches.slice(0, col).reduce((sum, w) => sum + w, 0),
          // Shorter cards in a pole row sit on the same pole as the tallest.
          y: poles ? rowY[row] + rowHeights[row] - heightOf(node) : rowY[row],
        });
      });
      return {
        width: colPitches.reduce((sum, w) => sum + w, 0) - gap,
        height: poles ? cursor - gap - originY : cursor - originY,
      };
    };
    // Left: one grid per color group, groups stacked in palette order.
    const order: (CardColor | undefined)[] = [...cardColors, undefined];
    const groups = order.map(color => sounds.filter(node => node.data.color === color)).filter(group => group.length);
    let leftWidth = 0, y = 0;
    for (const group of groups) {
      const size = layoutGrid(group, 0, y);
      leftWidth = Math.max(leftWidth, size.width);
      y += size.height + gap;
    }
    // Right zone: modulator grid on top, effect grid below it.
    const rightX = leftWidth ? leftWidth + zoneGap : 0;
    const modulatorSize = layoutGrid(modulators, rightX, 0);
    layoutGrid(effects, rightX, modulators.length ? modulatorSize.height + zoneGap : 0);
    // Snap first, then resolve: independent rounding can move
    // neighbours into each other, so collision-freedom is checked
    // on the final snapped positions with actual card sizes.
    const poles = canvasBackgroundRef.current === "poles";
    const byId = new Map(all.map(node => [node.id, node]));
    const snapped = resolveArrangeOverlaps(
      [...positions].map(([id, position]) => {
        const node = byId.get(id)!;
        return { id, width: widthOf(node), height: heightOf(node),
          position: poles ? snapToPoles(position, heightOf(node)) : snapToGrid(position) };
      }), 40, poles);
    editNodes(current => current.map(node => snapped.has(node.id)
      ? { ...node, position: snapped.get(node.id)! } : node));
    const names = groups.map(group => {
      const color = group[0].data.color;
      return color ? (colorGroupsRef.current?.[color] ?? color) : "uncolored";
    });
    setMessage(`Arranged: ${names.join(" · ")}${modulators.length ? " · modulators right" : ""}${effects.length ? " · effects below modulators" : ""}.`);
    window.setTimeout(() => void fitView({ maxZoom: 1.2, padding: 0.08 }), 60);
  }, [editNodes, fitView]);

  // Wheel zoom anywhere on the canvas, including hovering a card, except
  // over a waveform (that zooms the waveform view). Inner
  // scrollable areas (lists, popovers, panels) keep their own scrolling
  // while they can still scroll in that direction.
  const onCanvasWheel = useCallback((event: React.WheelEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest(".react-flow__controls, .react-flow__minimap, .settings-panel, .files-panel, select, .waveform-editor")) return;
    // Piano roll: wheel always scrolls the roll, never zooms the
    // canvas — including at the roll's top/bottom edge.
    const rollScroll = target.closest<HTMLElement>(".piano-roll-scroll");
    if (rollScroll) {
      const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? rollScroll.clientHeight : 1;
      rollScroll.scrollTop += event.deltaY * unit;
      rollScroll.scrollLeft += event.deltaX * unit;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const lanes = target.closest<HTMLElement>(".pattern-columns");
    if (lanes && (event.shiftKey || event.deltaX) && lanes.scrollWidth > lanes.clientWidth) {
      event.stopPropagation();
      return;
    }
    let element: Element | null = target;
    while (element && !element.classList.contains("canvas-wrap")) {
      const style = window.getComputedStyle(element);
      if ((style.overflowY === "auto" || style.overflowY === "scroll")
        && element.scrollHeight > element.clientHeight + 1) {
        const canScroll = event.deltaY < 0 ? element.scrollTop > 0
          : element.scrollTop + element.clientHeight < element.scrollHeight - 1;
        if (canScroll) {
          // Scroll the area ourselves and keep React Flow's zoom
          // handler from also taking the wheel (in Firefox the zoom
          // wins and the native scroll never happens).
          const delta = event.deltaMode === 1 ? event.deltaY * 33
            : event.deltaMode === 2 ? event.deltaY * element.clientHeight : event.deltaY;
          element.scrollTop += delta;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        // At this area's edge: keep looking outward (Firefox computes
        // overflow-y:auto on overflow-x:auto ancestors, which would
        // otherwise shadow the real scrollable lane).
      }
      element = element.parentElement;
    }
    event.preventDefault();
    event.stopPropagation();
    const viewport = getViewport();
    const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaMode === 2 ? event.deltaY * 400 : event.deltaY;
    const zoom = Math.min(2, Math.max(0.1, viewport.zoom * Math.exp(-delta * 0.0015)));
    if (zoom === viewport.zoom) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const scale = zoom / viewport.zoom;
    noteGestureViewportMove();
    void setViewport({ x: px - (px - viewport.x) * scale, y: py - (py - viewport.y) * scale, zoom });
  }, [getViewport, setViewport]);

  // WASD pans the canvas with continuous velocity: held keys accelerate
  // on rAF (no per-repeat step jitter), release glides to a stop. WASD is
  // reserved for panning (never instrument/pad keys); typing always wins.
  useEffect(() => {
    const held = new Set<string>();
    let velocity = { x: 0, y: 0 };
    let frame = 0;
    let last = 0;
    let fast = false;
    function tick(now: number) {
      frame = 0;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      // Target velocity from held keys (diagonals normalized); Shift is fast.
      let tx = (held.has("a") ? 1 : 0) - (held.has("d") ? 1 : 0);
      let ty = (held.has("w") ? 1 : 0) - (held.has("s") ? 1 : 0);
      const magnitude = Math.hypot(tx, ty);
      const speed = fast ? 2200 : 900;
      if (magnitude) { tx = tx / magnitude * speed; ty = ty / magnitude * speed; }
      // Exponential approach: snappy acceleration, smooth glide-out.
      const blend = 1 - Math.exp(-dt * (magnitude ? 14 : 9));
      velocity = { x: velocity.x + (tx - velocity.x) * blend, y: velocity.y + (ty - velocity.y) * blend };
      if (Math.hypot(velocity.x, velocity.y) < 4 && !magnitude) { velocity = { x: 0, y: 0 }; return; }
      const viewport = getViewport();
      void setViewport({ ...viewport, x: viewport.x + velocity.x * dt, y: viewport.y + velocity.y * dt });
      frame = requestAnimationFrame(tick);
    }
    function start() {
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      const key = event.key.toLowerCase();
      if (!["w", "a", "s", "d"].includes(key)) return;
      if (event.target instanceof Element
        && event.target.closest("input, select, textarea, [contenteditable]")) return;
      event.preventDefault();
      fast = event.shiftKey;
      if (!held.has(key) && !event.repeat) {
        // Tap impulse so a quick press still moves before first frame.
        velocity = { x: velocity.x + (key === "a" ? 300 : key === "d" ? -300 : 0),
          y: velocity.y + (key === "w" ? 300 : key === "s" ? -300 : 0) };
      }
      held.add(key);
      start();
    }
    function onKeyUp(event: KeyboardEvent) {
      held.delete(event.key.toLowerCase());
      if (event.key === "Shift") fast = false;
    }
    function onBlur() { held.clear(); fast = false; }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [getViewport, setViewport]);

  // --- Dream Synth devices ---
  const visibleNodes = nodes.filter((node) => (node.data.deviceParentId ?? undefined) === openDeviceId);
  const openDevice = openDeviceId ? nodes.find((node) => node.id === openDeviceId) : undefined;
  useEffect(() => {
    if (!openDevicePath.length) return;
    const valid: string[] = [];
    let parent: string | undefined;
    for (const id of openDevicePath) {
      const node = nodesRef.current.find((entry) => entry.id === id);
      if (!node?.data.device || (node.data.deviceParentId ?? undefined) !== parent) break;
      valid.push(id); parent = id;
    }
    if (valid.length !== openDevicePath.length) setOpenDevicePath(valid);
  }, [nodes, openDevicePath]);

  const goToDeviceLevel = useCallback((index: number) => {
    const path = openDevicePathRef.current;
    const next = path.slice(0, index);
    const exited = path[index];
    setOpenDevicePath(next);
    setNodes((current) => current.map((node) => ({ ...node, selected: node.id === exited })));
    window.setTimeout(() => void fitView({ maxZoom: 1.2, padding: 0.08, duration: 220 }), 60);
  }, [fitView, setNodes]);

  const openDeviceCard = useCallback((id: string) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.device) return;
    setOpenDevicePath([...openDevicePathRef.current, id]);
    setNodes((current) => current.map((entry) => ({ ...entry, selected: false })));
    window.setTimeout(() => void fitView({ maxZoom: 1.2, padding: 0.08, duration: 220 }), 60);
  }, [fitView, setNodes]);

  const createDevice = useCallback(() => {
    const openId = openDevicePathRef.current.at(-1);
    const all = nodesRef.current;
    const selected = all.filter((node) => node.selected
      && (node.data.deviceParentId ?? undefined) === openId);
    if (!selected.length || operationInProgress.current) return;
    const patchIds = new Set(selected.map((node) => node.id));
    for (const node of selected) for (const id of deviceDescendants(all, node.id)) patchIds.add(id);
    const patch = all.filter((node) => patchIds.has(node.id));
    const byId = new Map(all.map((node) => [node.id, node]));
    const playable = (node: SoundThingNode) => Boolean(node.data.sourceId || node.data.rack
      || isPlayableEffect(node.data.effect?.type)
      || isNoteProcessor(node.data.effect?.type) || node.data.device?.noteInputs.length);
    const audioIncoming = new Set(patch.flatMap((node) => (node.data.outputEffectIds ?? [])
      .filter((id) => patchIds.has(id))));
    const noteIncoming = new Set(patch.flatMap((node) => (node.data.noteOutputIds ?? [])
      .filter((id) => patchIds.has(id))));
    const expandAudioIn = (node: SoundThingNode): string[] => node.data.device
      ? node.data.device.audioInputs : acceptsAudioInput(node.data.effect?.type) ? [node.id] : [];
    const expandAudioOut = (node: SoundThingNode): string[] => node.data.device
      ? node.data.device.audioOutputs
      : (node.data.sourceId || (node.data.effect && !isNoteProcessor(node.data.effect.type))) ? [node.id] : [];
    const expandNoteIn = (node: SoundThingNode): string[] => node.data.device ? node.data.device.noteInputs : playable(node) ? [node.id] : [];
    const expandNoteOut = (node: SoundThingNode): string[] => node.data.device ? node.data.device.noteOutputs : playable(node) ? [node.id] : [];
    const unique = (ids: string[]) => [...new Set(ids)];
    let audioInputs = unique(selected.filter((node) => !audioIncoming.has(node.id)).flatMap(expandAudioIn));
    if (!audioInputs.length) audioInputs = unique(selected.flatMap(expandAudioIn)).slice(0, 1);
    const audioOutputs = unique(selected.filter((node) => {
      const outs = node.data.outputEffectIds ?? [];
      return node.data.masterOutput || outs.some((id) => !patchIds.has(id)) || !outs.length;
    }).flatMap(expandAudioOut));
    const noteInputs = unique(selected.filter((node) => playable(node) && !noteIncoming.has(node.id)).flatMap(expandNoteIn));
    const noteOutputs = unique(selected.filter((node) => {
      const outs = node.data.noteOutputIds ?? [];
      return playable(node) && (outs.some((id) => !patchIds.has(id)) || !outs.length);
    }).flatMap(expandNoteOut));
    const modulationOutputs = unique(selected.flatMap((node) => node.data.device
      ? node.data.device.modulationOutputs
      : node.data.modulator || (node.data.sourceId && !node.data.rack) ? [node.id] : []));
    // Default macros from the most musical knobs in the patch; the macro
    // starts at the knob's current position so creating changes no sound.
    const candidates: { label: string; targetId: string; parameter: MacroParameter; score: number }[] = [];
    for (const node of patch) {
      if (node.data.device) {
        node.data.device.macros.forEach((macro, index) => {
          if (macro.targets.length) candidates.push({ label: macro.name, targetId: node.id,
            parameter: `macro${index + 1}` as MacroParameter, score: 40 - index });
        });
        continue;
      }
      for (const parameter of availableTargetParameters(node.data)) {
        const score = parameter === "cutoff" ? 100 : parameter === "mix" && node.data.effect?.type === "delay" ? 95
          : parameter === "decay" ? 90 : parameter === "mix" && node.data.effect?.type === "reverb" ? 85
          : parameter === "level" ? 50 : parameter === "resonance" ? 45 : 10;
        const label = parameter === "cutoff" ? "Brightness"
          : parameter === "mix" && node.data.effect?.type === "delay" ? "Echo"
          : parameter === "decay" ? "Decay"
          : parameter === "mix" && node.data.effect?.type === "reverb" ? "Space"
          : parameterRegistry[parameter].label;
        candidates.push({ label, targetId: node.id, parameter, score });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    const device = defaultDevice(selected.map((node) => node.id));
    device.audioInputs = audioInputs; device.audioOutputs = audioOutputs;
    device.noteInputs = noteInputs; device.noteOutputs = noteOutputs;
    device.modulationOutputs = modulationOutputs;
    const used = new Set<string>();
    let macroIndex = 0;
    for (const candidate of candidates) {
      if (macroIndex >= 4) break;
      const key = `${candidate.targetId}:${candidate.parameter}`;
      if (used.has(key)) continue;
      used.add(key);
      const target = byId.get(candidate.targetId)!;
      const current = currentParameterPosition(target.data, candidate.parameter);
      device.macros[macroIndex] = { name: candidate.label, value: current,
        targets: [{ targetId: candidate.targetId, parameter: candidate.parameter, min: 0, max: 100 }] };
      macroIndex++;
    }
    const base = selected.find((node) => node.data.sourceId || node.data.device)?.data.sourceName
      ?? selected[0].data.sourceName;
    const stem = base.replace(/\.(wav|mp3|ogg|flac|m4a|aiff?)$/i, "").replace(/\s+\d+$/, "");
    const names = new Set(all.map((node) => node.data.sourceName));
    let name = `Dream ${stem}`;
    for (let n = 2; names.has(name); n++) name = `Dream ${stem} ${n}`;
    const position = { x: Math.min(...selected.map((node) => node.position.x)),
      y: Math.min(...selected.map((node) => node.position.y)) };
    const id = crypto.randomUUID();
    const card = makeNode({ id, sourceId: "", sourceName: name, duration: 0, waveform: [],
      ...normalizePlaybackSettings({}, 0), mode: "device", device, position });
    const selectedIds = new Set(selected.map((node) => node.id));
    editNodes((current) => [...current.map((node) => selectedIds.has(node.id)
      ? { ...node, selected: false, data: { ...node.data, deviceParentId: id } }
      : node.selected ? { ...node, selected: false } : node),
      { ...card, selected: true }]);
    setMessage(`Created device ${name} from ${selected.length} card${selected.length === 1 ? "" : "s"} — double-click to open, macros on the front.`);
  }, [editNodes, makeNode]);

  const ungroupDevice = useCallback((id: string) => {
    const all = nodesRef.current;
    const node = all.find((entry) => entry.id === id);
    if (!node?.data.device) return;
    if (openDevicePathRef.current.includes(id)) {
      setOpenDevicePath(openDevicePathRef.current.slice(0, openDevicePathRef.current.indexOf(id)));
    }
    const parentId = node.data.deviceParentId;
    const childIds = new Set(node.data.device.childIds);
    editNodes((current) => current.filter((entry) => entry.id !== id).map((entry) => {
      if (childIds.has(entry.id)) return { ...entry, selected: true,
        data: { ...entry.data, deviceParentId: parentId } };
      if (parentId && entry.id === parentId && entry.data.device) {
        return { ...entry, data: { ...entry.data, device: { ...entry.data.device,
          childIds: entry.data.device.childIds.flatMap((child) => child === id ? [...childIds] : [child]) } } };
      }
      return entry.selected ? { ...entry, selected: false } : entry;
    }));
    setMessage(`Ungrouped ${node.data.sourceName}.`);
  }, [editNodes]);

  const applyMacro = useCallback((id: string, index: number, value: number) => {
    editNodes(nodes => applyDeviceMacro(nodes, id, index, value));
  }, [editNodes]);

  const editPanel = (id: string, index: number, change: PanelSlot["kind"] | number) => {
    editNodes(nodes => changePanel(nodes, id, index, change));
  };

  const renameMacro = useCallback((id: string, index: number, name: string) => {
    editNodes(nodes => editDeviceMacro(nodes, id, index, macro => ({ ...macro, name })));
  }, [editNodes]);

  const assignMacro = useCallback((deviceId: string, index: number, targetId: string, parameter: MacroParameter) => {
    const all = nodesRef.current;
    const deviceNode = all.find((node) => node.id === deviceId);
    const targetNode = all.find((node) => node.id === targetId);
    if (!deviceNode?.data.device || !targetNode) return;
    if (!deviceDescendants(all, deviceId).has(targetId)) {
      setMessage("Macros can only drive cards inside the device.");
      return;
    }
    const macro = deviceNode.data.device.macros[index];
    const current = currentParameterPosition(targetNode.data, parameter);
    editNodes(nodes => editDeviceMacro(nodes, deviceId, index,
      entry => withMacroTarget(entry, targetId, parameter, current)));
    setMessage(`Assigned ${targetNode.data.sourceName} to ${macro.name}.`);
  }, [editNodes]);

  const updateMacroTarget = useCallback((id: string, index: number, targetIndex: number, patch: TargetEdit) => {
    editNodes(nodes => changeMacroTarget(nodes, id, index, targetIndex, patch));
  }, [editNodes]);

  const devicePlaying = useMemo(() => playingDevices(cardContents), [cardContents]);

  const playDevice = useCallback((id: string) => {
    const all = nodesRef.current;
    const descendants = deviceDescendants(all, id);
    const inside = all.filter((node) => descendants.has(node.id));
    const driven = new Set(inside.flatMap((node) => [
      ...(node.data.pattern?.columns.flatMap((column) => column.cells.map((cell) => cell.cardId ?? "")) ?? []),
      ...(node.data.sequencer?.rows.map((row) => row.cardId) ?? []),
    ]));
    for (const node of inside) {
      if (node.data.pattern) void playPattern(node.id);
      else if (node.data.sequencer) void playSequencer(node.id);
      else if (node.data.rack?.sequence) void playRackSequence(node.id);
      else if (node.data.sourceId && node.data.loop && !driven.has(node.id) && !node.data.playing) {
        void play(node.id, node.data.sourceId, node.data, node.data.tempo);
      }
    }
  }, [play, playPattern, playRackSequence, playSequencer]);

  const stopDevice = useCallback((id: string) => {
    const all = nodesRef.current;
    const descendants = deviceDescendants(all, id);
    for (const node of all) {
      if (!descendants.has(node.id)) continue;
      if (node.data.pattern) stopPattern(node.id);
      if (node.data.sequencer) stopSequencer(node.id);
      if (node.data.rack) stopRackSequence(node.id);
      if (node.data.sourceId && node.data.playing) stop(node.id);
    }
  }, [stop, stopPattern, stopRackSequence, stopSequencer]);

  const deviceControlsValue = useMemo(() => ({
    playing: devicePlaying,
    open: openDeviceCard,
    ungroup: ungroupDevice,
    macro: applyMacro,
    macroName: renameMacro,
    play: playDevice,
    stop: stopDevice,
  }), [applyMacro, devicePlaying, openDeviceCard, playDevice, renameMacro, stopDevice, ungroupDevice]);

  type SavedDevice = { id: string; name: string; savedAt: number;
    soundThings: StoredSoundThing[]; routing?: RoutingGraph };
  const [savedDevices, setSavedDevices] = useState<SavedDevice[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("soundthing-devices-v1") ?? "[]") as SavedDevice[];
      return Array.isArray(parsed) ? parsed.filter((entry) => entry?.soundThings?.length) : [];
    } catch { return []; }
  });
  const persistDevices = useCallback((next: SavedDevice[]) => {
    setSavedDevices(next);
    try { localStorage.setItem("soundthing-devices-v1", JSON.stringify(next)); } catch { /* quota */ }
  }, []);
  const devicePatch = useCallback((id: string) => {
    const all = nodesRef.current;
    const descendants = deviceDescendants(all, id);
    const patch = all.filter((node) => node.id === id || descendants.has(node.id));
    const patchIds = new Set(patch.map((node) => node.id));
    const sounds = storedSoundThings(patch).map((card) => card.id === id
      ? { ...card, position: { x: 0, y: 0 }, deviceParentId: undefined }
      : { ...card, position: { x: card.position.x - (all.find((n) => n.id === id)?.position.x ?? 0),
          y: card.position.y - (all.find((n) => n.id === id)?.position.y ?? 0) } });
    const routing = canvasRouting(patch);
    const filtered: RoutingGraph | undefined = routing && {
      ...routing,
      routes: routing.routes.filter((route) => patchIds.has(route.soundId) && patchIds.has(route.filterId)),
      masterSends: routing.masterSends?.filter((entry) => patchIds.has(entry)),
      noteLinks: routing.noteLinks?.filter((link) => patchIds.has(link.sourceId) && patchIds.has(link.targetId)),
      eventLinks: routing.eventLinks?.filter((link) => patchIds.has(link.sourceId) && patchIds.has(link.targetId)),
      controls: routing.controls?.filter((link) => patchIds.has(link.sourceId) && patchIds.has(link.targetId)),
      modulations: routing.modulations?.filter((link) => patchIds.has(link.sourceId) && patchIds.has(link.targetId)),
      midiCcBindings: undefined,
    };
    return { sounds, routing: filtered };
  }, []);
  const saveDeviceToLibrary = useCallback((id: string) => {
    const node = nodesRef.current.find((entry) => entry.id === id);
    if (!node?.data.device) return;
    const { sounds, routing } = devicePatch(id);
    persistDevices([{ id: crypto.randomUUID(), name: node.data.sourceName, savedAt: Date.now(),
      soundThings: sounds, routing }, ...savedDevices]);
    setMessage(`Saved ${node.data.sourceName} to Files → Devices.`);
  }, [devicePatch, persistDevices, savedDevices]);
  const insertSavedDevice = useCallback((entry: SavedDevice, position?: { x: number; y: number }) => {
    const cards = instantiateStoredPatch(entry.soundThings, entry.routing, position ?? placeCard());
    if (!cards.length) return;
    const rootId = cards[0].id;
    editNodes((current) => cards.reduce((nodes, card) => card.id === rootId
      ? appendCard(nodes, { ...card, selected: true }) : [...nodes, card],
      current.map((node) => node.selected ? { ...node, selected: false } : node)));
    revealCard(rootId);
    setMessage(`Inserted ${entry.name} — an independent copy.`);
  }, [editNodes, instantiateStoredPatch, placeCard, revealCard]);

  insertDeviceAt.current = (id, position) => {
    const entry = savedDevices.find((candidate) => candidate.id === id);
    if (entry) insertSavedDevice(entry, position);
  };
  const filesSelection = filesOpen ? visibleNodes.filter((node) => node.selected) : [];
  const filesCard = filesSelection.length === 1 ? filesSelection[0] : undefined;

  function cardExport(id: string): FileExport | undefined {
    const card = nodesRef.current.find((node) => node.id === id);
    if (!card) return;
    if (card.data.device) {
      const { sounds, routing } = devicePatch(id);
      const bpm = masterBpmRef.current;
      return {
        name: exportName(card.data.sourceName, cardPresetExtension),
        async contents() {
          const sources = await loadAudioSources([...referencedSourceIds(sounds, routing)]);
          return createProjectFile(sounds, sources, bpm, routing);
        },
      };
    }
    const standalone = { ...card, position: { x: 0, y: 0 },
      data: { ...card.data, deviceParentId: undefined } };
    const sounds = storedSoundThings([standalone]).map(standaloneSound);
    const routing = canvasRouting([standalone]);
    const bpm = masterBpmRef.current;
    return {
      name: exportName(card.data.sourceName, cardPresetExtension),
      async contents() {
        const sources = await loadAudioSources([...referencedSourceIds(sounds, routing)]);
        return createProjectFile(sounds, sources, bpm, routing);
      },
    };
  }

  return (
    <main className="app-shell" onContextMenuCapture={(event) => {
      if (showParameterMenu(event.target, event.clientX, event.clientY)) { event.preventDefault(); event.stopPropagation(); }
    }} onKeyDownCapture={(event) => {
      if (parameterMenu && event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeParameterMenu(); }
      else if ((event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) && showParameterMenu(event.target)) {
        event.preventDefault(); event.stopPropagation();
      }
    }} onPointerDownCapture={(event) => {
      if (parameterMenu && event.target instanceof Node && !parameterMenuRef.current?.contains(event.target)) closeParameterMenu(false);
      if (event.button === 0 && event.target instanceof HTMLInputElement && event.target.type === "range") {
        rangeGesture.current = { pointer: event.pointerId, key: Symbol() };
      }
    }}>
      <header className="topbar">
        <div className="toolbar">
          <div className="toolbar-group toolbar-project" role="group" aria-label="Project">
            <button type="button" className="toolbar-button" title="New project"
              disabled={busy !== null || capturing} onClick={() => void newProject()}>New</button>
            <button type="button" className="toolbar-button" title="Save (Ctrl or Command + S)"
              disabled={busy !== null} onClick={() => void saveProject()}>Save</button>
            <button type="button" className="toolbar-button" disabled={busy !== null || capturing}
              onClick={() => canOpenProjectFile ? void openProject() : projectInput.current?.click()}>Open</button>
            <button type="button" ref={filesButton} className="toolbar-button" aria-expanded={filesOpen}
              aria-controls="files-panel" onClick={() => setFilesOpen((open) => !open)}>Files</button>
            <div className="history-controls" role="group" aria-label="Edit history">
              <button type="button" className="toolbar-button" title="Undo (Ctrl or Command + Z)" aria-label="Undo"
                disabled={busy !== null || capturing || (historyControls !== "undo" && historyControls !== "both")} onClick={() => applyHistory("undo")}>↶</button>
              <button type="button" className="toolbar-button" title="Redo (Ctrl + Y or Shift + Ctrl / Command + Z)" aria-label="Redo"
                disabled={busy !== null || capturing || (historyControls !== "redo" && historyControls !== "both")} onClick={() => applyHistory("redo")}>↷</button>
            </div>
          </div>
          <div className="toolbar-group toolbar-add" role="group" aria-label="Add">
            <button type="button" className="toolbar-button" disabled={busy !== null} onClick={newCard}>Sound</button>
            <button type="button" className="toolbar-button" title="Empty drum rack — drop audio onto pads or record a pad" disabled={busy !== null} onClick={addEmptyRack}>Drum rack</button>
            <select className="toolbar-button" aria-label="Add effects or modulation" value="" disabled={busy !== null}
              onChange={(event) => {
                const type = event.currentTarget.value;
                if (type === "Crossfader") return addCrossfader();
                if (type === "XYControl") return addMorph();
                if (type === "Filter" || type === "EQ" || type === "Delay" || type === "Reverb" || type === "Ducker"
                  || type === "Drive" || type === "Compressor" || type === "Limiter" || type === "Resonator" || type === "Tape" || type === "Synth" || type === "Slicer" || type === "Granulator" || type === "Degrade" || type === "NoteEcho" || type === "NotePlayer" || type === "Vocoder" || type === "FreqShift" || type === "CrossSynth" || type === "Physical" || type === "Bus" || type === "LiveInput" || type === "ModulationFx" || type === "PitchShift" || type === "Transient" || type === "Gate") addEffect(type);
              }}>
              <option value="" disabled hidden>Effect</option>
              <optgroup label="Tone">
                <option value="Filter">Filter / EQ</option>
                <option value="Drive">Drive</option>
                <option value="PitchShift">Shift</option>
              </optgroup>
              <optgroup label="Time">
                <option value="Delay">Delay</option><option value="Reverb">Reverb</option>
                <option value="Tape">Tape</option>
                <option value="Slicer">Slicer</option><option value="Granulator">Granulator</option><option value="ModulationFx">Modulation FX</option>
              </optgroup>
              <optgroup label="Instruments &amp; texture">
                <option value="Synth">Synth</option><option value="Resonator">Resonator</option>
                <option value="Vocoder">Vocoder</option>
                <option value="CrossSynth">Cross-synthesis</option>
                <option value="Physical">Physical modeling</option>
                <option value="NotePlayer">Note FX</option>
              </optgroup>
              <optgroup label="Dynamics &amp; mix">
                <option value="Compressor">Compressor</option>
                <option value="Transient">Transient shaper</option><option value="Gate">Gate / Duck</option><option value="Bus">Bus</option><option value="LiveInput">Live Input</option><option value="Crossfader">Crossfader</option><option value="XYControl">XY Control</option>
              </optgroup>
            </select>
            <button type="button" className="toolbar-button" disabled={busy !== null} onClick={addPattern}>Chain</button>
            <button type="button" className="toolbar-button" disabled={busy !== null} onClick={addSequencer}>Sequencer</button>
            <button type="button" className="toolbar-button" title="Modulator: LFO, Automation, or Envelope follower modes" disabled={busy !== null} onClick={() => addModulator("lfo")}>Modulator</button>
            <button type="button" className="toolbar-button" title="Create a device from the selected patch (macro knobs on the front, cards inside)"
              disabled={busy !== null || !visibleNodes.some((node) => node.selected)} onClick={createDevice}>Create Device</button>
          </div>
          <div className="toolbar-group toolbar-view" role="group" aria-label="View">
            <button type="button" className="toolbar-button" title="Arrange: sounds by color group left, modulators right, effects below"
              disabled={busy !== null || !visibleNodes.length} onClick={arrangeCards}>Arrange</button>
            <button type="button" className="toolbar-button" title="Select all cards (Ctrl or Command + A)"
              disabled={busy !== null || !visibleNodes.length || visibleNodes.every((node) => node.selected)} onClick={selectAllCards}>Select all</button>
            <button type="button" className="toolbar-button" title="Zoom to selected card(s) (Shift+F)"
              disabled={busy !== null || !visibleNodes.some((node) => node.selected)} onClick={zoomToSelection}>Zoom selection</button>
            <details className="wire-visibility" ref={wireMenu}>
              <summary className="toolbar-button" title="Show or hide wires by kind">Wires{hiddenWires.size ? ` (${6 - hiddenWires.size}/6)` : ""}</summary>
              <div className="wire-visibility-menu" role="group" aria-label="Wire visibility by kind">
                {["audio", "note", "modulation", "sync", "control", "event"].map(kind => <label key={kind}>
                  <input type="checkbox" aria-label={`Show ${kind} wires`} checked={!hiddenWires.has(kind)} onChange={event => {
                    const visible = event.currentTarget.checked;
                    setHiddenWires(current => { const next = new Set(current); if (visible) next.delete(kind); else next.add(kind); return next; });
                  }} />{kind} ({edges.filter(edge => edge.sourceHandle === `${kind}-out`).length})
                </label>)}
                <div className="wire-visibility-actions">
                  <button type="button" onClick={() => setHiddenWires(new Set())}>All</button>
                  <button type="button" onClick={() => setHiddenWires(new Set(
                    ["audio", "note", "modulation", "sync", "control", "event"]))}>None</button>
                </div>
              </div>
            </details>
            <details className="wire-visibility">
              <summary className="toolbar-button" title="Named card groups (by color): collapse, expand, select, or put selected cards in a group">Groups{collapsedGroups.size ? ` (${collapsedGroups.size} collapsed)` : ""}</summary>
              <div className="wire-visibility-menu groups-menu" role="group" aria-label="Canvas groups">
                {cardColors.map(color => {
                  const members = visibleNodes.filter(node => node.data.color === color);
                  if (!members.length) return null;
                  const name = colorGroups?.[color] ?? color[0].toUpperCase() + color.slice(1);
                  return <div key={color} className="group-row">
                    <span className="group-swatch" style={{ background: cardColorHex[color] }} />
                    <span className="group-name">{name} ({members.length})</span>
                    <button type="button" aria-pressed={collapsedGroups.has(color)}
                      aria-label={`${collapsedGroups.has(color) ? "Expand" : "Collapse"} group ${name}`}
                      onClick={() => setCollapsedGroups(current => {
                        const next = new Set(current);
                        if (next.has(color)) next.delete(color); else next.add(color);
                        return next;
                      })}>{collapsedGroups.has(color) ? "Expand" : "Collapse"}</button>
                    <button type="button" aria-label={`Select group ${name}`}
                      onClick={() => setNodes(current => current.map(node => ({
                        ...node, selected: node.data.color === color
                          && (node.data.deviceParentId ?? undefined) === openDeviceId })))}>Select</button>
                  </div>;
                })}
                {!visibleNodes.some(node => node.data.color) &&
                  <span className="group-empty">Color a card to start a group.</span>}
                <label className="group-assign">Put selected in
                  <select aria-label="Put selected cards in group" defaultValue=""
                    disabled={!visibleNodes.some(node => node.selected)}
                    onChange={event => {
                      const color = event.currentTarget.value as CardColor | "";
                      event.currentTarget.value = "";
                      if (!color) return;
                      editNodes(current => current.map(node => node.selected
                        ? { ...node, data: { ...node.data, color } } : node));
                    }}>
                    <option value="">Choose…</option>
                    {cardColors.map(color => <option key={color} value={color}>
                      {colorGroups?.[color] ?? color[0].toUpperCase() + color.slice(1)}</option>)}
                  </select>
                </label>
              </div>
            </details>
            {document.fullscreenEnabled && <button type="button" className="toolbar-button" aria-label="Fullscreen" title="Fullscreen" aria-pressed={fullscreen}
              onClick={() => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
                .catch(() => setMessage("Fullscreen is unavailable in this browser.")); }}>{fullscreen ? "⤡" : "⛶"}</button>}
            <a className="toolbar-button playground-entry" href="?playground=1" target="_blank" rel="noopener noreferrer" aria-label="Appearance playground" title="Appearance playground (opens a separate tab)">
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="2" y="3" width="7" height="14" rx="1.5"/><rect x="12" y="3" width="6" height="6" rx="1.5"/><rect x="12" y="12" width="6" height="5" rx="1.5"/></svg>
            </a>
            <button type="button" className="toolbar-button" aria-label="Settings" title="Settings" aria-expanded={settingsOpen} aria-controls="settings-panel" onClick={() => setSettingsOpen((open) => !open)}>⚙</button>
                    <button type="button" className="toolbar-button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"
            aria-expanded={shortcutsOpen} onClick={() => setShortcutsOpen((open) => !open)}>?</button>
          </div>
          <input
            ref={projectInput}
            className="hidden-input"
            type="file"
            accept=".soundthing,.zip,application/zip"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void openProject(file);
              event.target.value = "";
            }}
          />
        </div>
      </header>

      <div className="workspace-body">
      {filesEverOpen && <Suspense fallback={null}><FilesPanel open={filesOpen} disabled={busy !== null}
        selected={filesCard && { id: filesCard.id, canExportSelection: Boolean(filesCard.data.sourceId && !filesCard.data.rack) }}
        exportSelection={(id, transfer) => selectionExport(nodesRef.current.find((node) => node.id === id)?.data, transfer)}
        exportCard={cardExport}
        exportMidi={exportMidi}
        audioExport={{ open: exportOpen, onToggle: () => setExportOpen((open) => !open),
          format: exportFormat, onFormat: setExportFormat, bars: exportBars, onBars: setExportBars,
          stems: exportStems, onStems: setExportStems, fast: exportFast, onFast: setExportFast, onExport: () => void exportAudio() }}
        onClose={() => { setFilesOpen(false); filesButton.current?.focus(); }}
        devices={savedDevices.map((entry) => ({ id: entry.id, name: entry.name }))}
        canSaveDevice={Boolean(filesCard?.data.device)}
        onSaveDevice={() => { if (filesCard) saveDeviceToLibrary(filesCard.id); }}
        onInsertDevice={(id) => { const entry = savedDevices.find((candidate) => candidate.id === id); if (entry) insertSavedDevice(entry); }}
        onDeleteDevice={(id) => persistDevices(savedDevices.filter((entry) => entry.id !== id))}
        canvasSounds={visibleNodes
          .filter((node) => !node.data.effect && !node.data.modulator && !node.data.pattern && !node.data.sequencer)
          .map((node) => ({ id: node.id, name: node.data.sourceName, kind: node.data.rack ? "Drum rack" : "Sound card",
            color: node.data.color ? cardColorHex[node.data.color] : undefined, selected: node.selected }))}
        onSelectCanvasSound={selectCanvasSound}
        onAnalyzeCanvasSounds={async () => {
          const found: Record<string, SoundFeatures> = {};
          const seen = new Map<string, SoundFeatures>();
          for (const node of nodesRef.current) {
            if (!node.data.sourceId || node.data.effect || node.data.modulator
              || node.data.pattern || node.data.sequencer) continue;
            const cached = seen.get(node.data.sourceId);
            if (cached) { found[node.id] = cached; continue; }
            const audio = await ensureAudioSource(node.data.sourceId).catch(() => undefined);
            if (!audio) continue;
            const mono = new Float32Array(audio.length);
            for (let channel = 0; channel < audio.numberOfChannels; channel++) {
              const data = audio.getChannelData(channel);
              for (let i = 0; i < mono.length; i++) mono[i] += data[i] / audio.numberOfChannels;
            }
            const features = analyzeSound(mono, audio.sampleRate);
            seen.set(node.data.sourceId, features);
            found[node.id] = features;
          }
          return found;
        }}
        recentProjects={recentProjects}
        onOpenRecent={(entry) => void openRecentProject(entry)}
        onClearRecent={clearRecent}
        onImportFiles={(files) => void addFiles(files, placeCard())}
        onImport={(read) => void addFiles(read, placeCard())}
        onDragFile={startFileDrag}
        onDragEnd={() => { folderDrag.current = null; }}
        snapshots={projectSnapshots} activeSnapshotId={activeSnapshotId}
        currentNames={visibleNodes.filter((node) => !node.data.effect && !node.data.modulator)
          .map((node) => node.data.sourceName)}
        onTakeSnapshot={(name) => void takeSnapshot(name)
          .then((entry) => setMessage(`Snapshot “${entry.name}” saved.`))
          .catch(() => setMessage("Couldn't save that snapshot — storage may be full."))}
        onRestoreSnapshot={(entry) => void restoreSnapshot(entry, false)}
        onBranchSnapshot={(entry) => void restoreSnapshot(entry, true)}
        onDeleteSnapshot={(entry) => void deleteSnapshot(entry)} /></Suspense>}
      <section className="canvas-wrap" data-performance-mode={performanceMode || undefined} data-fitting-workspace={workspaceNeedsFit} onDrop={onDrop} onDragOver={onDragOver} onWheelCapture={onCanvasWheel}
        onPointerDownCapture={(event) => {
          const port = event.button === 0 ? portAt(event.target) : undefined;
          portPress.current = port ? { ...port, x: event.clientX, y: event.clientY } : null;
          if (!port && !(event.target instanceof Element && event.target.closest(".port-wire-menu"))) setPortMenu(null);
          if (!(event.target instanceof Element && event.target.closest(".wire-context-menu"))) setWireContextMenu(null);
          if (!(event.target instanceof Element && event.target.closest(".card-context-menu"))) setCardContextMenu(null);
        }}
        onPointerMoveCapture={(event) => { trackWireDrag(event.clientX, event.clientY); }}
        onPointerUpCapture={(event) => {
          // Commit a body drop on pointer-up with the same decision the
          // highlight showed, instead of depending solely on React
          // Flow's connection-end state firing on a slow runner. Exact
          // port drops still go through onConnect; a second commit from
          // onConnectEnd is a validity-checked no-op.
          const drag = wireDragRef.current;
          if (drag?.overId && !handleIdAtPoint(event.clientX, event.clientY)) {
            const wire = connectionDecisionAt(drag, event.clientX, event.clientY)?.wire ?? drag.wire;
            if (wire) connectWire(wire);
          }
          const press = portPress.current;
          portPress.current = null;
          if (!press) return;
          const port = portAt(event.target);
          const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
          if (port?.nodeId === press.nodeId && port.handleId === press.handleId && moved < 6) {
            setPortMenu({ ...press, x: event.clientX, y: event.clientY });
          }
        }}>
        {openDevicePath.length > 0 && <div className="device-bar nodrag nopan nowheel">
          <nav className="device-breadcrumb" aria-label="Device path">
            <button type="button" onClick={() => goToDeviceLevel(0)}>Canvas</button>
            {openDevicePath.map((id, index) => {
              const entry = nodes.find((node) => node.id === id);
              return <span key={id}><span aria-hidden="true"> / </span>
                <button type="button" aria-current={index === openDevicePath.length - 1 || undefined}
                  onClick={() => goToDeviceLevel(index + 1)}>{entry?.data.sourceName ?? "Device"}</button></span>;
            })}
          </nav>
          {openDevice?.data.device && <div className="device-macro-panel" aria-label={`${openDevice.data.sourceName} macros`} title="Rename macros here, add targets, or right-click any knob inside to assign it. Add-menu cards land inside.">
            {openDevice.data.device.macros.map((macro, index) => <div className="device-macro-row" key={index}>
              <input className="device-macro-name nodrag nopan nowheel" aria-label={`Macro ${index + 1} name`}
                defaultValue={macro.name} key={macro.name} maxLength={32} title="Rename this macro"
                onBlur={(event) => { const next = event.currentTarget.value.trim();
                  if (next && next !== macro.name) renameMacro(openDevice.id, index, next);
                  else event.currentTarget.value = macro.name; }}
                onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
              <select aria-label={`Control for ${macro.name}`}
                value={panelSlots(openDevice.data.device!).find(slot => slot.index === index)?.kind}
                onChange={event => editPanel(openDevice.id, index, event.target.value as PanelSlot["kind"])}>
                {panelKinds.map(kind => <option key={kind}>{kind}</option>)}
              </select>
              <select aria-label={`Position of ${macro.name}`}
                value={panelSlots(openDevice.data.device!).findIndex(slot => slot.index === index)}
                onChange={event => editPanel(openDevice.id, index, Number(event.target.value))}>
                {panelSlots(openDevice.data.device!).map((_, i) => <option key={i} value={i}>Slot {i + 1}</option>)}
              </select>
              {macro.targets.map((target, targetIndex) => {
                const targetNode = nodes.find((node) => node.id === target.targetId);
                const label = target.parameter.startsWith("macro")
                  ? targetNode?.data.device?.macros[Number(target.parameter.slice(5)) - 1]?.name ?? target.parameter
                  : parameterRegistry[target.parameter as ParameterId]?.label ?? target.parameter;
                return <span className="device-macro-target" key={targetIndex}>
                  <span>{targetNode?.data.sourceName ?? "?"} · {label}</span>
                  <input type="number" min={0} max={100} value={Math.round(target.min)} aria-label={`${macro.name} target ${targetIndex + 1} minimum`}
                    onChange={(event) => updateMacroTarget(openDevice.id, index, targetIndex,
                      { min: Math.max(0, Math.min(100, event.currentTarget.valueAsNumber || 0)) })} />
                  <span aria-hidden="true">–</span>
                  <input type="number" min={0} max={100} value={Math.round(target.max)} aria-label={`${macro.name} target ${targetIndex + 1} maximum`}
                    onChange={(event) => updateMacroTarget(openDevice.id, index, targetIndex,
                      { max: Math.max(0, Math.min(100, event.currentTarget.valueAsNumber || 0)) })} />
                  <button type="button" aria-pressed={Boolean(target.inverted)} title="Invert this target"
                    aria-label={`Invert ${macro.name} target ${targetIndex + 1}`}
                    onClick={() => updateMacroTarget(openDevice.id, index, targetIndex, { inverted: !target.inverted })}>Inv</button>
                  <button type="button" aria-label={`Remove ${macro.name} target ${targetIndex + 1}`}
                    onClick={() => updateMacroTarget(openDevice.id, index, targetIndex, null)}>×</button>
                </span>;
              })}
              <select aria-label={`Add target to ${macro.name}`} value=""
                onChange={(event) => {
                  const [targetId, parameter] = event.currentTarget.value.split("|");
                  if (targetId && parameter) assignMacro(openDevice.id, index, targetId, parameter as MacroParameter);
                }}>
                <option value="" disabled>Add target…</option>
                {nodes.filter((node) => deviceDescendants(nodes, openDevice.id).has(node.id)).flatMap((node) =>
                  node.data.device
                    ? node.data.device.macros.map((childMacro, childIndex) =>
                      <option key={`${node.id}|macro${childIndex + 1}`} value={`${node.id}|macro${childIndex + 1}`}>
                        {node.data.sourceName} · {childMacro.name}</option>)
                    : availableTargetParameters(node.data).map((parameter) =>
                      <option key={`${node.id}|${parameter}`} value={`${node.id}|${parameter}`}>
                        {node.data.sourceName} · {parameterRegistry[parameter].label}</option>))}
              </select>
            </div>)}
          </div>}
        </div>}
        <tempoPanel.Provider value={tempoPanelValue}>
          <instrumentRouting.Provider value={instrumentRoutingValue}>
            <routingControls.Provider value={routingValue}>
            <loopCaptureContext.Provider value={captureValue}>
            <loopMidiContext.Provider value={midiControls}>
            <cardViewContext.Provider value={cardView}>
            <patternSourcesContext.Provider value={patternSources}>
            <wireActions.Provider value={{ removeWire: removeWireById }}>
            <deviceControls.Provider value={deviceControlsValue}>
            <ReactFlow
              onlyRenderVisibleElements
              inert={busy !== null}
              deleteKeyCode={busy === null ? ["Backspace", "Delete"] : null}
              edgeTypes={{ hanging: WireEdge }}
              connectionRadius={38}
              onEdgeClick={(_event, edge) => { setSelectedWireId(edge.id); setPortMenu(null); setWireContextMenu(null); }}
              onEdgeContextMenu={(event, edge) => {
                event.preventDefault();
                setSelectedWireId(edge.id);
                setPortMenu(null);
                setWireHover(null);
                setWireContextMenu({ edgeId: edge.id, x: event.clientX, y: event.clientY });
              }}
              onNodeContextMenu={(event, node) => {
                const { data } = node;
                if (!data.sourceId && !data.effect && !data.pattern && !data.sequencer && !data.device && !data.modulator) return;
                event.preventDefault();
                setPortMenu(null);
                setWireContextMenu(null);
                setCardContextMenu({ nodeId: node.id, x: event.clientX, y: event.clientY });
              }}
              onPaneClick={() => { setSelectedWireId(null); setPortMenu(null); setWireContextMenu(null); setCardContextMenu(null); }}
              nodes={visibleNodes.map(node => ({ ...node,
                hidden: Boolean(node.data.color && collapsedGroups.has(node.data.color)),
                // Estimates let visible-only rendering cull (and the minimap
                // place) cards before they have ever been measured on screen.
                initialWidth: node.data.device ? 460 : node.data.rack ? rackCardWidth
                  : node.data.pattern ? chainCardWidth
                  : node.data.sourceId && !node.data.narrowLayout ? wideCardWidth
                  : node.data.sourceId || node.data.effect || node.data.modulator || node.data.sequencer
                  ? defaultCardWidth : defaultCardWidth * 1.2,
                // Empty Pattern/Sequencer cards are ~210 tall; estimating
                // 460 culled/panned them as if much taller (CI #308).
                initialHeight: node.data.device ? 300 : node.data.pattern || node.data.sequencer ? 220
                  : node.data.rack ? 1070
                  : node.data.effect?.type === "synth" ? 700
                  : node.data.effect?.type === "limiter" || node.data.effect?.type === "eq" || node.data.effect?.type === "resonator" || node.data.effect?.type === "tape" || node.data.effect?.type === "crossSynth" || node.data.effect?.type === "physical" ? 620
                  : node.data.sourceId ? 810 : 460,
                draggable: canvasInteractive && !lockedCards.has(node.id),
                selectable: canvasInteractive,
                connectable: canvasInteractive,
                className: [node.className,
                  hoveredWire && (hoveredWire.source === node.id || hoveredWire.target === node.id) ? "wire-endpoint-highlight" : "",
                  wireDrag?.overId === node.id ? "wire-drop-target" : ""].filter(Boolean).join(" ") }))}
              edges={edges.map(edge => ({ ...edge,
                selected: edge.id === selectedWireId,
                data: { ...edge.data, hovered: edge.id === hoveredWire?.id },
                className: [edge.className, edge.id === hoveredWire?.id ? "wire-hovered" : ""].filter(Boolean).join(" "),
                hidden: hiddenWires.has(edge.sourceHandle?.replace(/-out$/, "") ?? "")
                  || [edge.source, edge.target].some((id) => {
                    const color = nodes.find((node) => node.id === id)?.data.color;
                    return Boolean(color && collapsedGroups.has(color));
                  }) }))}
              onNodeMouseLeave={cancelHoverDecode}
              onNodeMouseEnter={(event, node) => {
                cancelHoverDecode();
                // Moving the canvas past a card should not decode its samples.
                // Selection and playback still request audio immediately.
                if (event.buttons) return;
                hoverDecode.current = window.setTimeout(() => {
                  prefetchAudioSource(node.data.sourceId);
                  for (const sample of Object.values(node.data.rack?.samples ?? {})) prefetchAudioSource(sample.sourceId);
                  for (const zone of node.data.multisample ?? []) prefetchAudioSource(zone.sourceId);
                }, 80);
              }}
              onEdgeMouseEnter={(event, edge) => setWireHover({ id: edge.id, x: event.clientX, y: event.clientY })}
              onEdgeMouseLeave={() => setWireHover(null)}
              onMoveStart={(event) => { cancelHoverDecode(); setWireHover(null);
                // Null source event = programmatic move (Fit View etc.);
                // overview hysteresis resolves those by midpoint.
                viewportMove.current = noteViewportMoveStart(!event); }}
              onMoveEnd={() => noteViewportMoveEnd(viewportMove.current)}
              isValidConnection={validConnection}
              onConnect={connectWire}
              onConnectStart={(_event, { nodeId, handleId, handleType }) => {
                if (nodeId && handleId && handleType) {
                  wireDragRef.current = { nodeId, handleId, handleType, overId: null, wire: null };
                  setWireDrag(wireDragRef.current);
                }
              }}
              onConnectEnd={(event, state) => {
                const highlighted = wireDragRef.current;
                wireDragRef.current = null;
                setWireDrag(null);
                // A drop on the exact port already connected via onConnect
                // (or via the pointer-up commit below; connectWire's
                // validity check makes a second commit a no-op).
                if (state.isValid || !highlighted) return;
                const point = "changedTouches" in event ? event.changedTouches[0] : event;
                if (!point) return;
                // Same decision as the hover highlight, recomputed at the
                // release point; if layout shifted so nothing accepts
                // there now, the highlighted wire still lands.
                const wire = connectionDecisionAt(highlighted, point.clientX, point.clientY)?.wire
                  ?? highlighted.wire;
                if (wire) connectWire(wire);
              }}
              onReconnect={() => { /* Dropping on a port leaves the old connection intact. */ }}
              onReconnectEnd={(event, edge, _handle, state) => {
                if (state.isValid || operationInProgress.current) return;
                const point = "changedTouches" in event ? event.changedTouches[0] : event;
                if (!point) return;
                const hit = document.elementFromPoint(point.clientX, point.clientY);
                if (!hit?.closest(".react-flow__pane") || hit.closest(".react-flow__node, .react-flow__edge, .react-flow__controls, .react-flow__minimap")) return;
                removeWire(edge);
              }}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onNodesDelete={(removedTop) => {
                const removedIds = new Set(removedTop.map((node) => node.id));
                for (const node of removedTop) for (const id of deviceDescendants(nodesRef.current, node.id)) removedIds.add(id);
                const removed = nodesRef.current.filter((node) => removedIds.has(node.id));
                const active = captureActive.current;
                for (const node of removed) { cancelMidiLearning(node.id); stopPattern(node.id); stopSequencer(node.id); stopRackSequence(node.id); }
                if (active && removed.some((node) => node.id === active.cardId || node.id === active.sourceCardId)) {
                  cancelLoopCapture();
                }
                  for (const node of removed) {
                    stopSoundThing(node.id);
                    stopDrumRack(node.id);
                  }
                if (removed.some((node) => node.id === receiverId)) setTarget(null);
                setArmedId((id) => removed.some((node) => node.id === id) ? null : id);
              }}
              selectionOnDrag={canvasInteractive}
              nodesDraggable={canvasInteractive}
              nodesConnectable={canvasInteractive}
              elementsSelectable={canvasInteractive}
              selectionMode={SelectionMode.Partial}
              panOnDrag={[1]}
              minZoom={0.1}
              maxZoom={2}
            >
              {canvasTiled && <CanvasTiles dark="var(--design-tileDark, #121112)" light="var(--design-tileLight, #b1b3b8)" />}
              {canvasBackground === "poles"
                ? <CanvasPoles color="var(--design-grid, var(--design-border, #8a93a8))" />
                : canvasBackground !== "none" && <Background color="var(--design-grid, var(--design-border))" gap={canvasGridPitch}
                size={canvasDotSize} lineWidth={canvasBackground === "grid" ? 1 : 1.5}
                offset={canvasBackground === "dots" ? canvasDotOffset : 0}
                variant={canvasBackground === "grid" ? BackgroundVariant.Lines : BackgroundVariant.Dots} />}
              <div className="canvas-watermark" aria-hidden="true">
                <strong>SoundThing</strong><small>{__APP_VERSION__}</small>
              </div>
              <Controls position="bottom-right" fitViewOptions={{ maxZoom: 1.6, padding: fitPadding }} onInteractiveChange={setCanvasInteractive} />
              <MiniMap position="bottom-left" pannable zoomable maskColor="rgba(12, 11, 10, 0.7)"
                nodeColor={(node) => { const color = (node.data as SoundThingData)?.color; return color ? cardColorHex[color] : "#a78368"; }} />
            </ReactFlow>
            </deviceControls.Provider>
            </wireActions.Provider>
            </patternSourcesContext.Provider>
            {portMenu && (() => {
              const self = nodes.find((node) => node.id === portMenu.nodeId);
              if (!self) return null;
              const kind = portMenu.handleId.replace(/-(?:in|out)$/, "");
              const isOut = portMenu.handleId.endsWith("-out");
              const wireFor = (otherId: string): Connection => isOut
                ? { source: self.id, target: otherId, sourceHandle: `${kind}-out`, targetHandle: `${kind}-in` }
                : { source: otherId, target: self.id, sourceHandle: `${kind}-out`, targetHandle: `${kind}-in` };
              const entries: ConnectEntry[] = [];
              for (const other of visibleNodes) {
                const wire = wireFor(other.id);
                const edge = edges.find((candidate) => candidate.source === wire.source
                  && candidate.target === wire.target && candidate.sourceHandle === wire.sourceHandle);
                // Already-wired pairs fail validConnection (no duplicates)
                // but must still list, checked, so they can disconnect.
                if (!edge && !validConnection(wire)) continue;
                const group = other.data.effect ? "Effects" : "Other";
                entries.push({ key: other.id, label: other.data.rack ? `Drum rack · ${other.data.sourceName}`
                  : other.data.sourceId && !other.data.effect ? `Sound card · ${other.data.sourceName}` : other.data.sourceName, group,
                  connected: Boolean(edge),
                  run: () => { if (edge) removeWire(edge); else connectWire(wire); } });
                // Parameter rows so search can land on e.g. "cut" -> Cutoff.
                if (kind === "modulation") {
                  const sourceId = isOut ? self.id : other.id;
                  const targetId = isOut ? other.id : self.id;
                  const mapped = new Set((nodes.find((node) => node.id === sourceId)?.data.modulationTargets ?? [])
                    .filter((entry) => entry.targetId === targetId).map((entry) => entry.parameter));
                  for (const parameter of availableParameters(sourceId, targetId)) {
                    entries.push({ key: `${other.id}:${parameter}`,
                      label: `${other.data.sourceName} · ${parameterRegistry[parameter].label}`,
                      group, connected: false,
                      run: () => { mapParameter(sourceId, { targetId, parameter }); setPortMenu(null); } });
                  }
                  for (const parameter of mapped) {
                    entries.push({ key: `${other.id}:${parameter}:on`,
                      label: `${other.data.sourceName} · ${parameterRegistry[parameter].label}`,
                      group, connected: true,
                      run: () => unmapParameter(sourceId, { targetId, parameter }) });
                  }
                }
                if (kind === "event") {
                  const sourceId = isOut ? self.id : other.id;
                  const targetId = isOut ? other.id : self.id;
                  const existing = new Set((nodes.find((node) => node.id === sourceId)?.data.eventOutputs ?? [])
                    .filter((entry) => entry.targetId === targetId)
                    .map((entry) => eventLinkKey({ sourceId, ...entry })));
                  // Trigger variants depend on the source: sound loops
                  // wrap/cross/level; Chains wrap (any or one lane),
                  // exit their cue, or finish (one lane or whole).
                  const sourceNode = nodes.find((node) => node.id === sourceId);
                  const targetNode = nodes.find((node) => node.id === targetId);
                  const variants: Pick<EventLink, "trigger" | "marker" | "every" | "threshold" | "sourceLane">[] =
                    sourceNode?.data.pattern ? [
                      { trigger: "chainWrap" },
                      ...(sourceNode.data.pattern.columns.map((_, lane) =>
                        ({ trigger: "chainWrap" as const, sourceLane: lane }))),
                      { trigger: "chainWrap", every: 2 }, { trigger: "chainWrap", every: 4 },
                      { trigger: "cueExit" }, { trigger: "finished" },
                      ...(sourceNode.data.pattern.columns.map((_, lane) =>
                        ({ trigger: "finished" as const, sourceLane: lane }))),
                    ] : [
                      { trigger: "loop" }, { trigger: "halfway" },
                      { trigger: "marker", marker: 0.25 }, { trigger: "marker", marker: 0.75 },
                      { trigger: "level", threshold: 0.3 }, { trigger: "level", threshold: 0.6 },
                      { trigger: "loop", every: 2 }, { trigger: "loop", every: 4 },
                    ];
                  for (const variant of variants) {
                    for (const action of eventActionsFor(targetId)) {
                      // Advance can target every lane or one lane.
                      const targetLanes: (number | undefined)[] = action === "advance"
                        && targetNode?.data.pattern
                        ? [undefined, ...targetNode.data.pattern.columns.map((_, lane) => lane)]
                        : [undefined];
                      for (const targetLane of targetLanes) {
                        const link: EventLink = { sourceId, targetId, action, ...variant,
                          ...(targetLane !== undefined && { targetLane }) };
                        const connected = existing.has(eventLinkKey(normalizeEventLink(link)));
                        entries.push({ key: `${other.id}:event:${eventLinkKey(link)}`,
                          label: `${other.data.sourceName} · ${action}${targetLane !== undefined ? ` lane ${targetLane + 1}` : ""} on ${eventTriggerLabel(link)}`,
                          group, connected,
                          run: () => { if (connected) removeEventLink(link); else addEventLink(link); } });
                      }
                    }
                  }
                }
              }
              entries.sort((a, b) => Number(b.connected) - Number(a.connected)
                || a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
              return <ConnectMenu key={`${portMenu.nodeId}:${portMenu.handleId}`}
                entries={entries} x={portMenu.x} y={portMenu.y}
                onClose={() => setPortMenu(null)} />;
            })()}
            {wireContextMenu && (() => {
              const edge = edges.find((candidate) => candidate.id === wireContextMenu.edgeId);
              if (!edge) return null;
              return <div className="wire-context-menu" role="menu" aria-label="Wire menu"
                style={{ left: Math.max(8, Math.min(wireContextMenu.x + 8, window.innerWidth - 280)),
                  top: Math.max(8, Math.min(wireContextMenu.y + 8, window.innerHeight - 160)) }}>
                <strong>{edge.ariaLabel}</strong>
                {edge.sourceHandle !== "sync-out" && <button type="button" className="wire-context-bypass"
                  aria-label={`${(edge.data as { bypassed?: boolean } | undefined)?.bypassed ? "Enable" : "Bypass"} wire ${edge.ariaLabel}`}
                  onClick={() => { toggleWireBypass(edge); setWireContextMenu(null); }}>
                  {(edge.data as { bypassed?: boolean } | undefined)?.bypassed ? "Enable" : "Bypass"}</button>}
                <button type="button" className="wire-context-delete" aria-label={`Delete wire ${edge.ariaLabel}`}
                  onClick={() => { removeWire(edge); setWireContextMenu(null); }}>Delete</button>
                <button type="button" className="port-wire-close" onClick={() => setWireContextMenu(null)}>Close</button>
              </div>;
            })()}
            {cardContextMenu && (() => {
              const card = nodes.find((candidate) => candidate.id === cardContextMenu.nodeId);
              if (!card) return null;
              // Bypass targets: selected bypass-capable cards, or just the
              // right-clicked card when it is eligible but not selected.
              const bypassOf = (node: SoundThingNode) =>
                node.data.effect?.bypass ?? node.data.modulator?.bypass;
              const selectedEligible = nodes.filter((node) => node.selected
                && (node.data.deviceParentId ?? undefined) === openDeviceId
                && bypassOf(node) !== undefined);
              const bypassTargets = selectedEligible.some((node) => node.id === card.id)
                || bypassOf(card) === undefined ? selectedEligible : [card];
              const bypassIds = new Set(bypassTargets.map((node) => node.id));
              const allBypassed = bypassTargets.length > 0
                && bypassTargets.every((node) => bypassOf(node));
              const noneBypassed = bypassTargets.every((node) => !bypassOf(node));
              return <div className="card-context-menu" role="menu" aria-label={`Card menu for ${card.data.sourceName}`}
                style={{ left: Math.max(8, Math.min(cardContextMenu.x + 8, window.innerWidth - 280)),
                  top: Math.max(8, Math.min(cardContextMenu.y + 8, window.innerHeight - 180)) }}>
                <strong>{card.data.sourceName}</strong>
                {bypassTargets.length > 0 && <>
                  <button type="button" disabled={allBypassed}
                    onClick={() => { setCardContextMenu(null); setCardsBypass(bypassIds, true); }}>
                    Bypass selected{bypassTargets.length > 1 ? ` (${bypassTargets.length})` : ""}</button>
                  <button type="button" disabled={noneBypassed}
                    onClick={() => { setCardContextMenu(null); setCardsBypass(bypassIds, false); }}>
                    Enable selected{bypassTargets.length > 1 ? ` (${bypassTargets.length})` : ""}</button>
                </>}
                <button type="button" onClick={() => { setCardContextMenu(null); createDevice(); }}>Create Device from selection</button>
                {card.data.device && <>
                  <button type="button" onClick={() => { setCardContextMenu(null); openDeviceCard(card.id); }}>Open inside</button>
                  <button type="button" onClick={() => { setCardContextMenu(null); ungroupDevice(card.id); }}>Ungroup</button>
                  <button type="button" onClick={() => { setCardContextMenu(null); saveDeviceToLibrary(card.id); }}>Save to Devices</button>
                </>}
                {card.data.sourceId && !card.data.pattern && <button type="button"
                  title="Detect this card's hits and build a Sequencer that plays with its timing feel"
                  onClick={() => { setCardContextMenu(null); void extractGrooveFromCard(card.id); }}>
                  Extract groove to Sequencer</button>}
                {card.data.sequencer && (() => {
                  const selectedSound = nodes.find((node) => node.selected && node.data.sourceId
                    && node.id !== card.id && !node.data.pattern && !node.data.sequencer);
                  return selectedSound ? <button type="button"
                    title={`Apply the timing feel of ${selectedSound.data.sourceName} to this Sequencer`}
                    onClick={() => { setCardContextMenu(null);
                      void extractGrooveFromCard(selectedSound.id, card.id); }}>
                    Apply groove from {selectedSound.data.sourceName}</button> : null;
                })()}
                {(card.data.sourceId || card.data.effect || card.data.pattern || card.data.sequencer || !!card.data.device?.audioOutputs.length) && <button type="button" className="card-context-print"
                  title={card.data.device ? "Capture four bars of live device output including downstream effects. Start playback first." : "Capture this card's processed output, downstream effects included, into a new sound card"}
                  onClick={() => { setCardContextMenu(null); void printToSound(card.id); }}>Print to Sound</button>}
                {card.data.sourceId && card.data.loop && !card.data.rack && !card.data.pattern && !card.data.sequencer &&
                  <button type="button" className="card-context-rewrite"
                    title="Each cycle, capture this loop's processed output (downstream effects included) back into the card, so it gradually mutates"
                    onClick={() => { setCardContextMenu(null); toggleRewriteLoop(card.id); }}>
                    {rewriteGenerations[card.id] !== undefined && rewriting.current.has(card.id)
                      ? `Stop rewriting loop (generation ${rewriteGenerations[card.id]})`
                      : "Rewrite loop each cycle"}</button>}
                {(card.data.sourceId || card.data.effect || card.data.pattern || card.data.sequencer) &&
                  <span>Processed output incl. downstream effects, one cycle plus tail.</span>}
                <button type="button" className="port-wire-close" onClick={() => setCardContextMenu(null)}>Close</button>
              </div>;
            })()}
            {wireHover && hoveredWire && <div className="wire-tooltip" role="tooltip"
              style={{ left: Math.max(8, Math.min(wireHover.x + 12, window.innerWidth - 268)),
                bottom: Math.max(8, window.innerHeight - wireHover.y + 10) }}>
              {hoveredWire.ariaLabel}
            </div>}
            </cardViewContext.Provider>
            </loopMidiContext.Provider>
            </loopCaptureContext.Provider>
            </routingControls.Provider>
          </instrumentRouting.Provider>
        </tempoPanel.Provider>
        {visibleNodes.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon">↳</div>
            <h1>{openDevice ? `Inside ${openDevice.data.sourceName}.` : "Make a sound thing."}</h1>
            <p>{openDevice ? "Add or drop cards here — they land inside this device." : "Drop audio here, or add a card above / browse a sample folder."}</p>
            <button className="toolbar-button primary" disabled={busy !== null} onClick={() => setFilesOpen(true)}>Browse files</button>
          </div>
        )}
      </section>
      {settingsOpen && <aside id="settings-panel" className="settings-panel" aria-label="Settings">
        <header><strong>Settings</strong><button type="button" className="icon-button delete-card" title="Close settings" aria-label="Close settings" onClick={() => setSettingsOpen(false)}>×</button></header>
        <section className="settings-group" aria-label="Project">
          <h2>Project</h2>
          {(currentProject.current.projectHandle || currentProject.current.downloadName) &&
            <p className="project-filename">{currentProject.current.projectHandle?.name ?? currentProject.current.downloadName}</p>}
          <div className="project-actions">
            <button className="toolbar-button" title="New project"
              disabled={busy !== null || capturing} onClick={() => void newProject()}>New</button>
            <button className="toolbar-button primary" title="Save (Ctrl or Command + S)"
              disabled={busy !== null} onClick={() => void saveProject()}>Save</button>
            <button className="toolbar-button" disabled={busy !== null} title="Save As (Ctrl or Command + Shift + S)"
              onClick={() => void saveProject(true)}>Save As</button>
            <button className="toolbar-button" disabled={busy !== null || capturing}
              onClick={() => canOpenProjectFile ? void openProject() : projectInput.current?.click()}>Open project</button>
            {hasPreviousWorkspace && (
              <button className="toolbar-button" disabled={busy !== null || capturing} onClick={() => void restorePreviousWorkspace()}>
                Restore previous workspace
              </button>
            )}
          </div>
          <div className="files-section-head recent-head"><strong>Recent projects</strong>
            {recentProjects.length > 0 && <button type="button" className="files-clear" disabled={busy !== null}
              onClick={clearRecent}>Clear</button>}
          </div>
          {recentProjects.length ? <ul className="files-list files-recent-list" aria-label="Recent projects">
            {recentProjects.map((entry) => <li key={entry.name}>
              <button type="button" className="files-entry" disabled={busy !== null || capturing}
                title={entry.handle ? `Open ${entry.name}` : `Choose ${entry.name} to open it`}
                onClick={() => void openRecentProject(entry)}>
                <span className="files-entry-icon" aria-hidden="true">▣</span><span>{entry.name}</span>
              </button>
            </li>)}
          </ul> : <p>No recent projects yet.</p>}
        </section>
        <section className="settings-group" aria-label="Audio">
          <h2>Audio</h2>
          <AudioInputsPanel />
        <section className="midi-controls" aria-label="Metronome and recording">
          <h3>Metronome &amp; recording</h3>
          <label>Click volume <RangeSlider aria-label="Metronome volume" min={0} max={100} value={clickVolume}
            onChange={event => { const value = event.currentTarget.valueAsNumber; setClickVolume(value); setMetronomeVolume(value); }} /> <span>{clickVolume}%</span></label>
          <label>Count-in length <select aria-label="Count-in length" value={countInBars} disabled={capturing}
            onChange={event => setCountInBars(Number(event.currentTarget.value))}>
            {[1, 2, 4].map(bars => <option key={bars} value={bars}>{bars} {bars === 1 ? "bar" : "bars"}</option>)}
          </select></label>
          <label>Recording latency <RangeSlider aria-label="Recording latency compensation" min={-100} max={500} step={1} value={recordingLatencyMs}
            onChange={event => setRecordingLatencyState(event.currentTarget.valueAsNumber)} /> <span>{recordingLatencyMs} ms</span></label>
          <p>Positive = your input arrives late, so mic captures start that much earlier and land on the grid. Browser output latency here: {measuredOutputLatencyMs()} ms.</p>
        </section>
        <section className="midi-controls" aria-label="MIDI">
          <h3>MIDI</h3>
          {!midi.enabled ? (
            <button className="toolbar-button" disabled={busy !== null || midi.pending} onClick={() => void midi.enable()}>
              {midi.pending ? "Enabling MIDI…" : "Enable MIDI"}
            </button>
          ) : midi.inputs.length ? (
            <>
              <p>Inputs — every checked controller plays at once.</p>
              {midi.inputs.map((input, index) => (
                <label key={input.id}>
                  <input type="checkbox" aria-label={`MIDI input ${input.name || `MIDI input ${index + 1}`}`}
                    checked={!midi.disabledInputs.has(input.id)}
                    onChange={(event) => midi.setInputEnabled(input.id, event.target.checked)} />
                  {" "}{input.name || `MIDI input ${index + 1}`}
                </label>
              ))}
              <label>Channel <select aria-label="MIDI channel" value={midi.channel} onChange={(event) => midi.setChannel(Number(event.target.value))}>
                <option value={0}>Omni</option>
                {Array.from({ length: 16 }, (_, index) => <option key={index + 1} value={index + 1}>Ch {index + 1}</option>)}
              </select></label>
            </>
          ) : <p role="status">No MIDI input</p>}
          {midi.enabled && <>
            <h3>MIDI output</h3>
            {midi.outputs.length ? <>
              <button type="button" className="toolbar-button" aria-pressed={midi.outputEnabled}
                title="Send Sequencer, Chain, Note Player and note-wire notes to an external synth. Live MIDI input is never echoed."
                onClick={() => midi.setOutputEnabled(!midi.outputEnabled)}>
                {midi.outputEnabled ? "Output on" : "Output off"}</button>
              <label>Output <select aria-label="MIDI output" value={midi.output?.id ?? ""}
                onChange={(event) => midi.setSelectedOutput(event.target.value)}>
                {midi.outputs.map((output, index) => <option key={output.id} value={output.id}>{output.name || `MIDI output ${index + 1}`}</option>)}
              </select></label>
              <label>Channel <select aria-label="MIDI output channel" value={midi.outputChannel}
                onChange={(event) => midi.setOutputChannel(Number(event.target.value))}>
                {Array.from({ length: 16 }, (_, index) => <option key={index + 1} value={index + 1}>Ch {index + 1}</option>)}
              </select></label>
              <p>Sequencer, Chain, Note Player and note-wire notes play the external synth too. Mute sends all-notes-off.</p>
            </> : <p role="status">No MIDI output device</p>}
          </>}
          {midi.enabled && !receiverId && nodes.some((node) => node.data.instrument || node.data.rack)
            && <p role="status">Select or arm a sound card</p>}
          {midi.error && <p role="status">{midi.error}</p>}
          <h3>MIDI Learn</h3>
          {nodes.some((node) => node.data.midiCcBindings?.length) ? (
            <ul className="files-list" aria-label="MIDI Learn bindings">
              {nodes.flatMap((node) => (node.data.midiCcBindings ?? []).map((binding) => (
                <li key={`${node.id}:${binding.parameter}`}>
                  <span>{node.data.sourceName} · {parameterRegistry[binding.parameter].label}
                    {" "}— Ch {binding.channel} CC {binding.number}</span>
                  <button type="button" className="files-clear"
                    aria-label={`Clear MIDI CC for ${node.data.sourceName} ${parameterRegistry[binding.parameter].label}`}
                    onClick={() => clearMidiCc({ targetId: node.id, parameter: binding.parameter })}>Clear</button>
                </li>)))}
            </ul>
          ) : <p>No MIDI CC bindings yet — right-click a knob and choose MIDI Learn CC. Knobs use soft takeover: they pick up the value when they cross it, so nothing jumps.</p>}
        </section>
        </section>
        <section className="settings-group" aria-label="System">
          <h2>System</h2>
          <label className="settings-field"><span>Adaptive visuals</span> <select aria-label="Adaptive performance" value={adaptiveMode}
            onChange={event => setAdaptiveMode(event.currentTarget.value === "off" ? "off" : "auto")}>
            <option value="auto">Auto</option>
            <option value="off">Off</option>
          </select></label>
          <p role="status">Visual refresh: {tierLabels[perfTier]}{perfTier > 0 ? " (throttled under load; audio unaffected)" : ""}</p>
          <p>Browser support: Chrome, Brave and Edge are the target; Firefox is best-effort; Safari is untested.</p>
          <h3>Storage</h3>
          <StorageStatus storage={storageProtection} />
          {storageSummary ? <dl className="storage-summary">
            <dt>Project audio</dt><dd>{formatStorageBytes(storageSummary.projectBytes)}</dd>
            <dt>Undo &amp; recovery audio</dt><dd>{formatStorageBytes(storageSummary.protectedBytes)}</dd>
            <dt>Unused audio</dt><dd data-unused-audio>{formatStorageBytes(storageSummary.unusedBytes)}</dd>
          </dl> : <p>{storageError ? "Could not read audio storage." : "Checking audio storage…"}</p>}
          <button className="toolbar-button" disabled={busy !== null || capturing} onClick={() => void cleanAudio()}>Clean unused audio</button>
          <p>Removes unused browser-stored audio only; current work and undo history are kept.</p>
        </section>
        <section className="settings-group" aria-label="Appearance">
          <h2>Appearance</h2>
          <Suspense fallback={null}><ThemeEditor /></Suspense>
          <div className="settings-field"><span>Background</span>
            <div className="settings-segmented" role="group" aria-label="Canvas background">
              {(["grid", "dots", "poles", "none"] as CanvasBackground[]).map((value) => (
                <button key={value} type="button" data-background={value} aria-pressed={canvasBackground === value}
                  onClick={() => {
                    setCanvasBackground(value);
                    try { localStorage.setItem("soundthing-canvas-background", value); } catch { /* private mode */ }
                    try { const theme = readThemes();
                      writeThemes({ ...theme, activeId: "custom", colors: { ...theme.colors, background: value } });
                    } catch { /* private mode */ }
                  }}>{value[0].toUpperCase() + value.slice(1)}</button>
              ))}
            </div>
          </div>
          <p>Overlay over the canvas style; None on a plain canvas turns snapping off.</p>
        </section>
      </aside>}
      {/* Banner/toast/tempo offer anchor inside the workspace (absolute,
          above whatever strip/footer sits below it) instead of fixed
          viewport offsets: a wrapped two-row footer used to slide under
          the fixed demo banner, which then covered the Record button. */}
      {(gestureRecording || learningCc) && <div className="demo-banner" role="status">
        <span>{gestureRecording
          ? `Recording ${parameterRegistry[gestureRecording.parameter].label} movement — drag the knob…`
          : `MIDI Learn: move a controller knob for ${parameterRegistry[learningCc!.parameter].label}…`}</span>
        <button type="button" className="toolbar-button" onClick={() => {
          if (gestureRecording) finishGesture();
          else { learningCcRef.current = null; setLearningCc(null); }
        }}>{gestureRecording ? "Stop" : "Cancel"}</button>
      </div>}
      {demoBannerVisible && (
        <div className="demo-banner" role="note">
          <span>Demo project — press ▶ Play or launch Intro in Scenes. Try the DJ decks crossfade, Perform and Moments in transport, drag Morph XY, open the Sequencer Roll, double-click Dream Pluck.</span>
          <button type="button" className="toolbar-button" onClick={() => {
            editNodes((current) => current.filter((node) => !node.id.startsWith("demo-")));
            setScenes((current) => current.filter((scene) =>
              !scene.cards.some((id) => id.startsWith("demo-"))));
            setDemoDismissed(true);
          }}>Clear demo</button>
          <button type="button" className="toolbar-button" aria-label="Dismiss demo banner"
            onClick={() => setDemoDismissed(true)}>×</button>
        </div>
      )}
      {pendingProjectTheme && <div className="tempo-offer" role="group" aria-label="Project theme">
        <span>This project carries the <strong>{pendingProjectTheme.name}</strong> theme.</span>
        <button type="button" className="toolbar-button tempo-offer-set" onClick={() => {
          writeThemes({ ...readThemes(), activeId: "custom", colors: pendingProjectTheme.colors });
          setPendingProjectTheme(undefined);
          setMessage(`Using the ${pendingProjectTheme.name} theme for this project.`);
        }}>Use for this project</button>
        <button type="button" className="toolbar-button" onClick={() => {
          try {
            const { state, item, renamed } = importPortableTheme(readThemes(), pendingProjectTheme);
            writeThemes(state);
            setMessage(renamed ? `Saved to My themes as ${item.name} — that name was already taken.` : `Saved ${item.name} to My themes.`);
          } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save that theme."); }
          setPendingProjectTheme(undefined);
        }}>Save to my themes</button>
        <button type="button" className="toolbar-button" onClick={() => setPendingProjectTheme(undefined)}>Keep mine</button>
      </div>}
      {busy && <div className="status-toast" role="status">{busy}</div>}
      {toasts.length > 0 && <div className="status-toasts">
        {toasts.map((toast) => <div key={toast.id} className="status-toast" role="status">
          <span>{toast.text}</span>
          {toast.undoable && (historyControls === "undo" || historyControls === "both") && (
            <button type="button" className="toast-undo" onClick={() => {
              applyHistory("undo");
              setToasts((current) => current.filter((entry) => entry.id !== toast.id));
            }}>Undo</button>
          )}
        </div>)}
      </div>}
      {tempoOffer && <div className="tempo-offer" role="group" aria-label="First take tempo">
        <span>First take ≈ <strong>{tempoOffer.bpm} BPM</strong> ({tempoOffer.beats} beats). Audition:</span>
        {firstTakeCandidates(tempoOffer.bpm).map((candidate) => (
          <button key={candidate.label} type="button" className="toolbar-button click-toggle"
            aria-label={`Audition ${candidate.bpm} BPM`} aria-pressed={tempoOffer.audition === candidate.bpm}
            title="Click against the take without changing it or the master clock"
            onClick={() => {
              stopTempoAudition();
              if (tempoOffer.audition === candidate.bpm) {
                setTempoOffer({ ...tempoOffer, audition: undefined });
                return;
              }
              const card = nodesRef.current.find((node) => node.id === tempoOffer.cardId)?.data;
              const loopSeconds = card ? card.sampleEnd - card.sampleStart : tempoOffer.beats * 60 / tempoOffer.bpm;
              tempoAuditionStop.current = startTempoAudition(candidate.bpm, loopSeconds,
                getSoundThingPlayhead(tempoOffer.cardId) ?? 0);
              setTempoOffer({ ...tempoOffer, audition: candidate.bpm });
            }}>{candidate.label} · {candidate.bpm}</button>
        ))}
        <button type="button" className="toolbar-button tempo-offer-set"
          onClick={() => {
            const bpm = tempoOffer.audition ?? tempoOffer.bpm;
            stopTempoAudition();
            updateTempo(tempoOffer.cardId, { originalBpm: bpm, sync: "off", quantize: "none" });
            applyMasterBpm(bpm);
            setTempoOffer(null);
            setMessage(`Master tempo set to ${bpm} BPM from the first take.`);
          }}>Set master {tempoOffer.audition ?? tempoOffer.bpm} BPM</button>
        <button type="button" className="toolbar-button"
          onClick={() => { stopTempoAudition(); setTempoOffer(null); }}>Keep {masterBpm} BPM</button>
      </div>}
      {performanceMode && (() => {
        const playable = nodes.filter(node => !node.data.effect && !node.data.modulator
          && (node.data.sourceId || node.data.pattern || node.data.sequencer) && !node.data.deviceParentId);
        const xf = nodes.find(node => node.data.crossfader);
        const inGroup = (ids?: string[]) => playable.filter(node => ids?.includes(node.id));
        const grouped = new Set([...(xf?.data.crossfader?.a ?? []), ...(xf?.data.crossfader?.b ?? [])]);
        const rest = playable.filter(node => !grouped.has(node.id));
        const deckCards = (list: typeof playable) => list.map(node => ({
          id: node.id, name: node.data.sourceName,
          playing: Boolean(node.data.playing || node.data.sequencePlaying),
          waveform: node.data.waveform?.filter((_, i, all) => i % Math.max(1, Math.floor(all.length / 48)) === 0).slice(0, 48),
        }));
        const morphNode = nodes.find(node => node.data.morph);
        return <Suspense fallback={null}><PerformancePage
          scenes={scenes} activeScene={activeScene}
          launchScene={scene => void launchScene(scene)}
          morph={morphNode?.data.morph ? { id: morphNode.id, name: morphNode.data.sourceName, value: morphNode.data.morph } : undefined}
          onMorph={handleMorph}
          crossfader={xf?.data.crossfader ? { id: xf.id, value: xf.data.crossfader } : undefined}
          onDeckChange={(id, crossfader) => editNodes(current => current.map(node =>
            node.id === id ? { ...node, data: { ...node.data, crossfader } } : node))}
          onDeckTempo={applyDeckTempo} onDeckNudge={deckNudge}
          onCrossfade={(id, position) => editNodes(current => current.map(node =>
            node.id === id && node.data.crossfader
              ? { ...node, data: { ...node.data, crossfader: { ...node.data.crossfader, position } } } : node))}
          deckA={deckCards([...inGroup(xf?.data.crossfader?.a), ...rest.filter((_, i) => i % 2 === 0)])}
          deckB={deckCards([...inGroup(xf?.data.crossfader?.b), ...rest.filter((_, i) => i % 2 === 1)])}
          toggleCard={id => {
            const node = nodesRef.current.find(entry => entry.id === id);
            if (!node) return;
            const playing = node.data.playing || node.data.sequencePlaying;
            if (node.data.pattern) playing ? stopPattern(id) : void playPattern(id);
            else if (node.data.sequencer) playing ? stopSequencer(id) : void playSequencer(id);
            else if (node.data.rack?.sequence) playing ? stopRackSequence(id) : void playRackSequence(id);
            else if (node.data.sourceId) playing ? stop(id) : void play(id, node.data.sourceId, node.data, node.data.tempo);
          }}
          anyPlaying={nodes.some(node => node.data.playing || node.data.sequencePlaying)}
          transportPlay={transportPlay} transportStop={transportStop}
          nextScene={() => {
            if (!scenes.length) return;
            const index = activeScene ? scenes.indexOf(activeScene) : -1;
            void launchScene(scenes[(index + 1) % scenes.length]);
          }}
          recording={capturing}
          recordLoop={() => {
            if (capturing) { stopLoopCapture(); return; }
            const loop = nodesRef.current.find(node => node.data.playing && node.data.loop && node.data.sourceId && !node.data.rack);
            if (loop) void overdub(loop.id);
            else setMessage("Play a loop first — Record loop overdubs onto it.");
          }}
          undo={() => applyHistory("undo")}
          canUndo={historyControls === "undo" || historyControls === "both"}
          muted={masterMuted} toggleMute={toggleMasterMute} bpm={masterBpm} onBpm={bpm => applyMasterBpm(bpm)}
          widgets={performWidgets} onWidgetsChange={setPerformWidgets}
          performCards={nodes.filter(node => !node.data.effect && !node.data.modulator && !node.data.device
            && (node.data.sourceId || node.data.pattern || node.data.sequencer)).map(node => ({
            id: node.id, name: node.data.sourceName,
            playing: Boolean(node.data.playing || node.data.sequencePlaying) }))}
          onWidgetPad={action => {
            if (action === "play") transportPlay();
            else if (action === "stop") transportStop();
            else if (action === "mute") toggleMasterMute();
            else if (action === "nextScene") {
              if (!scenes.length) return;
              const index = activeScene ? scenes.indexOf(activeScene) : -1;
              void launchScene(scenes[(index + 1) % scenes.length]);
            } else if (action === "recordLoop") {
              if (capturing) { stopLoopCapture(); return; }
              const loop = nodesRef.current.find(node => node.data.playing && node.data.loop && node.data.sourceId && !node.data.rack);
              if (loop) void overdub(loop.id);
              else setMessage("Play a loop first — Record loop overdubs onto it.");
            } else if (action.startsWith("card:")) {
              const id = action.slice(5);
              const node = nodesRef.current.find(entry => entry.id === id);
              if (!node) return;
              const playing = node.data.playing || node.data.sequencePlaying;
              if (node.data.pattern) playing ? stopPattern(id) : void playPattern(id);
              else if (node.data.sequencer) playing ? stopSequencer(id) : void playSequencer(id);
              else if (node.data.rack?.sequence) playing ? stopRackSequence(id) : void playRackSequence(id);
              else if (node.data.sourceId) playing ? stop(id) : void play(id, node.data.sourceId, node.data, node.data.tempo);
            } else if (action.startsWith("scene:")) {
              const scene = scenes.find(entry => entry.name === action.slice(6));
              if (scene) void launchScene(scene);
            }
          }}
          onWidgetValue={(parameter, value) => {
            if (parameter === "tempo") { applyMasterBpm(40 + value * 200); return; }
            if (parameter === "crossfade") {
              if (xf) editNodes(current => current.map(node => node.id === xf.id && node.data.crossfader
                ? { ...node, data: { ...node.data, crossfader: { ...node.data.crossfader, position: value * 100 } } } : node));
              return;
            }
            const [kind, id] = [parameter.slice(0, parameter.indexOf(":")), parameter.slice(parameter.indexOf(":") + 1)];
            editNodes(current => current.map(node => node.id === id
              ? { ...node, data: { ...node.data, ...(kind === "level"
                  ? { volumeDb: Math.round(-30 + value * 36) }
                  : { pan: value * 2 - 1 }) } } : node));
          }}
          widgetValue={parameter => {
            if (parameter === "tempo") return (masterBpm - 40) / 200;
            if (parameter === "crossfade") return xf?.data.crossfader ? xf.data.crossfader.position / 100 : null;
            const [kind, id] = [parameter.slice(0, parameter.indexOf(":")), parameter.slice(parameter.indexOf(":") + 1)];
            const node = nodes.find(entry => entry.id === id);
            if (!node) return null;
            return kind === "level" ? (node.data.volumeDb + 30) / 36 : ((node.data.pan ?? 0) + 1) / 2;
          }}
          widgetActive={action => {
            if (action === "play") return nodes.some(node => node.data.playing || node.data.sequencePlaying);
            if (action === "mute") return masterMuted;
            if (action === "recordLoop") return capturing;
            if (action.startsWith("card:")) {
              const node = nodes.find(entry => entry.id === action.slice(5));
              return Boolean(node?.data.playing || node?.data.sequencePlaying);
            }
            if (action.startsWith("scene:")) return activeScene?.name === action.slice(6);
            return false;
          }}
          close={() => setPerformanceMode(false)} /></Suspense>;
      })()}
      </div>
      {downloadSuggestion !== undefined && <ProjectDownloadDialog suggestion={downloadSuggestion}
        onCancel={() => setDownloadSuggestion(undefined)} onDownload={(filename) => {
          setDownloadSuggestion(undefined);
          void saveProject(true, filename);
        }} />}
      {parameterMenu && (() => {
        const target = parameterMenu.target;
        const knob = parameterMenu.knob;
        const targetCard = target ? nodes.find(({ id }) => id === target.targetId) : undefined;
        const parentDevice = targetCard?.data.deviceParentId
          ? nodes.find((node) => node.id === targetCard.data.deviceParentId) : undefined;
        const label = knob?.label ?? (menuIsMacro
          ? targetCard?.data.device?.macros[Number(target!.parameter.slice(5)) - 1]?.name ?? "Macro"
          : parameterRegistry[target!.parameter as ParameterId].label);
        const plain = target as ModulationTarget | undefined;
        return <div ref={parameterMenuRef} className="parameter-context-menu nodrag nopan nowheel" role="dialog"
          aria-label={`${label} knob menu`} style={{ left: parameterMenu.x, top: parameterMenu.y }}>
          <strong>{label}{knob ? ` · ${knob.readout}` : ""}</strong>
          {target && menuIsMacro && parentDevice && <span>Open the device to assign targets to this macro.</span>}
          {target && plain && (menuSource ? <>
            <span>Automated by {menuSource.data.sourceName}{menuSource.data.sourceId && !menuSource.data.modulator ? " · playhead" : ""}</span>
            {menuSource.data.sourceId && !menuSource.data.modulator && (() => {
              const entry = menuSource.data.modulationTargets?.find((item) =>
                item.targetId === plain.targetId && item.parameter === plain.parameter);
              return <button type="button" aria-pressed={Boolean(entry?.inverted)}
                onClick={() => { updateMapping(menuSource.id, { ...plain, strength: entry?.strength, inverted: !entry?.inverted }); closeParameterMenu(); }}>
                {entry?.inverted ? "✓ " : ""}Invert phase</button>;
            })()}
            <button type="button" onClick={() => { unmapParameter(menuSource.id, plain); closeParameterMenu(); }}>Remove modulation</button>
          </> : <>
            <button type="button" onClick={() => { addModulator("lfo", plain); closeParameterMenu(); }}>Add LFO</button>
            <button type="button" onClick={() => { addModulator("pattern", plain); closeParameterMenu(); }}>Add Automation</button>
          </>)}
          {target && parentDevice?.data.device && parentDevice.data.device.macros.map((macro, index) => {
            const assigned = macro.targets.some((entry) => entry.targetId === target.targetId
              && entry.parameter === target.parameter);
            return <button key={index} type="button" aria-pressed={assigned}
              onClick={() => {
                if (assigned) {
                  const targetIndex = macro.targets.findIndex((entry) =>
                    entry.targetId === target.targetId && entry.parameter === target.parameter);
                  updateMacroTarget(parentDevice.id, index, targetIndex, null);
                } else assignMacro(parentDevice.id, index, target.targetId, target.parameter);
                closeParameterMenu();
              }}>{assigned ? "✓ " : ""}Assign to {macro.name}</button>;
          })}
          {target && plain && <button type="button" onClick={() => { startGesture(plain); closeParameterMenu(false); }}>Record movement</button>}
          {target && plain && (targetCard?.data.midiCcBindings
            ?.some((binding) => binding.parameter === target.parameter)
            ? <button type="button" onClick={() => { clearMidiCc(plain); closeParameterMenu(); }}>Clear MIDI CC</button>
            : <button type="button" onClick={() => { startMidiLearn(plain); closeParameterMenu(false); }}>MIDI Learn CC</button>)}
          {knob?.canBookmark && <button type="button" aria-pressed={knob.bookmarked}
            onClick={() => { knob.toggleBookmark(); closeParameterMenu(); }}>
            {knob.bookmarked ? "✓ Bookmarked — remove" : `Bookmark ${knob.readout}`}</button>}
          {knob?.bookmarks.map((point, index) => <button key={point} type="button"
            onClick={() => { knob.recallBookmark(point); closeParameterMenu(); }}>
            Recall bookmark {index + 1} · {knob.format(point)}</button>)}
          {knob && knob.bookmarks.length > 1 && <button type="button"
            onClick={() => { knob.clearBookmarks(); closeParameterMenu(); }}>Clear bookmarks</button>}
          {knob && <button type="button" onClick={() => { knob.reset(); closeParameterMenu(); }}>Reset</button>}
          {!knob && target && plain && <button type="button"
            onClick={() => { setParameterPosition(plain, 50); closeParameterMenu(); }}>Reset</button>}
          <button type="button" onClick={() => closeParameterMenu()}>Cancel</button>
        </div>;
      })()}
      {shortcutsOpen && (
        <div className="shortcuts-backdrop" onClick={() => setShortcutsOpen(false)}>
          <div className="shortcuts-panel" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts"
            onClick={(event) => event.stopPropagation()}>
            <div className="shortcuts-head">
              <h2>Keyboard shortcuts</h2>
              <button type="button" className="toolbar-button" aria-label="Close keyboard shortcuts"
                onClick={() => setShortcutsOpen(false)}>×</button>
            </div>
            <dl className="shortcuts-list">
              {[
                ["Ctrl/⌘ + S", "Save (Shift: Save As)"],
                ["Ctrl/⌘ + Z", "Undo"],
                ["Ctrl/⌘ + Shift + Z or Ctrl + Y", "Redo"],
                ["Ctrl/⌘ + A", "Select all cards"],
                ["Ctrl/⌘ + D", "Duplicate selected card(s) with settings"],
                ["Ctrl/⌘ + .", "Mute (stop all sound + silence output)"],
                ["Delete / Backspace", "Delete selected card(s) or selected wire"],
                ["Click wire / port", "Select wire (× removes) / list port wires to remove"],
                ["Right-click wire", "Wire menu with Delete"],
                ["Shift + F", "Zoom to selected card(s)"],
                ["?", "This shortcuts list"],
                ["Esc", "Close menus and dialogs"],
                ["Arrows / PgUp / PgDn", "Adjust focused knob or slider"],
                ["Home / End", "Knob or marker to minimum / maximum"],
                ["0 or double-click", "Reset knob or marker"],
                ["Alt + B (knob focused)", "Save knob bookmark"],
                ["Alt + arrows", "Move focused Chain step or drum pad"],
                ["Shift + F10 / Menu key", "Parameter menu for focused knob"],
                ["E F T G Y H U J K", "Play notes (armed/selected sound card)"],
                ["Z X C V F Q E R 1 2 3 4", "Trigger drum pads in current bank"],
                ["Hold Space / Shift", "Pan canvas / box-select cards"],
                ["W A S D", "Pan canvas (Shift: fast)"],
                ["Mouse wheel", "Zoom canvas over cards; zoom waveform over a waveform"],
              ].map(([keys, what]) => (
                <div key={keys}><dt>{keys}</dt><dd>{what}</dd></div>
              ))}
            </dl>
          </div>
        </div>
      )}
      {momentsTab !== null && <section className="moments-panel" aria-label="Moments">
        <div className="moments-tabs mode-segmented" role="group" aria-label="Moments tabs">
          <button type="button" className="toolbar-button" aria-pressed={momentsTab === "audio"}
            onClick={() => openMoments("audio")}>Recent audio</button>
          <button type="button" className="toolbar-button" aria-pressed={momentsTab === "actions"}
            onClick={() => openMoments("actions")}>Recent actions</button>
        </div>
        <div className="moments-paired" role="group" aria-label="Paired audio and MIDI capture">
          <span>Sound + pattern:</span>
          {[1, 2, 4].map((bars) => <button key={bars} type="button" className="toolbar-button"
            disabled={busy !== null}
            title={`Last ${bars} ${bars === 1 ? "bar" : "bars"} as a looping sound card plus the notes/pads played in the same window as a pattern`}
            onClick={() => void capturePairedMoment(bars)}>{bars} {bars === 1 ? "bar" : "bars"}</button>)}
        </div>
        {momentsTab === "actions" && eventView !== null && <EventHistoryPanel actions={eventView.actions} nowBeat={eventView.nowBeat}
          names={new Map(nodes.map((node) => [node.id, node.data.sourceName]))}
          refresh={refreshEventView} close={closeMoments} disabled={busy !== null}
          onCapture={captureEventsToSequencer}
          replaying={actionsReplaying}
          onReplay={replayActions} onStopReplay={stopActionsReplay}
          onDelete={(id) => { deleteRecentAction(id); refreshEventView(); }}
          onShift={(id, steps) => { shiftRecentAction(id, steps); refreshEventView(); }}
          onClear={() => { clearRecentActions(); refreshEventView(); }} />}
        {momentsTab === "audio" && historyView !== null && <MixHistoryPanel snapshot={historyView} refresh={() => setHistoryView(captureMix())}
          close={closeMoments} disabled={busy !== null} onRecorded={addRecording}
          onDragFile={startFileDrag} onDragEnd={() => { folderDrag.current = null; }} />}
      </section>}
      <div id="scene-strip-host" />
      <footer className="statusbar">
        <div className="transport-group" role="group" aria-label="Transport">
          <button type="button" className="toolbar-button transport-play" aria-label="Play all" title="Play all loops, Chains, Sequencers and rack grooves"
            disabled={busy !== null} onClick={transportPlay}>▶ Play</button>
          <button type="button" className="toolbar-button" aria-label="Stop all" title="Stop loops, Chains, Sequencers and grooves (effect tails keep ringing; Mute stops and silences everything)"
            onClick={transportStop}>■ Stop</button>
          <ScenePanel scenes={scenes} queued={queuedScene} disabled={busy !== null || !!loopCapture.status}
            active={activeScene} progress={sceneProgress}
            reorder={next => { cancelScene(); setScenes(withSceneRange(next, sceneRange(scenes))); }}
            setLoop={range => {
              const list = withSceneRange(scenes, range);
              const start = sceneWindow.current?.start ?? masterBeatPhase().beat;
              cancelScene();
              setScenes(list);
              if (activeScene) {
                const next = nextScene(list, scenes.indexOf(activeScene));
                if (next) void launchScene(list[next.index], { start, end: start + meterBeatsPerBar(timeSignatureRef.current) * next.bars });
              }
            }}
            replace={scene => {
              const cards = sceneMembers();
              if (cards.length) updateScene(scene, { cards });
              else setMessage("Start a loop, Chain, Sequencer or groove first.");
            }}
            update={updateScene} learning={learningScene} learn={scene => {
              cancelMidiLearning();
              if (scene && !midiAvailable) { setSettingsOpen(true); return; }
              setLearningScene(scene);
            }}
            capture={captureScene} launch={scene => void launchScene(scene)}
            remove={scene => {
              setLearningScene(null);
              cancelScene();
              const index = scenes.indexOf(scene);
              const range = sceneRange(scenes);
              const remaining = scenes.filter(item => item !== scene);
              if (range && index <= range.end) {
                range.end--;
                if (index < range.start) range.start--;
              }
              setScenes(withSceneRange(remaining, range && range.end >= range.start ? range : undefined));
            }} />
          <button type="button" className="toolbar-button click-toggle" aria-label="Metronome" aria-pressed={metronome} disabled={busy !== null}
            title="Audible master BPM click (monitor only)" onClick={() => {
              if (metronome) { stopMetronome(); setMetronome(false); }
              else void startMetronome().then(() => setMetronome(true), () => setMessage("Could not start metronome."));
            }}><svg className="metronome-icon" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
              <path d="M9 3h6l3 18H6L9 3Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
              <path d="M12 18 17 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <circle cx="15.4" cy="10.2" r="1.7" fill="currentColor" />
              <path d="M8.5 21h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg></button>
          <button type="button" className="toolbar-button click-toggle" aria-label="Recording count-in" aria-pressed={countIn}
            disabled={capturing || busy !== null} title={`${countInBars} ${countInBars === 1 ? "bar" : "bars"} before recording a new loop`} onClick={() => setCountIn(value => !value)}>Count-in</button>
          <RecordingControl disabled={busy !== null} onRecorded={addRecording} onError={setMessage} />
          <button type="button" className={momentsTab !== null ? "toolbar-button is-active" : "toolbar-button"} aria-pressed={momentsTab !== null}
            title="Moments: recent audio and recent actions from the last minute"
            onClick={() => momentsTab !== null ? closeMoments() : openMoments(lastMomentsTab)}>Moments</button>
          <button type="button" className="toolbar-button" aria-pressed={performanceMode}
            title="Performance page: scene pads, DJ decks, footswitch (hides detailed editing controls)"
            onClick={() => setPerformanceMode(value => !value)}>Perform</button>
          <button type="button" className={knobHolding ? "toolbar-button is-active" : "toolbar-button"} aria-pressed={knobHolding}
            title="Hold: bookmarked knobs jump to their first bookmark while held (or hold H); release to return"
            onPointerDown={(event) => { event.preventDefault(); startKnobHold(); }}
            onPointerUp={endKnobHold} onPointerLeave={endKnobHold} onPointerCancel={endKnobHold}>Hold knobs</button>
        </div>
        <span className="master-cluster"><span className="master-tempo"><label>BPM <BpmInput label="Master BPM" value={masterBpm} disabled={busy !== null || Boolean(loopCapture.status?.fixed || loopCapture.status?.countIn)} onChange={(bpm) => applyMasterBpm(bpm)} /></label>
          <label className="meter-select">Meter <select aria-label="Time signature" value={timeSignatureLabel(timeSignature)}
            title="Project meter: bar launches, count-ins, metronome accents and scene bars follow it (odd meters included)"
            onChange={(event) => {
              const next = timeSignatures.find((entry) => timeSignatureLabel(entry) === event.currentTarget.value)
                ?? defaultTimeSignature;
              timeSignatureRef.current = next;
              setTimeSignature(next);
              setMasterMeter(next);
              setMessage(`Meter ${timeSignatureLabel(next)} — bars are ${meterBeatsPerBar(next)} beats.`);
            }}>
            {timeSignatures.map((entry) => <option key={timeSignatureLabel(entry)}
              value={timeSignatureLabel(entry)}>{timeSignatureLabel(entry)}</option>)}
          </select></label>
          <label className="meter-select">Ramp <select aria-label="Tempo ramp bars" value={tempoRampBars}
            title="Tempo changes glide to the new BPM over this many bars, phase preserved (Instant = jump now)"
            onChange={(event) => setTempoRampBars(Number(event.currentTarget.value))}>
            <option value={0}>Instant</option>
            {[1, 2, 4, 8].map((bars) => <option key={bars} value={bars}>{bars} {bars === 1 ? "bar" : "bars"}</option>)}
          </select></label>
          <button type="button" className="tap-tempo" aria-label="Tap tempo" data-taps={tapCount}
            title="Tap in time to set master BPM (averages taps; a pause resets)"
            disabled={busy !== null || Boolean(loopCapture.status?.fixed || loopCapture.status?.countIn)}
            onClick={tapTempo}>Tap{tapCount > 1 ? ` · ${tapCount}` : ""}</button></span>
        <button type="button" className="toolbar-button perf-indicator" data-perf-tier={perfTier} aria-pressed={perfInspectorOpen}
          title="Performance inspector: FPS, frame time, expensive cards"
          onClick={() => setPerfInspectorOpen(value => !value)}>Perf{perfTier > 0 ? ` · ${tierLabels[perfTier]}` : ""}</button>
        <MasterMeter selected={scopeCard && { id: scopeCard.id, name: scopeCard.data.sourceName }} limiter={masterLimiter} onLimiterChange={applyMasterLimiter} eq={masterEq} onEqChange={applyMasterEq} /></span>
        {(autosaveFailed || storageProtection.atRisk) && (
          <button type="button" className="storage-warning" onClick={() => setSettingsOpen(true)}
            title="Open Settings to protect local storage or save a project file">
            ⚠ {autosaveFailed ? "Autosave failed — save a project file" : "Local storage at risk"}
          </button>
        )}
        {perfInspectorOpen && <PerformanceInspector onClose={() => setPerfInspectorOpen(false)} cards={nodes.map(node => ({
          id: node.id, name: node.data.sourceName,
          kind: node.data.effect?.type ?? (node.data.rack ? "rack" : node.data.pattern ? "chain" : node.data.sequencer ? "sequencer" : node.data.modulator ? "modulator" : "sound"),
          playing: Boolean(node.data.playing || node.data.sequencePlaying),
          bypassed: Boolean((node.data.effect as { bypass?: boolean } | undefined)?.bypass),
          visual: Boolean(node.data.effect && ["eq", "limiter", "compressor", "filter", "resonator"].includes(node.data.effect.type)) || !node.data.effect,
        }))} />}
      </footer>
    </main>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  );
}
