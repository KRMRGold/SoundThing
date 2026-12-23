import { validComb, validDraw, validFormant, type CombSettings, type DrawSettings, type FormantSettings } from "./creativeFilterSettings";
import { minBpm } from "./tempo";
import { isCardColor, validBookmarks, type CardPresentation } from "./cardPresentation";
import { isReverbSettings, type ReverbSettings } from "./reverb";
import { isDynamicsSettings, type DynamicsSettings } from "./dynamics";
import { isEqSettings, type EqSettings } from "./eq";
import { isResonatorSettings, type ResonatorSettings } from "./resonator";
import { isTapeSettings, type TapeSettings } from "./tape";
import { isRecorderSettings, type RecorderSettings } from "./recorder";
import { isSynthSettings, type SynthSettings } from "./synth";
import { isShufflerSettings, type ShufflerSettings } from "./shuffler";
import { isGranulatorSettings, type GranulatorSettings } from "./granulator";
import { isBitcrushSettings, isMultitapSettings, isNoisifySettings, type BitcrushSettings, type MultitapSettings, type NoisifySettings } from "./bespokeEffects";
import { validEffectGainDb } from "./effectGain";
import { isNoteEchoSettings, type NoteEchoSettings } from "./noteEcho";
import { isNoteFxSettings, type NoteFxSettings } from "./noteFx";
import { isVocoderSettings, type VocoderSettings } from "./vocoder";
import { isCrossSynthSettings, isPhysicalSettings, type CrossSynthSettings, type PhysicalSettings } from "./crossPhysical";
import { isBusSettings, type BusSettings } from "./bus";
import { isFreqShiftSettings, isGranularDelaySettings, isRepeaterSettings, isSpectralSettings, isWavefolderSettings, type FreqShiftSettings, type GranularDelaySettings, type RepeaterSettings, type SpectralSettings, type WavefolderSettings } from "./experimentalEffects";
import { isMidiCcBinding, type MidiCcBinding } from "./performanceControls";
export type { MidiCcBinding };
import { acceptsModulation, expandedParameters, isStoredModulator, modulationRouteKey, modulationTargetKey, parameterRegistry, validModulationAmount,
  type ModulationRoute, type ParameterTarget, type StoredModulator } from "./modulation";

export const legacyFilterTypes = ["lowpass", "highpass", "bandpass"] as const;
export const standardFilterTypes = [...legacyFilterTypes, "notch", "allpass", "lowshelf", "highshelf", "peaking"] as const;
export const filterTypes = [...standardFilterTypes, "comb", "formant", "draw"] as const;
export function isCreativeFilter(type: typeof filterTypes[number]) { return type === "comb" || type === "formant" || type === "draw"; }
export const maxFilterGain = 18;
export function filterUsesGain(type: typeof filterTypes[number]) { return type === "lowshelf" || type === "highshelf" || type === "peaking"; }
export function filterUsesResonance(type: typeof filterTypes[number]) { return !isCreativeFilter(type) && type !== "lowshelf" && type !== "highshelf"; }
export const minCutoff = parameterRegistry.cutoff.min;
export const maxCutoff = parameterRegistry.cutoff.max;
export const maxResonance = parameterRegistry.resonance.max;

export type FilterSettings = {
  type: typeof filterTypes[number];
  cutoff: number;
  resonance: number;
  gainDb?: number;
  outputGainDb?: number;
  comb?: CombSettings;
  formant?: FormantSettings;
  draw?: DrawSettings;
  bypass: boolean;
};

export const defaultFilter: FilterSettings = { type: "lowpass", cutoff: 1_200, resonance: 0.7, bypass: false };

export const delayDivisions = [
  { beats: 0.25, label: "1/16" }, { beats: 0.5, label: "1/8" }, { beats: 0.75, label: "Dotted 1/8" },
  { beats: 1, label: "1/4" }, { beats: 2, label: "1/2" },
] as const;
export const maxDelayFeedback = parameterRegistry.feedback.max;
export type DelaySettings = {
  type: "delay";
  beats: typeof delayDivisions[number]["beats"];
  feedback: number;
  mix: number;
  outputGainDb?: number;
  bypass: boolean;
};
export const defaultDelay: DelaySettings = { type: "delay", beats: 0.5, feedback: 35, mix: 30, bypass: false };
export const minDuckerRelease = parameterRegistry.release.min;
export const maxDuckerRelease = parameterRegistry.release.max;
export const duckerModes = ["sidechain", "rhythm"] as const;
export const duckerDivisions = [
  { beats: 0.25, label: "1/16" }, { beats: 0.5, label: "1/8" }, { beats: 1, label: "1/4" },
  { beats: 2, label: "1/2" }, { beats: 4, label: "1 bar" },
] as const;
export const duckerShapes = ["pump", "gate", "swell"] as const;
export type DuckerSettings = { type: "ducker"; amount: number; releaseMs: number; outputGainDb?: number; bypass: boolean;
  // Rhythm mode (format 67): internal tempo-synced ducking, no key source.
  mode?: typeof duckerModes[number]; rhythmBeats?: typeof duckerDivisions[number]["beats"];
  rhythmShape?: typeof duckerShapes[number] };
