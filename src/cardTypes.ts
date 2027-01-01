import type { DeviceSettings } from "./audio/device";
import type { Node } from "@xyflow/react";
import type { PlaybackSettings } from "./audio/engine";
import type { OverdubMode, OverdubSource, OverdubVersion } from "./audio/overdub";
import type { LoopMidiBindings } from "./audio/loopMidi";
import type { BlankLoopSettings } from "./audio/loopRecordingSettings";
import type { CardColor, CardMix, KnobBookmarks } from "./audio/cardPresentation";
import type { EffectSettings, EventLink } from "./audio/routing";
import type { ModulationTarget, ModulatorSettings } from "./audio/modulation";
import type { InstrumentSettings } from "./audio/instrumentSettings";
import type { DrumRackSettings } from "./audio/drumRack";
import type { AudioEdit, AudioRegion, WaveShape } from "./audio/sampleEditing";
import type { SampleTempo } from "./audio/tempo";
import type { SequencerSettings } from "./audio/sequencer";
import type { PatternSettings } from "./audio/patternCard";
import type { CreationState } from "./audio/creationState";
import type { RandomizeMode } from "./audio/randomize";
import type { ImageSoundMode, ImageSoundSettings } from "./audio/imageSound";
import type { MidiCcBinding } from "./audio/performanceControls";
import type { MorphAction } from "./audio/morph";
import type { MacroXyAction } from "./audio/macroXy";
import type { LinkedTransform, LinkedTransformAction } from "./audio/linkedTransform";
import type { LiveInputSettings } from "./audio/liveInput";
import type { TakesState } from "./audio/takes";
import type { MultisampleZone } from "./audio/multisample";
import type { LoopDrift } from "./audio/drift";

