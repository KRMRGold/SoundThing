import type { DrumRackSettings } from "../audio/drumRack";
import type { OverdubVersion } from "../audio/overdub";
import type { RoutingGraph } from "../audio/routing";
import type { CreationState } from "../audio/creationState";

type SourceReference = OverdubVersion & { rack?: DrumRackSettings; overdubs?: OverdubVersion[]; creation?: CreationState };

export function referencedSourceIds(soundThings: readonly SourceReference[], routing?: RoutingGraph) {
  const ids = new Set<string>();
  for (const thing of soundThings) {
    if (thing.sourceId) ids.add(thing.sourceId);
    if (thing.creation?.staged?.sourceId) ids.add(thing.creation.staged.sourceId);
    for (const part of thing.parts ?? []) if (part?.sourceId) ids.add(part.sourceId);
    for (const version of thing.overdubs ?? []) {
      ids.add(version.sourceId);
      if (version.layerSourceId) ids.add(version.layerSourceId);
      for (const part of version.parts ?? []) ids.add(part.sourceId);
    }
    for (const sample of Object.values(thing.rack?.samples ?? {})) {
      if (sample?.sourceId) ids.add(sample.sourceId);
    }
  }
  for (const { settings: { impulse } } of routing?.reverbs ?? []) {
    if (typeof impulse !== "string") ids.add(impulse.sourceId);
  }
  for (const { settings } of routing?.synths ?? []) {
    if (settings.origin?.sourceId) ids.add(settings.origin.sourceId);
  }
  for (const { settings } of routing?.recorders ?? []) {
    for (const track of settings.tracks) if (track.sourceId) ids.add(track.sourceId);
  }
  return ids;
}

export function remapSources<T extends SourceReference>(thing: T, ids: ReadonlyMap<string, string>): T {
  return {
    ...thing,
    sourceId: ids.get(thing.sourceId) ?? thing.sourceId,
    ...(thing.parts && { parts: thing.parts.map((part) => ({ ...part, sourceId: ids.get(part.sourceId) ?? part.sourceId })) }),
    ...(thing.overdubs && { overdubs: thing.overdubs.map((version) => ({
      ...remapSources(version, ids),
      ...(version.layerSourceId && { layerSourceId: ids.get(version.layerSourceId) ?? version.layerSourceId }),
    })) }),
    ...(thing.creation?.staged && { creation: { ...thing.creation, staged: { ...thing.creation.staged,
      sourceId: ids.get(thing.creation.staged.sourceId) ?? thing.creation.staged.sourceId } } }),
    ...(thing.rack?.samples && { rack: { ...thing.rack, samples: Object.fromEntries(
      Object.entries(thing.rack.samples).map(([index, sample]) => [index, { ...sample, sourceId: ids.get(sample.sourceId) ?? sample.sourceId }]),
    ) } }),
  };
}

export function remapRoutingSources(routing: RoutingGraph | undefined, ids: ReadonlyMap<string, string>) {
  if (!routing?.reverbs?.length && !routing?.recorders?.length && !routing?.synths?.length) return routing;
  const reverbs = (routing.reverbs ?? []).map((card) => {
    const { impulse } = card.settings;
    const sourceId = typeof impulse === "string" ? undefined : ids.get(impulse.sourceId);
    return sourceId && typeof impulse !== "string"
      ? { ...card, settings: { ...card.settings, impulse: { ...impulse, sourceId } } }
      : card;
  });
  const recorders = routing.recorders?.map((card) => ({
    ...card,
    settings: { ...card.settings, tracks: card.settings.tracks.map((track) => track.sourceId && ids.has(track.sourceId)
      ? { ...track, sourceId: ids.get(track.sourceId)! } : track) },
  }));
  const synths = routing.synths?.map((card) => card.settings.origin && ids.has(card.settings.origin.sourceId)
    ? { ...card, settings: { ...card.settings,
        origin: { ...card.settings.origin, sourceId: ids.get(card.settings.origin.sourceId)! } } }
    : card);
  return { ...routing, reverbs, ...(recorders && { recorders }), ...(synths && { synths }) };
}

export function unreferencedSourceIds(
  sourceIds: string[],
  workspaces: ReadonlyArray<ReadonlyArray<SourceReference>>,
  preservedSources: Iterable<string> = [],
): string[] {
  const referenced = new Set(preservedSources);
  for (const soundThings of workspaces) {
    for (const sourceId of referencedSourceIds(soundThings)) referenced.add(sourceId);
  }
  return sourceIds.filter((id) => !referenced.has(id));
}