export const defaultDucker: DuckerSettings = { type: "ducker", amount: 70, releaseMs: 180, bypass: false };
export function duckerUsesRhythm(settings: DuckerSettings) {
  return settings.mode === "rhythm" || settings.rhythmBeats !== undefined || settings.rhythmShape !== undefined;
}
export type EffectSettings = FilterSettings | DelaySettings | ReverbSettings | DuckerSettings | DynamicsSettings | EqSettings | ResonatorSettings | TapeSettings | SynthSettings | ShufflerSettings | GranulatorSettings | MultitapSettings | BitcrushSettings | NoisifySettings | NoteEchoSettings | NoteFxSettings | VocoderSettings | SpectralSettings | WavefolderSettings | RepeaterSettings | FreqShiftSettings | GranularDelaySettings | CrossSynthSettings | PhysicalSettings | BusSettings;

export function effectParameterTarget({ type }: EffectSettings): ParameterTarget {
  return type === "delay" || type === "reverb" || type === "ducker"
    || type === "distortion" || type === "compressor" || type === "limiter" || type === "eq" || type === "resonator" || type === "tape" || type === "synth" || type === "shuffler" || type === "granulator" || type === "multitap" || type === "bitcrush" || type === "noisify" || type === "noteEcho" || type === "noteFx" || type === "vocoder" || type === "spectral" || type === "wavefolder" || type === "repeater" || type === "freqShift" || type === "granularDelay" || type === "crossSynth" || type === "physical" || type === "bus" ? type : "filter";
}

// Expanded modulation (format 44): new parameters, dynamics/modulator
// targets, mix on filter/distortion, or several modulators on one knob.
export function usesExpandedModulation(routing: RoutingGraph | undefined) {
  if (!routing?.modulations?.length) return false;
  const modulatorIds = new Set(routing.modulators?.map(({ id }) => id));
  const dynamicsIds = new Set([...(routing.dynamics ?? []), ...(routing.eqs ?? []), ...(routing.resonators ?? []), ...(routing.tapes ?? []), ...(routing.synths ?? []), ...(routing.shufflers ?? []), ...(routing.granulators ?? []), ...(routing.multitaps ?? []), ...(routing.bitcrushes ?? []), ...(routing.noisifies ?? []), ...(routing.noteEchoes ?? []), ...(routing.noteFxs ?? []), ...(routing.vocoders ?? []), ...(routing.spectrals ?? []), ...(routing.wavefolders ?? []), ...(routing.repeaters ?? []), ...(routing.freqShifters ?? []), ...(routing.granularDelays ?? []), ...(routing.crossSynths ?? []), ...(routing.physicals ?? []), ...(routing.buses ?? [])].map(({ id }) => id));
  const filterIds = new Set(routing.filters.map(({ id }) => id));
  const seenTargets = new Set<string>();
  for (const link of routing.modulations) {
    if (expandedParameters.has(link.parameter) || modulatorIds.has(link.targetId) || dynamicsIds.has(link.targetId)
      || (link.parameter === "mix" && filterIds.has(link.targetId))) return true;
    const key = modulationTargetKey(link);
    if (seenTargets.has(key)) return true;
    seenTargets.add(key);
  }
  return false;
}

export function delaySeconds(beats: DelaySettings["beats"], bpm: number) {
  return beats * 60 / bpm;
}
export const maxDelaySeconds = delaySeconds(2, minBpm);

export type StoredEffect<T extends EffectSettings = EffectSettings> = CardPresentation & {
  id: string;
  name: string;
  position: { x: number; y: number };
  settings: T;
};
export type StoredFilter = StoredEffect<FilterSettings>;
// Legacy Recorder deck (retired 0.232.0): parsed only so old projects
// can migrate their tape tracks to sound cards; never created or
// rendered as a card again.
export type StoredRecorder = CardPresentation & {
  id: string;
  name: string;
  position: { x: number; y: number };
  settings: RecorderSettings;
};
export type StoredDelay = StoredEffect<DelaySettings>;
export type StoredReverb = StoredEffect<ReverbSettings>;
export type StoredDucker = StoredEffect<DuckerSettings>;

