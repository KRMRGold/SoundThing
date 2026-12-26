import { parameterTarget } from "../cardParameters";
import type { SoundThingNode } from "../cardTypes";
import { normalizeStoredSoundThing, type StoredSoundThing, type WorkspaceSnapshot } from "./workspace";
import { normalizeSampleFades } from "../audio/playback";
import { normalizeCreationState } from "../audio/creationState";
import { defaultBpm } from "../audio/tempo";
import { defaultMasterLimiter } from "../audio/dynamics";
import { defaultMasterEq } from "../audio/eq";
import { eventActions, eventLinkKey, eventTriggers, normalizeEventLink, type EventLink, type RoutingGraph } from "../audio/routing";
import { acceptsModulation, type ModulationRoute, type StoredModulator } from "../audio/modulation";

export function canvasRouting(nodes: SoundThingNode[]): RoutingGraph | undefined {
  const filters: RoutingGraph["filters"] = [];
  const delays: NonNullable<RoutingGraph["delays"]> = [];
  const reverbs: NonNullable<RoutingGraph["reverbs"]> = [];
  const duckers: NonNullable<RoutingGraph["duckers"]> = [];
  const dynamics: NonNullable<RoutingGraph["dynamics"]> = [];
  const eqs: NonNullable<RoutingGraph["eqs"]> = [];
  const resonators: NonNullable<RoutingGraph["resonators"]> = [];
  const tapes: NonNullable<RoutingGraph["tapes"]> = [];
  const synths: NonNullable<RoutingGraph["synths"]> = [];
  const shufflers: NonNullable<RoutingGraph["shufflers"]> = [];
  const granulators: NonNullable<RoutingGraph["granulators"]> = [];
  const multitaps: NonNullable<RoutingGraph["multitaps"]> = [];
  const bitcrushes: NonNullable<RoutingGraph["bitcrushes"]> = [];
  const noisifies: NonNullable<RoutingGraph["noisifies"]> = [];
  const noteEchoes: NonNullable<RoutingGraph["noteEchoes"]> = [];
  const noteFxs: NonNullable<RoutingGraph["noteFxs"]> = [];
  const vocoders: NonNullable<RoutingGraph["vocoders"]> = [];
  const spectrals: NonNullable<RoutingGraph["spectrals"]> = [];
  const wavefolders: NonNullable<RoutingGraph["wavefolders"]> = [];
  const repeaters: NonNullable<RoutingGraph["repeaters"]> = [];
  const freqShifters: NonNullable<RoutingGraph["freqShifters"]> = [];
  const granularDelays: NonNullable<RoutingGraph["granularDelays"]> = [];
  const crossSynths: NonNullable<RoutingGraph["crossSynths"]> = [];
  const physicals: NonNullable<RoutingGraph["physicals"]> = [];
  const buses: NonNullable<RoutingGraph["buses"]> = [];
  const liveInputs: NonNullable<RoutingGraph["liveInputs"]> = [];
  const utilityFxs: NonNullable<RoutingGraph["utilityFxs"]> = [];
  const controlLinks: NonNullable<RoutingGraph["controls"]> = [];
  const modulators: StoredModulator[] = [];
  const modulationLinks: ModulationRoute[] = [];
  const targets = new Map(nodes.map(({ id, data }) => [id, parameterTarget(data)]));
  const effectIds = new Set<string>();
  const audioEffectIds = new Set<string>();
  for (const { id, position, data } of nodes) {
    if (data.modulator) {
      modulators.push({ id, name: data.sourceName, position, settings: data.modulator, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
      if (data.modulator.type === "envelope" && data.controlSourceId) {
        controlLinks.push({ sourceId: data.controlSourceId, targetId: id });
      }
    }
    // Modulator cards and sound cards (playhead phase) both source links.
    if (data.modulator || (data.sourceId && !data.rack)) {
      for (const target of data.modulationTargets ?? []) {
        if (acceptsModulation(targets.get(target.targetId), target.parameter)) modulationLinks.push({ ...target, sourceId: id });
      }
    }
    if (!data.effect) continue;
    effectIds.add(id);
    if (data.effect.type !== "noteEcho" && data.effect.type !== "noteFx" && data.effect.type !== "liveInput") audioEffectIds.add(id);
    if (data.effect.type === "delay") delays.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "reverb") reverbs.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "ducker") {
      duckers.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
      if (data.controlSourceId) controlLinks.push({ sourceId: data.controlSourceId, targetId: id });
    }
    else if (data.effect.type === "distortion" || data.effect.type === "compressor" || data.effect.type === "limiter") dynamics.push({
      id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }),
    });
    else if (data.effect.type === "eq") eqs.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "resonator") resonators.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "tape") tapes.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "synth") synths.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "shuffler") shufflers.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "granulator") granulators.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "multitap") multitaps.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "bitcrush") bitcrushes.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "noisify") noisifies.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "noteEcho") noteEchoes.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "noteFx") noteFxs.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "vocoder") {
      vocoders.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
      if (data.controlSourceId) controlLinks.push({ sourceId: data.controlSourceId, targetId: id });
    }
    else if (data.effect.type === "spectral") spectrals.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "wavefolder") wavefolders.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "repeater") repeaters.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "freqShift") freqShifters.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "granularDelay") granularDelays.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "crossSynth") {
      crossSynths.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
      if (data.controlSourceId) controlLinks.push({ sourceId: data.controlSourceId, targetId: id });
    }
    else if (data.effect.type === "physical") physicals.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "bus") buses.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else if (data.effect.type === "utilityFx") {
      utilityFxs.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
      if (data.effect.family === "gate" && data.controlSourceId) controlLinks.push({ sourceId: data.controlSourceId, targetId: id });
    }
    else if (data.effect.type === "liveInput") liveInputs.push({ id, name: data.sourceName, position, settings: { ...data.effect, monitor: false }, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
    else filters.push({ id, name: data.sourceName, position, settings: data.effect, ...(data.color && { color: data.color }), ...(data.bookmarks && { bookmarks: data.bookmarks }), ...(data.deviceParentId && { deviceParentId: data.deviceParentId }) });
  }
  const playableIds = new Set(nodes.flatMap(({ id, data }) =>
    ((data.instrument || data.rack) && data.sourceId)
      || data.effect?.type === "noteEcho" || data.effect?.type === "noteFx" || data.effect?.type === "synth"
      || data.effect?.type === "resonator" ? [id] : []));
  const noteLinks = nodes.flatMap(({ id, data }) => playableIds.has(id)
    ? [...new Set(data.noteOutputIds ?? [])].filter((targetId) => playableIds.has(targetId) && targetId !== id)
      .map((targetId) => ({ sourceId: id, targetId }))
    : []);
  const midiCcBindings = nodes.flatMap(({ id, data }) => (data.midiCcBindings ?? [])
    .map((binding) => ({ ...binding, targetId: id })));
  const allIds = new Set(nodes.map(({ id }) => id));
  const eventLinks: EventLink[] = [];
  const seenEventLinks = new Set<string>();
  for (const { id, data } of nodes) {
    if (data.rack || data.sequencer || (!data.sourceId && !data.pattern)) continue;
    for (const entry of data.eventOutputs ?? []) {
      const chainTrigger = entry.trigger === "chainWrap" || entry.trigger === "cueExit"
        || entry.trigger === "finished";
      if (data.pattern !== undefined && !chainTrigger) continue;
      if (!data.pattern && chainTrigger) continue;
      if (!allIds.has(entry.targetId) || !eventTriggers.includes(entry.trigger)
        || !eventActions.includes(entry.action)) continue;
      const link = normalizeEventLink({ sourceId: id, ...entry });
      const key = eventLinkKey(link);
      if (seenEventLinks.has(key)) continue;
      seenEventLinks.add(key);
      eventLinks.push(link);
    }
  }
  if (!effectIds.size && !modulators.length && !noteLinks.length && !midiCcBindings.length && !modulationLinks.length && !eventLinks.length) return undefined;
  const routes = nodes.flatMap(({ id, data }) => (data.sourceId || data.live || (data.effect && data.effect.type !== "noteEcho" && data.effect.type !== "noteFx"))
    ? [...new Set(data.outputEffectIds ?? [])].filter((filterId) => audioEffectIds.has(filterId))
      .map((filterId) => ({ soundId: id, filterId }))
    : []);
  const masterSends = nodes.flatMap(({ id, data }) => (data.sourceId || data.live || (data.effect && data.effect.type !== "noteEcho" && data.effect.type !== "noteFx")) && data.masterOutput
    && (data.outputEffectIds?.some((filterId) => audioEffectIds.has(filterId))) ? [id] : []);
  const sourceIds = new Set(nodes.flatMap(({ id, data }) => data.sourceId || data.effect ? [id] : []));
  const controls = controlLinks.filter(({ sourceId }) => sourceIds.has(sourceId));
  const bypassedWires = nodes.flatMap(({ id, data }) =>
    (data.bypassedWires ?? []).map((entry) => {
      const split = entry.indexOf(":");
      return split > 0 ? `${entry.slice(0, split)}:${id}->${entry.slice(split + 1)}` : entry;
    }));
  return { filters, ...(delays.length && { delays }), ...(reverbs.length && { reverbs }), ...(duckers.length && { duckers }),
    ...(dynamics.length && { dynamics }), ...(eqs.length && { eqs }), ...(resonators.length && { resonators }), ...(tapes.length && { tapes }), ...(synths.length && { synths }), ...(shufflers.length && { shufflers }), ...(granulators.length && { granulators }), ...(multitaps.length && { multitaps }), ...(bitcrushes.length && { bitcrushes }), ...(noisifies.length && { noisifies }), ...(noteEchoes.length && { noteEchoes }), ...(noteFxs.length && { noteFxs }), ...(vocoders.length && { vocoders }), ...(spectrals.length && { spectrals }), ...(wavefolders.length && { wavefolders }), ...(repeaters.length && { repeaters }), ...(freqShifters.length && { freqShifters }), ...(granularDelays.length && { granularDelays }), ...(crossSynths.length && { crossSynths }), ...(physicals.length && { physicals }), ...(buses.length && { buses }), ...(liveInputs.length && { liveInputs }), ...(utilityFxs.length && { utilityFxs }), ...(midiCcBindings.length && { midiCcBindings }),
    routes, ...(masterSends.length && { masterSends }), ...(controls.length && { controls }),
    ...(noteLinks.length && { noteLinks }), ...(eventLinks.length && { eventLinks }),
    ...(modulators.length && { modulators }),
    ...(modulationLinks.length && { modulations: modulationLinks }),
    ...(bypassedWires.length && { bypassedWires }) };
}