export type SoundThingData = PlaybackSettings & CardMix & {
  narrowLayout?: boolean;
  previewOnly?: boolean;
  // Un-made New Sound state (drawing/tool/settings/staged file), saved
  // with the workspace and project until Make sample card converts it.
  creation?: CreationState;
  /** Live strip / Live tool settings (sample and blank cards). */
  live?: LiveInputSettings;
  /** Take lanes + comp (sample card). */
  takes?: TakesState;
  /** Sample-card multisample zones; base sample is the fallback. */
  multisample?: MultisampleZone[];
  /** Cosmos-style unsynchronized rate wander for this loop. */
  drift?: LoopDrift;
  imageSound?: ImageSoundSettings;
  device?: DeviceSettings;
  deviceParentId?: string;
  color?: CardColor;
  bookmarks?: KnobBookmarks;
  onCardChange: (id: string, changes: Partial<CardMix & { color?: CardColor; sourceName: string; bookmarks?: KnobBookmarks; live?: LiveInputSettings }>) => void;
  sourceId: string;
  sourceName: string;
  duration: number;
  waveform: number[];
  playing: boolean;
  paused: boolean;
  instrument?: InstrumentSettings;
  rack?: DrumRackSettings;
  tempo?: SampleTempo;
  parts?: AudioRegion[];
  overdubs?: OverdubVersion[];
  overdubSource?: OverdubSource;
  overdubMode?: OverdubMode;
  midiBindings?: LoopMidiBindings;
  midiCcBindings?: Omit<MidiCcBinding, "targetId">[];
  loopRecording?: BlankLoopSettings;
  pattern?: PatternSettings;
  stepProgress?: (id: string, lane: number) => number;
  patternCells?: (number | undefined)[];
  patternCycles?: number[];
  /** Wait-for-cue live state while a Chain plays (transient). */
  patternCue?: "waiting" | "exiting";
  /** Lanes with a queued clip-launch relaunch (transient). */
  patternQueued?: boolean[];
  sequencer?: SequencerSettings;
  /** Embedded sequencer at the bottom of a sound card (self row). */
  ownSequence?: SequencerSettings;
  /** Printed card remembering its live source (linked transform). */
  linkedTransform?: LinkedTransform;
  /** Rack groove or Sequencer card currently stepping, and its step. */
  sequencePlaying?: boolean;
  sequenceStep?: number;
  effect?: EffectSettings;
  modulator?: ModulatorSettings;
  modulationTargets?: ModulationTarget[];
  outputEffectIds?: string[];
  noteOutputIds?: string[];
  masterOutput?: boolean;
  controlSourceId?: string;
  eventOutputs?: Omit<EventLink, "sourceId">[];
  /** Bypassed outgoing wires, "kind:targetId" — wire stays drawn
   * (dashed) but carries nothing until re-enabled. */
  bypassedWires?: string[];
  padPage?: number;
  onPlay: (id: string, sourceId: string, settings: PlaybackSettings, tempo?: SampleTempo) => void;
  onPause: (id: string) => void;
  onStop: (id: string) => void;
  onUndoOverdub: (id: string) => void;
  onOverdub: (id: string) => void;
  onOverdubSource: (id: string, source: OverdubSource) => void;
  onOverdubMode?: (id: string, mode: OverdubMode) => void;
  onExtractLayer?: (id: string) => void;
  onLoopRecordingChange: (id: string, settings: BlankLoopSettings) => void;
  onDuplicate: (id: string, keepSettings?: boolean) => void;
  onCreateInstrument: (id: string) => void;
  onCreateRack: (id: string) => void;
  onMakeSynth?: (id: string) => void;
  onSynthReanalyze?: (id: string) => void;
  onSynthAudition?: (id: string, which: "original" | "synth") => void;
  onRackChange: (id: string, rack: DrumRackSettings, bookmarksOnly?: boolean) => void;
  onPadPlay: (id: string, index: number, pitch?: number, velocity?: number) => Promise<(() => void) | undefined>;
  onRollAudition?: (id: string, midi: number, velocity: number) => void;
  onPadsToCard?: (id: string) => void;
  onPadPage: (id: string, page: number) => void;
  onAudioDrop: (transfer: DataTransfer, id?: string, pad?: number) => void;
  onStageFile: (id: string, file: File) => void;
  onMakeStaged: (id: string) => void;
  onCreationChange: (id: string, changes: Partial<CreationState>) => void;
  onGenerate: (id: string, shape: WaveShape, drawing: Float32Array, seconds: number, frequency: number) => void;
  onPartsChange: (id: string, parts: AudioRegion[]) => void;
  onAudioEdit: (id: string, edit: AudioEdit, slot?: number) => void;
  onArm: (id: string) => void;
  onInstrumentChange: (id: string, settings: Partial<InstrumentSettings>) => void;
  onPianoError: (message: string) => void;
  onTempoChange: (id: string, tempo: SampleTempo | undefined) => void;
  onSettingsChange: (id: string, settings: Partial<PlaybackSettings>) => void;
  onEffectChange: (id: string, update: (settings: EffectSettings) => EffectSettings) => void;
  onPatternChange: (id: string, settings: PatternSettings) => void;
  onPatternPlay: (id: string, startCell?: number) => void;
  onPatternLaunchLane?: (id: string, lane: number) => void;
  onPatternLaunchAll?: (id: string) => void;
  onPatternLaunchRow?: (id: string, row: number) => void;
  onPatternStop: (id: string) => void;
  onPatternCue?: (id: string) => void;
  onSequencerChange: (id: string, settings: SequencerSettings) => void;
  onSequencerPlay: (id: string) => void;
  onSequencerStop: (id: string) => void;
  onSequencerAudition?: (id: string, rowIndex: number, midi?: number, velocity?: number) => void;
  onRackSequencePlay: (id: string) => void;
  onRackSequenceStop: (id: string) => void;
  onDjNudge?: (id: string, direction: -1 | 1) => void;
  onDjBend?: (id: string, factor: number) => void;
  onDeckTempo?: (id: string, side: "a" | "b", deck: import("./audio/crossfader").DeckSettings) => void;
  onDeckNudge?: (id: string, side: "a" | "b", factor: number) => void;
  onLoadImpulse: (id: string, file: File) => void;
  onImageModeChange: (id: string, mode: ImageSoundMode) => void;
  onRandomize?: (id: string, mode?: RandomizeMode) => void;
  onClearCard?: (id: string) => void;
  onMorph?: (id: string, action: MorphAction) => void;
  onMacroXy?: (id: string, action: MacroXyAction) => void;
  /** Live Input Record loop (1 bar) / Print to Sound (4 bars). */
  onLiveCapture?: (id: string, bars: number, intoSelf?: boolean) => Promise<void> | void;
  /** Comp edit: re-render the card sample from the take lanes. */
  onTakesChange?: (id: string, takes: TakesState | undefined) => void;
  onMultisampleChange?: (id: string, zones: MultisampleZone[] | undefined) => void;
  onMultisampleAdd?: (id: string, files: File[]) => void;
  onMultisampleAudition?: (id: string, zone: MultisampleZone) => void;
  onDriftChange?: (id: string, drift: LoopDrift | undefined) => void;
  /** Hear one take lane solo; comp untouched. Press again to stop. */
  onTakeAudition?: (id: string, takeId: string) => void;
  onLinkedTransform?: (id: string, action: LinkedTransformAction) => void;
};

export type SoundThingNode = Node<SoundThingData, "soundThing">;