// filterId is the destination field in the portable archive for every effect type.
export type AudioRoute = { soundId: string; filterId: string };
export type ControlRoute = { sourceId: string; targetId: string };
// Note wires link playable cards (instruments / drum racks / Synth /
// Resonator / NoteEcho): playing the source plays every reachable
// target with the same notes.
export type NoteLink = { sourceId: string; targetId: string };
// Playback event wires: when the source loop wraps (loop), crosses
// its region halfway point (halfway) or a user marker (marker, phase
// 0..1), or its level crosses a threshold (level), the target card
// does the action — optionally only every Nth loop (every).
// Playable targets play/stop/toggle/randomize; Chains also advance
// to their next segment; effect/modulator targets toggle bypass or
// randomize.
export const eventTriggers = ["loop", "halfway", "marker", "level"] as const;
export const eventActions = ["play", "stop", "toggle", "bypass", "randomize", "advance"] as const;
export type EventLink = {
  sourceId: string;
  targetId: string;
  trigger: typeof eventTriggers[number];
  action: typeof eventActions[number];
  /** Marker phase 0..1 (trigger "marker"). */
  marker?: number;
  /** Fire only every Nth loop (2..16); absent = every loop. */
  every?: number;
  /** Level threshold 0..1 RMS (trigger "level"). */
  threshold?: number;
};
export function eventLinkKey(link: EventLink) {
  return JSON.stringify([link.sourceId, link.targetId, link.trigger, link.action,
    link.marker ?? null, link.every ?? null, link.threshold ?? null]);
}
/** True when the link uses event-wires v2 fields (format 91). */
export function eventLinkIsV2(link: EventLink) {
  return link.trigger === "marker" || link.trigger === "level" || link.action === "advance"
    || link.marker !== undefined || link.every !== undefined || link.threshold !== undefined;
}
export function eventTriggerLabel(link: Pick<EventLink, "trigger" | "marker" | "every" | "threshold">) {
  const base = link.trigger === "loop" ? "loop end"
    : link.trigger === "halfway" ? "halfway"
    : link.trigger === "marker" ? `marker ${Math.round((link.marker ?? 0.25) * 100)}%`
    : `level > ${Math.round((link.threshold ?? 0.5) * 100)}%`;
  return link.every && link.every > 1 ? `${base}, every ${link.every} loops` : base;
}
export function normalizeEventLink(link: EventLink): EventLink {
  return {
    sourceId: link.sourceId, targetId: link.targetId,
    trigger: link.trigger, action: link.action,
    ...(link.trigger === "marker" && { marker: Math.max(0.01, Math.min(0.99, link.marker ?? 0.25)) }),
    ...(link.every !== undefined && link.every > 1
      && { every: Math.max(2, Math.min(16, Math.round(link.every))) }),
    ...(link.trigger === "level"
      && { threshold: Math.max(0.02, Math.min(0.98, link.threshold ?? 0.5)) }),
  };
}
export type RoutingGraph = {
  filters: StoredFilter[];
  delays?: StoredDelay[];
  reverbs?: StoredReverb[];
  duckers?: StoredDucker[];
  dynamics?: StoredEffect<DynamicsSettings>[];
  eqs?: StoredEffect<EqSettings>[];
  resonators?: StoredEffect<ResonatorSettings>[];
  tapes?: StoredEffect<TapeSettings>[];
  recorders?: StoredRecorder[];
  synths?: StoredEffect<SynthSettings>[];
  shufflers?: StoredEffect<ShufflerSettings>[];
  granulators?: StoredEffect<GranulatorSettings>[];
  multitaps?: StoredEffect<MultitapSettings>[];
  bitcrushes?: StoredEffect<BitcrushSettings>[];
  noisifies?: StoredEffect<NoisifySettings>[];
  noteEchoes?: StoredEffect<NoteEchoSettings>[];
  noteFxs?: StoredEffect<NoteFxSettings>[];
  vocoders?: StoredEffect<VocoderSettings>[];
  spectrals?: StoredEffect<SpectralSettings>[];
  wavefolders?: StoredEffect<WavefolderSettings>[];
  repeaters?: StoredEffect<RepeaterSettings>[];
  freqShifters?: StoredEffect<FreqShiftSettings>[];
  granularDelays?: StoredEffect<GranularDelaySettings>[];
  crossSynths?: StoredEffect<CrossSynthSettings>[];
  physicals?: StoredEffect<PhysicalSettings>[];
  buses?: StoredEffect<BusSettings>[];
  midiCcBindings?: MidiCcBinding[];
  routes: AudioRoute[];
  // Sources that also send to Master alongside their effect routes.
  // Absent/empty keeps the legacy rule: Master only when unrouted.
  masterSends?: string[];
  controls?: ControlRoute[];
  noteLinks?: NoteLink[];
  eventLinks?: EventLink[];
  modulators?: StoredModulator[];
  modulations?: ModulationRoute[];
  /** Bypassed wires, "kind:sourceId->targetId" (format 98). Routes
   * stay in the graph; active consumers filter these out. */
  bypassedWires?: string[];
};

export const wireBypassKey = (kind: string, sourceId: string, targetId: string) =>
  `${kind}:${sourceId}->${targetId}`;