export function snapshotKey({ soundThings, masterBpm: bpm, timeSignature, masterLimiter, masterEq, routing, colorGroups, scenes, performWidgets }: Omit<WorkspaceSnapshot, "hasUnsavedChanges">) {
  return JSON.stringify([bpm ?? defaultBpm, timeSignature ?? null, masterLimiter ?? defaultMasterLimiter, masterEq ?? defaultMasterEq, soundThings, routing ?? null, colorGroups ?? null, scenes?.length ? scenes : null, performWidgets?.length ? performWidgets : null]);
}

export function storedSoundThings(nodes: SoundThingNode[]): StoredSoundThing[] {
  return nodes.filter((node) => !node.data.effect && !node.data.modulator).map((node) => ({
    id: node.id,
    sourceId: node.data.sourceId,
    sourceName: node.data.sourceName,
    ...(node.data.color && { color: node.data.color }),
    ...(node.data.bookmarks && { bookmarks: node.data.bookmarks }),
    ...(node.data.deviceParentId && { deviceParentId: node.data.deviceParentId }),
    ...(node.data.device && { mode: "device" as const, device: node.data.device }),
    ...(node.data.pan && { pan: node.data.pan }),
    ...(node.data.width !== undefined && { width: node.data.width }),
    ...(node.data.crossfader && { crossfader: node.data.crossfader }),
    ...(node.data.morph && { morph: node.data.morph }),
    ...(node.data.macroXy && { macroXy: node.data.macroXy }),
    ...(node.data.xyMode && { xyMode: node.data.xyMode }),
    ...(node.data.stretch && { stretch: true }),
    ...(node.data.playheads?.length && { playheads: node.data.playheads }),
    ...(node.data.sectionAutomation && !node.data.rack && { sectionAutomation: node.data.sectionAutomation }),
    ...(node.data.playheadStart !== undefined && !node.data.rack && { playheadStart: node.data.playheadStart }),
    ...(node.data.reversePlayback && !node.data.rack && { reversePlayback: true }),
    ...(node.data.spectralEdits?.length && !node.data.rack && { spectralEdits: node.data.spectralEdits }),
    ...(node.data.samplePitch && !node.data.rack && !node.data.pattern && !node.data.sequencer && { samplePitch: node.data.samplePitch }),
    ...(node.data.muted && { muted: true }),
    ...(node.data.solo && { solo: true }),
    ...(node.data.scenePinned && { scenePinned: true }),
    duration: node.data.duration,
    waveform: node.data.waveform,
    position: node.position,
    playbackRate: node.data.playbackRate,
    volumeDb: node.data.volumeDb,
    loop: node.data.loop,
    sampleStart: node.data.sampleStart,
    sampleEnd: node.data.sampleEnd,
    loopStart: node.data.loopStart,
    loopEnd: node.data.loopEnd,
    ...(node.data.loopCrossfadeMs !== undefined && !node.data.rack && node.data.sourceId
      && { loopCrossfadeMs: node.data.loopCrossfadeMs }),
    ...(node.data.sourceId && !node.data.rack && normalizeSampleFades(node.data)),
    ...(node.data.instrument && node.data.sourceId && !node.data.rack && { mode: "sound" as const, instrument: node.data.instrument }),
    ...(node.data.pattern && { mode: "pattern" as const, pattern: node.data.pattern }),
    ...(node.data.sequencer && { mode: "sequencer" as const, sequencer: node.data.sequencer }),
    ...(node.data.ownSequence && node.data.sourceId && !node.data.rack && !node.data.pattern
      && !node.data.sequencer && !node.data.device && { ownSequence: node.data.ownSequence }),
    ...(node.data.linkedTransform && node.data.sourceId && !node.data.rack && !node.data.pattern
      && !node.data.sequencer && !node.data.device && { linkedTransform: node.data.linkedTransform }),
    ...(!node.data.sourceId && !node.data.pattern && !node.data.sequencer && !node.data.device && { mode: "empty" as const }),
    ...(node.data.rack && { mode: "drumRack" as const, rack: node.data.rack }),
    ...(node.data.tempo && !node.data.rack && !node.data.pattern && !node.data.sequencer && { tempo: node.data.tempo }),
    ...(node.data.parts && !node.data.rack && !node.data.pattern && !node.data.sequencer && { parts: node.data.parts }),
    ...(node.data.overdubs && !node.data.rack && !node.data.pattern && !node.data.sequencer && { overdubs: node.data.overdubs }),
    ...(node.data.overdubSource && { overdubSource: node.data.overdubSource }),
    ...(node.data.overdubMode && node.data.overdubMode !== "add" && { overdubMode: node.data.overdubMode }),
    ...(node.data.midiBindings && { midiBindings: node.data.midiBindings }),
    ...(node.data.loopRecording && { loopRecording: node.data.loopRecording }),
    ...(node.data.takes && node.data.sourceId && !node.data.rack && !node.data.pattern
      && !node.data.sequencer && !node.data.device && { takes: node.data.takes }),
    ...(node.data.multisample?.length && node.data.sourceId && !node.data.rack && !node.data.pattern
      && !node.data.sequencer && !node.data.device && { multisample: node.data.multisample }),
    ...(node.data.drift && node.data.sourceId && !node.data.rack && !node.data.pattern
      && !node.data.sequencer && !node.data.device && { drift: node.data.drift }),
    ...(node.data.live && !node.data.rack && !node.data.pattern && !node.data.sequencer && !node.data.device
      && { live: { ...node.data.live, monitor: false } }),
    ...(!node.data.sourceId && !node.data.pattern && !node.data.sequencer && !node.data.device && normalizeCreationState(node.data.creation)
      && { creation: normalizeCreationState(node.data.creation) }),
    ...(node.data.imageSound && node.data.sourceId && !node.data.pattern && !node.data.sequencer && { imageSound: node.data.imageSound }),
  })).map(normalizeStoredSoundThing);
}