export function routingEffects(routing: RoutingGraph | undefined): StoredEffect[] {
  return routing ? [...routing.filters, ...(routing.delays ?? []), ...(routing.reverbs ?? []), ...(routing.duckers ?? []), ...(routing.dynamics ?? []), ...(routing.eqs ?? []), ...(routing.resonators ?? []), ...(routing.tapes ?? []), ...(routing.synths ?? []), ...(routing.shufflers ?? []), ...(routing.granulators ?? []), ...(routing.multitaps ?? []), ...(routing.bitcrushes ?? []), ...(routing.noisifies ?? []), ...(routing.noteEchoes ?? []), ...(routing.noteFxs ?? []), ...(routing.vocoders ?? []), ...(routing.spectrals ?? []), ...(routing.wavefolders ?? []), ...(routing.repeaters ?? []), ...(routing.freqShifters ?? []), ...(routing.granularDelays ?? []), ...(routing.crossSynths ?? []), ...(routing.physicals ?? []), ...(routing.buses ?? [])] : [];
}

type SignalOutputs = ReadonlyMap<string, ReadonlySet<string>>;

export function signalOutputs(routing: RoutingGraph | undefined): SignalOutputs {
  const graph = new Map<string, Set<string>>();
  const add = (sourceId: string, targetId: string) => {
    const targets = graph.get(sourceId) ?? new Set<string>();
    targets.add(targetId);
    graph.set(sourceId, targets);
  };
  for (const { soundId, filterId } of routing?.routes ?? []) add(soundId, filterId);
  for (const { sourceId, targetId } of routing?.controls ?? []) add(sourceId, targetId);
  return graph;
}

export function canConnectSignal(outputs: SignalOutputs, sourceId: string, targetId: string) {
  const visited = new Set<string>();
  const pending = [targetId];
  while (pending.length) {
    const id = pending.pop()!;
    if (id === sourceId) return false;
    if (visited.has(id)) continue;
    visited.add(id);
    for (const next of outputs.get(id) ?? []) pending.push(next);
  }
  return true;
}

export const feedbackRouteGain = 0.85;
export function routeKey(soundId: string, filterId: string) { return JSON.stringify([soundId, filterId]); }

// Routes that close a cycle (self-routes included). The mixer puts
// capped, soft-clipped, DC-blocked, 1 ms-delayed protection in these.
export function feedbackRoutes(routes: readonly AudioRoute[]): ReadonlySet<string> {
  const outputs = new Map<string, string[]>();
  for (const { soundId, filterId } of routes) outputs.set(soundId, [...(outputs.get(soundId) ?? []), filterId]);
  const reaches = (from: string, goal: string) => {
    const seen = new Set<string>(); const pending = [from];
    while (pending.length) {
      const id = pending.pop()!;
      if (id === goal) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      pending.push(...(outputs.get(id) ?? []));
    }
    return false;
  };
  return new Set(routes.filter(({ soundId, filterId }) => reaches(filterId, soundId))
    .map(({ soundId, filterId }) => routeKey(soundId, filterId)));
}

// Every card reachable from sourceId through note wires, in link order.
// The visited set starts at the source, so cycles (A->B->A) and self
// links forward each note once and never retrigger the source.
export function noteLinkTargets(links: readonly NoteLink[] | undefined, sourceId: string): string[] {
  const outputs = new Map<string, string[]>();
  for (const { sourceId: from, targetId } of links ?? []) {
    outputs.set(from, [...(outputs.get(from) ?? []), targetId]);
  }
  const visited = new Set([sourceId]);
  const reached: string[] = [];
  const pending = [...(outputs.get(sourceId) ?? [])];
  while (pending.length) {
    const id = pending.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    reached.push(id);
    pending.push(...(outputs.get(id) ?? []));
  }
  return reached;
}

export function usesMultiRouting(routing: RoutingGraph | undefined) {
  if (!routing) return false;
  if (routing.masterSends?.length) return true;
  const perSource = new Map<string, number>();
  for (const { soundId } of routing.routes) {
    const count = (perSource.get(soundId) ?? 0) + 1;
    if (count > 1) return true;
    perSource.set(soundId, count);
  }
  return feedbackRoutes(routing.routes).size > 0;
}

function hasSignalCycle(outputs: SignalOutputs) {
  const inbound = new Map<string, number>();
  for (const [source, targets] of outputs) {
    if (!inbound.has(source)) inbound.set(source, 0);
    for (const target of targets) inbound.set(target, (inbound.get(target) ?? 0) + 1);
  }
  const pending = [...inbound].flatMap(([id, count]) => count === 0 ? [id] : []);
  let processed = 0;
  while (pending.length) {
    const id = pending.pop()!;
    processed++;
    for (const target of outputs.get(id) ?? []) {
      const remaining = inbound.get(target)! - 1;
      inbound.set(target, remaining);
      if (remaining === 0) pending.push(target);
    }
  }
  return processed !== inbound.size;
}

function isFilterSettings(value: unknown): value is FilterSettings {
  if (!value || typeof value !== "object") return false;
  const { type, cutoff, resonance, bypass, gainDb, outputGainDb, comb, formant, draw } = value as Partial<FilterSettings>;
  return type !== undefined && filterTypes.includes(type)
    && typeof cutoff === "number" && cutoff >= minCutoff && cutoff <= maxCutoff
    && typeof resonance === "number" && resonance >= 0.1 && resonance <= maxResonance
    && (gainDb === undefined || (typeof gainDb === "number" && Number.isFinite(gainDb) && Math.abs(gainDb) <= maxFilterGain))
    && validEffectGainDb(outputGainDb)
    && (comb === undefined || validComb(comb)) && (formant === undefined || validFormant(formant)) && (draw === undefined || validDraw(draw))
    && typeof bypass === "boolean";
}

function isDelaySettings(value: unknown): value is DelaySettings {
  if (!value || typeof value !== "object") return false;
  const { type, beats, feedback, mix, outputGainDb, bypass } = value as Partial<DelaySettings>;
  return type === "delay" && delayDivisions.some((division) => division.beats === beats)
    && typeof feedback === "number" && feedback >= 0 && feedback <= maxDelayFeedback
    && typeof mix === "number" && mix >= 0 && mix <= 100 && validEffectGainDb(outputGainDb) && typeof bypass === "boolean";
}

function isDuckerSettings(value: unknown): value is DuckerSettings {
  if (!value || typeof value !== "object") return false;
  const { type, amount, releaseMs, outputGainDb, bypass, mode, rhythmBeats, rhythmShape } = value as Partial<DuckerSettings>;
  return type === "ducker" && typeof amount === "number" && amount >= 0 && amount <= 100
    && typeof releaseMs === "number" && releaseMs >= minDuckerRelease && releaseMs <= maxDuckerRelease && validEffectGainDb(outputGainDb) && typeof bypass === "boolean"
    && (mode === undefined || duckerModes.includes(mode))
    && (rhythmBeats === undefined || duckerDivisions.some((division) => division.beats === rhythmBeats))
    && (rhythmShape === undefined || duckerShapes.includes(rhythmShape));
}

function isStoredEffect<T extends EffectSettings | RecorderSettings>(value: unknown, validate: (settings: unknown) => settings is T): value is StoredEffect<Extract<T, EffectSettings>> | StoredRecorder {
  if (!value || typeof value !== "object") return false;
  const { id, name, position, settings, color, bookmarks, deviceParentId } = value as Partial<StoredRecorder>;
  return typeof id === "string" && id.length > 0 && typeof name === "string" && name.trim().length > 0
    && (color === undefined || isCardColor(color)) && (bookmarks === undefined || validBookmarks(bookmarks))
    && (deviceParentId === undefined || (typeof deviceParentId === "string" && deviceParentId.length > 0))
    && !!position && Number.isFinite(position.x) && Number.isFinite(position.y) && validate(settings);
}

// Cards may fan out to several effects (and back into themselves);
// duplicate routes are rejected and feedback routes are protected in
// the mixer. allowMultiRouting=false restores the legacy single-output,
// acyclic rules for older project formats.
export function validateRouting(value: unknown, soundIds: Set<string>, cardIds = soundIds, allowEffectRoutes = true, allowDelays = true,
  allowReverbs = true, allowControls = true, allowModulation = true, allowDynamics = true, allowMultiRouting = true, allowExpandedModulation = true,
  allowNoteLinks = true, playableIds: ReadonlySet<string> = soundIds, allowEq = true, allowResonators = true, allowTapes = true, allowRecorders = true, allowSynths = true, allowShufflers = true, allowGranulators = true, allowBespoke = true, allowPerformance = true, allowNoteFxVocoder = true, allowPlayheadModulation = true, allowEventEnvelope = true, allowExperimental = true, allowCrossPhysical = true, allowBus = true,
  extraParameterTargets?: ReadonlyMap<string, ParameterTarget>): RoutingGraph {
  if (!value || typeof value !== "object") throw new Error("This project has no valid audio routing.");
  const { filters, delays, reverbs, duckers, dynamics, eqs, resonators, tapes, recorders, synths, shufflers, granulators, multitaps, bitcrushes, noisifies, noteEchoes, noteFxs, vocoders, spectrals, wavefolders, repeaters, freqShifters, granularDelays, crossSynths, physicals, buses, midiCcBindings, routes, masterSends, controls, noteLinks, eventLinks, modulators, modulations, bypassedWires } = value as Partial<RoutingGraph>;
  if (!Array.isArray(filters) || !filters.every((filter) => isStoredEffect(filter, isFilterSettings)) || !Array.isArray(routes)
    || (delays !== undefined && (!allowDelays || !Array.isArray(delays) || !delays.every((delay) => isStoredEffect(delay, isDelaySettings))))
    || (reverbs !== undefined && (!allowReverbs || !Array.isArray(reverbs) || !reverbs.every((reverb) => isStoredEffect(reverb, isReverbSettings))))
    || (duckers !== undefined && (!allowControls || !Array.isArray(duckers) || !duckers.every((ducker) => isStoredEffect(ducker, isDuckerSettings))))
    || (dynamics !== undefined && (!allowDynamics || !Array.isArray(dynamics) || !dynamics.every(effect => isStoredEffect(effect, isDynamicsSettings))))
    || (eqs !== undefined && (!allowEq || !Array.isArray(eqs) || !eqs.every(effect => isStoredEffect(effect, isEqSettings))))
    || (resonators !== undefined && (!allowResonators || !Array.isArray(resonators) || !resonators.every(effect => isStoredEffect(effect, isResonatorSettings))))
    || (tapes !== undefined && (!allowTapes || !Array.isArray(tapes) || !tapes.every(effect => isStoredEffect(effect, isTapeSettings))))
    || (recorders !== undefined && (!allowRecorders || !Array.isArray(recorders) || !recorders.every(effect => isStoredEffect(effect, isRecorderSettings))))
    || (synths !== undefined && (!allowSynths || !Array.isArray(synths) || !synths.every(effect => isStoredEffect(effect, isSynthSettings))))
    || (shufflers !== undefined && (!allowShufflers || !Array.isArray(shufflers) || !shufflers.every(effect => isStoredEffect(effect, isShufflerSettings))))
    || (granulators !== undefined && (!allowGranulators || !Array.isArray(granulators) || !granulators.every(effect => isStoredEffect(effect, isGranulatorSettings))))
    || (multitaps !== undefined && (!allowBespoke || !Array.isArray(multitaps) || !multitaps.every(effect => isStoredEffect(effect, isMultitapSettings))))
    || (bitcrushes !== undefined && (!allowBespoke || !Array.isArray(bitcrushes) || !bitcrushes.every(effect => isStoredEffect(effect, isBitcrushSettings))))
    || (noisifies !== undefined && (!allowBespoke || !Array.isArray(noisifies) || !noisifies.every(effect => isStoredEffect(effect, isNoisifySettings))))
    || (noteEchoes !== undefined && (!allowPerformance || !Array.isArray(noteEchoes) || !noteEchoes.every(effect => isStoredEffect(effect, isNoteEchoSettings))))
    || (noteFxs !== undefined && (!allowNoteFxVocoder || !Array.isArray(noteFxs) || !noteFxs.every(effect => isStoredEffect(effect, isNoteFxSettings))))
    || (vocoders !== undefined && (!allowNoteFxVocoder || !Array.isArray(vocoders) || !vocoders.every(effect => isStoredEffect(effect, isVocoderSettings))))
    || (spectrals !== undefined && (!allowExperimental || !Array.isArray(spectrals) || !spectrals.every(effect => isStoredEffect(effect, isSpectralSettings))))
    || (wavefolders !== undefined && (!allowExperimental || !Array.isArray(wavefolders) || !wavefolders.every(effect => isStoredEffect(effect, isWavefolderSettings))))
    || (repeaters !== undefined && (!allowExperimental || !Array.isArray(repeaters) || !repeaters.every(effect => isStoredEffect(effect, isRepeaterSettings))))
    || (freqShifters !== undefined && (!allowExperimental || !Array.isArray(freqShifters) || !freqShifters.every(effect => isStoredEffect(effect, isFreqShiftSettings))))
    || (granularDelays !== undefined && (!allowExperimental || !Array.isArray(granularDelays) || !granularDelays.every(effect => isStoredEffect(effect, isGranularDelaySettings))))
    || (crossSynths !== undefined && (!allowCrossPhysical || !Array.isArray(crossSynths) || !crossSynths.every(effect => isStoredEffect(effect, isCrossSynthSettings))))
    || (physicals !== undefined && (!allowCrossPhysical || !Array.isArray(physicals) || !physicals.every(effect => isStoredEffect(effect, isPhysicalSettings))))
    || (buses !== undefined && (!allowBus || !Array.isArray(buses) || !buses.every(effect => isStoredEffect(effect, isBusSettings))))
    || (midiCcBindings !== undefined && (!allowPerformance || !Array.isArray(midiCcBindings) || !midiCcBindings.every(isMidiCcBinding)))
    || (controls !== undefined && (!allowControls || !Array.isArray(controls)))
    || (noteLinks !== undefined && (!allowNoteLinks || !Array.isArray(noteLinks)))
    || (eventLinks !== undefined && !Array.isArray(eventLinks))
    || (modulators !== undefined && (!allowModulation || !Array.isArray(modulators) || !modulators.every(isStoredModulator)))
    || (masterSends !== undefined && (!allowMultiRouting || !Array.isArray(masterSends)
      || !masterSends.every((id) => typeof id === "string" && id.length > 0)))
    || (bypassedWires !== undefined && (!Array.isArray(bypassedWires)
      || !bypassedWires.every((key) => typeof key === "string" && /^(audio|control|note|event|modulation):.+->.+$/.test(key))))
    || (modulations !== undefined && (!allowModulation || !Array.isArray(modulations)))) {
    throw new Error("This project has invalid effect settings or audio routing.");
  }

  const effectIds = new Set<string>();
  const routing = { filters, ...(delays?.length && { delays }), ...(reverbs?.length && { reverbs }), ...(duckers?.length && { duckers }),
    ...(dynamics?.length && { dynamics }), ...(eqs?.length && { eqs }), ...(resonators?.length && { resonators }), ...(tapes?.length && { tapes }), ...(recorders?.length && { recorders }), ...(synths?.length && { synths }), ...(shufflers?.length && { shufflers }), ...(granulators?.length && { granulators }), ...(multitaps?.length && { multitaps }), ...(bitcrushes?.length && { bitcrushes }), ...(noisifies?.length && { noisifies }), ...(noteEchoes?.length && { noteEchoes }), ...(noteFxs?.length && { noteFxs }), ...(vocoders?.length && { vocoders }), ...(spectrals?.length && { spectrals }), ...(wavefolders?.length && { wavefolders }), ...(repeaters?.length && { repeaters }), ...(freqShifters?.length && { freqShifters }), ...(granularDelays?.length && { granularDelays }), ...(crossSynths?.length && { crossSynths }), ...(physicals?.length && { physicals }), ...(buses?.length && { buses }), ...(midiCcBindings?.length && { midiCcBindings }),
    routes, ...(masterSends?.length && { masterSends }), ...(controls?.length && { controls }), ...(noteLinks?.length && { noteLinks }), ...(eventLinks?.length && { eventLinks }),
    ...(modulators?.length && { modulators }), ...(modulations?.length && { modulations }),
    ...(bypassedWires?.length && { bypassedWires: [...new Set(bypassedWires)] }) };
  const parameterTargets = new Map<string, ParameterTarget>([...soundIds].map((id) => [id, "sound"]));
  // Morph XY and Device macros are modulation/CC targets too (format 92).
  for (const [id, target] of extraParameterTargets ?? []) parameterTargets.set(id, target);
  for (const effect of routingEffects(routing)) {
    if (effectIds.has(effect.id) || cardIds.has(effect.id)) throw new Error("This project contains duplicate card IDs.");
    effectIds.add(effect.id);
    parameterTargets.set(effect.id, effectParameterTarget(effect.settings));
  }
  // Legacy Recorder decks validate like effects here; the load-time
  // migration converts them to sound cards before anything renders.
  for (const deck of recorders ?? []) {
    if (effectIds.has(deck.id) || cardIds.has(deck.id)) throw new Error("This project contains duplicate card IDs.");
    effectIds.add(deck.id);
    parameterTargets.set(deck.id, "recorder");
  }

  const seenRoutes = new Set<string>();
  const outputs = new Map<string, string>();
  for (const entry of routes) {
    if (!entry || typeof entry !== "object") throw new Error("This project has an invalid audio connection.");
    const { soundId, filterId } = entry;
    if ((!soundIds.has(soundId) && !(allowEffectRoutes && effectIds.has(soundId)))
      || !effectIds.has(filterId) || seenRoutes.has(routeKey(soundId, filterId))
      || (!allowMultiRouting && outputs.has(soundId))) {
      throw new Error("This project has an invalid audio connection.");
    }
    seenRoutes.add(routeKey(soundId, filterId));
    outputs.set(soundId, filterId);
  }
  if (masterSends && (new Set(masterSends).size !== masterSends.length
    || masterSends.some((id) => !soundIds.has(id) && !effectIds.has(id)))) {
    throw new Error("This project has an invalid audio connection.");
  }
  const notePlayableIds = new Set([...playableIds, ...(noteEchoes ?? []).map(({ id }) => id), ...(noteFxs ?? []).map(({ id }) => id),
    ...(synths ?? []).map(({ id }) => id), ...(resonators ?? []).map(({ id }) => id)]);
  const seenNoteLinks = new Set<string>();
  for (const entry of noteLinks ?? []) {
    if (!entry || typeof entry !== "object" || !notePlayableIds.has(entry.sourceId) || !notePlayableIds.has(entry.targetId)
      || entry.sourceId === entry.targetId || seenNoteLinks.has(routeKey(entry.sourceId, entry.targetId))) {
      throw new Error("This project has an invalid note connection.");
    }
    seenNoteLinks.add(routeKey(entry.sourceId, entry.targetId));
  }
  const duckerIds = new Set(duckers?.map(({ id }) => id));
  const vocoderIds = new Set(vocoders?.map(({ id }) => id));
  const crossSynthIds = new Set(crossSynths?.map(({ id }) => id));
  const envelopeIds = new Set((modulators ?? [])
    .filter(({ settings }) => settings.type === "envelope").map(({ id }) => id));
  if (!allowEventEnvelope && envelopeIds.size) {
    throw new Error("Envelope followers require project format 84.");
  }
  const keyed = new Set<string>();
  for (const entry of controls ?? []) {
    if (!entry || typeof entry !== "object" || (!soundIds.has(entry.sourceId) && !effectIds.has(entry.sourceId))
      || (!duckerIds.has(entry.targetId) && !vocoderIds.has(entry.targetId) && !crossSynthIds.has(entry.targetId) && !envelopeIds.has(entry.targetId)) || keyed.has(entry.targetId)) {
      throw new Error("This project has an invalid control connection.");
    }
    keyed.add(entry.targetId);
  }
  if (!allowEventEnvelope && eventLinks?.length) {
    throw new Error("Event wires require project format 84.");
  }
  const seenEventLinks = new Set<string>();
  for (const entry of eventLinks ?? []) {
    if (!entry || typeof entry !== "object" || !soundIds.has(entry.sourceId)
      || (!cardIds.has(entry.targetId) && !effectIds.has(entry.targetId)
        && !(modulators ?? []).some(({ id }) => id === entry.targetId))
      || !eventTriggers.includes(entry.trigger) || !eventActions.includes(entry.action)
      || (entry.marker !== undefined && !(typeof entry.marker === "number" && entry.marker > 0 && entry.marker < 1))
      || (entry.every !== undefined && !(Number.isInteger(entry.every) && entry.every >= 2 && entry.every <= 16))
      || (entry.threshold !== undefined && !(typeof entry.threshold === "number" && entry.threshold > 0 && entry.threshold < 1))
      || seenEventLinks.has(eventLinkKey(entry))) {
      throw new Error("This project has an invalid event connection.");
    }
    seenEventLinks.add(eventLinkKey(entry));
  }
  const seenCc = new Set<string>();
  for (const binding of midiCcBindings ?? []) {
    const key = `${binding.channel}:${binding.number}`;
    if (seenCc.has(key) || (!soundIds.has(binding.targetId) && !effectIds.has(binding.targetId)
      && !extraParameterTargets?.has(binding.targetId)
      && !(modulators ?? []).some(({ id }) => id === binding.targetId))) {
      throw new Error("This project has an invalid MIDI CC binding.");
    }
    seenCc.add(key);
  }
  if (!allowMultiRouting && hasSignalCycle(signalOutputs(routing))) throw new Error("This project contains an audio routing cycle.");

  const modulatorIds = new Set<string>();
  for (const { id } of modulators ?? []) {
    if (cardIds.has(id) || effectIds.has(id) || modulatorIds.has(id)) throw new Error("This project contains duplicate card IDs.");
    modulatorIds.add(id);
  }
  for (const modulator of modulators ?? []) {
    if (modulator.settings.type === "lfo") parameterTargets.set(modulator.id, "modulator");
  }
  const mapped = new Set<string>();
  const mappedTargets = new Set<string>();
  for (const link of modulations ?? []) {
    if (!link || typeof link !== "object"
      || !(modulatorIds.has(link.sourceId) || (allowPlayheadModulation && soundIds.has(link.sourceId)))
      || !acceptsModulation(parameterTargets.get(link.targetId), link.parameter) || !validModulationAmount(link)
      || (!allowExpandedModulation && (expandedParameters.has(link.parameter)
        || parameterTargets.get(link.targetId) === "modulator"
        || ["distortion", "compressor", "limiter", "eq", "resonator", "tape", "recorder", "synth", "shuffler", "granulator", "multitap", "bitcrush", "noisify", "noteEcho", "noteFx", "vocoder", "spectral", "wavefolder", "repeater", "freqShift", "granularDelay", "crossSynth", "physical"].includes(parameterTargets.get(link.targetId) ?? "")
        || (link.parameter === "mix" && parameterTargets.get(link.targetId) !== "delay"
          && parameterTargets.get(link.targetId) !== "reverb")))) {
      throw new Error("This project has an incompatible modulation connection.");
    }
    const key = modulationRouteKey(link);
    if (mapped.has(key)) throw new Error("This project maps a parameter more than once.");
    mapped.add(key);
    const targetKey = modulationTargetKey(link);
    if (!allowExpandedModulation && mappedTargets.has(targetKey)) {
      throw new Error("This project maps a parameter more than once.");
    }
    mappedTargets.add(targetKey);
  }
  return routing;
}
