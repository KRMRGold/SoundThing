import { normalizePlayheads, type ExtraPlayhead } from "../audio/playheads";
import { readScenes, type Scene } from "../audio/scenes";
import { validCrossfader } from "../audio/crossfader";
import { validMorph } from "../audio/morph";
import { validMacroXy } from "../audio/macroXy";
import { defaultStereoWidth, isCardColor, normalizeColorGroups, validSamplePitch, validStereoWidth, validBookmarks, type CardPresentation, type CardMix, type ColorGroups } from "../audio/cardPresentation";
import { referencedSourceIds, remapRoutingSources, remapSources, unreferencedSourceIds } from "./sourceReferences";
import { defaultInstrument, normalizeInstrumentSettings, type InstrumentSettings } from "../audio/instrumentSettings";
import { isBeatOrigin, isBpm, isTimeSignature, normalizeSampleTempo, type SampleTempo, type TimeSignature } from "../audio/tempo";
import { normalizeDrumRack, type DrumRackSettings } from "../audio/drumRack";
import { isAudioRegion, maxParts, type AudioRegion } from "../audio/sampleEditing";
import { validateRouting, type RoutingGraph } from "../audio/routing";
import { isOverdubMode, isOverdubSource, isOverdubVersion, maxOverdubs, type OverdubMode, type OverdubSource, type OverdubVersion } from "../audio/overdub";
import { isLoopMidiBindings, loopMidiActions, recordMidiActions, type LoopMidiBindings } from "../audio/loopMidi";
import { isBlankLoopSettings, type BlankLoopSettings } from "../audio/loopRecordingSettings";
import { normalizeSampleFades, validLoopCrossfade, type SampleFades } from "../audio/playback";
import { normalizePatternSettings, type PatternSettings } from "../audio/patternCard";
import { normalizeSequencerSettings, type SequencerSettings } from "../audio/sequencer";
import { isMasterLimiterSettings, type MasterLimiterSettings } from "../audio/dynamics";
import { isEqSettings, type EqSettings } from "../audio/eq";
import { normalizeCreationState, type CreationState } from "../audio/creationState";
import { normalizeImageSound, type ImageSoundSettings } from "../audio/imageSound";
import { normalizeDevice, type DeviceSettings } from "../audio/device";
import { parsePortableTheme, type PortableTheme } from "../themes";
import { normalizeSectionAutomation, type SectionAutomation } from "../audio/sectionAutomation";
import { normalizeSpectralEdits, type SpectralEdit } from "../audio/spectralEdit";
import { normalizeLinkedTransform, type LinkedTransform } from "../audio/linkedTransform";
import { normalizeLiveSettings, type LiveInputSettings } from "../audio/liveInput";
import { normalizeTakes, type TakesState } from "../audio/takes";
import { normalizeMultisampleZones, type MultisampleZone } from "../audio/multisample";
import { normalizeLoopDrift, type LoopDrift } from "../audio/drift";
import { normalizePerformWidgets, type PerformWidget } from "../performWidgets";

const DATABASE_NAME = "soundthing-workspace";
const DATABASE_VERSION = 1;
const SOURCE_STORE = "audio-sources";
const WORKSPACE_STORE = "workspaces";

export type AudioSourceRecord = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  blob: Blob;
  duration: number;
  waveform: number[];
  contentHash?: string;
};

export type StoredSoundThing = SampleFades & CardPresentation & CardMix & {
  id: string;
  sourceId: string;
  sourceName: string;
  duration: number;
  waveform: number[];
  position: { x: number; y: number };
  playbackRate: number;
  volumeDb: number;
  loop: boolean;
  sampleStart: number;
  sampleEnd: number;
  loopStart: number;
  loopEnd: number;
  loopCrossfadeMs?: number;
  sectionAutomation?: SectionAutomation;
  playheadStart?: number;
  reversePlayback?: boolean;
  spectralEdits?: SpectralEdit[];
  playheads?: ExtraPlayhead[];
  mode?: "sound" | "drumRack" | "empty" | "pattern" | "sequencer" | "device";
  device?: DeviceSettings;
  instrument?: InstrumentSettings;
  tempo?: SampleTempo;
  rack?: DrumRackSettings;
  parts?: AudioRegion[];
  overdubs?: OverdubVersion[];
  overdubSource?: OverdubSource;
  overdubMode?: OverdubMode;
  midiBindings?: LoopMidiBindings;
  loopRecording?: BlankLoopSettings;
  pattern?: PatternSettings;
  sequencer?: SequencerSettings;
  ownSequence?: SequencerSettings;
  linkedTransform?: LinkedTransform;
  creation?: CreationState;
  live?: LiveInputSettings;
  takes?: TakesState;
  multisample?: MultisampleZone[];
  drift?: LoopDrift;
  imageSound?: ImageSoundSettings;
};

export type WorkspaceSnapshot = {
  soundThings: StoredSoundThing[];
  hasUnsavedChanges: boolean;
  masterBpm?: number;
  timeSignature?: TimeSignature;
  masterLimiter?: MasterLimiterSettings;
  masterEq?: EqSettings;
  routing?: RoutingGraph;
  projectHandle?: FileSystemFileHandle;
  downloadName?: string;
  colorGroups?: ColorGroups;
  scenes?: Scene[];
  performWidgets?: PerformWidget[];
  // Embedded theme snapshot carried by the open project, preserved across
  // reload and re-save even if the local theme is renamed or deleted.
  projectTheme?: PortableTheme;
};

type WorkspaceRecord = WorkspaceSnapshot & { id: string; savedAt: string;
  snapshotMeta?: { name: string; parentId?: string; auto?: boolean } };

/** A named project snapshot (save-point) with branching lineage.
 * Stored as its own record in the workspaces store so the unused-audio
 * cleanup automatically preserves every source a snapshot references. */
export type ProjectSnapshot = {
  id: string;
  name: string;
  createdAt: string;
  parentId?: string;
  auto?: boolean;
  snapshot: WorkspaceSnapshot;
};
export const maxProjectSnapshots = 60;

export function normalizeStoredSoundThing(value: StoredSoundThing): StoredSoundThing {
  const duration = Number.isFinite(value.duration) && value.duration > 0 ? value.duration : 0.01;
  // Preserve a single decoded frame even before lazy audio supplies its rate.
  const minimumRegion = Math.min(1 / 384000, duration);
  const sampleStart = Math.min(Math.max(Number.isFinite(value.sampleStart) ? value.sampleStart : 0, 0), duration - minimumRegion);
  const sampleEnd = Math.min(Math.max(Number.isFinite(value.sampleEnd) ? value.sampleEnd : duration, sampleStart + minimumRegion), duration);
  const loopStart = Math.min(Math.max(Number.isFinite(value.loopStart) ? value.loopStart : sampleStart, sampleStart), sampleEnd - minimumRegion);
  const loopEnd = Math.min(Math.max(Number.isFinite(value.loopEnd) ? value.loopEnd : sampleEnd, loopStart + minimumRegion), sampleEnd);
  const { crossfader, morph, macroXy, xyMode, stretch, playheads, sectionAutomation, playheadStart, reversePlayback, spectralEdits, rack, parts, overdubs, overdubSource, overdubMode, midiBindings, loopRecording, pattern, sequencer, ownSequence, linkedTransform, creation, live, takes, multisample, drift, imageSound, device, fadeIn, fadeOut, fadeInCurve, fadeOutCurve, ...fields } = value;
  const blank = value.mode === "empty";
  const patternCard = value.mode === "pattern";
  const sequencerCard = value.mode === "sequencer";
  const deviceCard = value.mode === "device";
  // Sample and instrument are one merged sound card: every playable
  // audio card stores as "sound" with loop and instrument settings.
  const sound = !blank && !patternCard && !sequencerCard && !deviceCard && value.mode !== "drumRack";
  const sample = sound;
  const midiActions = blank ? recordMidiActions : loopMidiActions;
  const versions = sample && Array.isArray(overdubs) ? overdubs.filter(isOverdubVersion).slice(-maxOverdubs) : [];
  const tempo = normalizeSampleTempo(value.tempo && {
    ...value.tempo, beatOrigin: sample && isBeatOrigin(value.tempo.beatOrigin, duration) ? value.tempo.beatOrigin : undefined,
  });
  // One Pitch knob drives loop playback and instrument voices (mixer
  // pitch shift); an instrument tune folds into it on load.
  const pitch = (sound || blank) && validSamplePitch(value.samplePitch) && value.samplePitch !== 0 ? value.samplePitch
    : typeof value.instrument?.tune === "number" && Number.isFinite(value.instrument.tune) && value.instrument.tune !== 0
      ? Math.max(-24, Math.min(24, Math.round(value.instrument.tune))) : undefined;
  const mergedInstrument = sound ? normalizeInstrumentSettings({ ...value.instrument, tune: undefined }) : undefined;
  const storedMode = sound ? "sound" as const : value.mode;
  // Default instrument settings are implicit; only non-defaults store.
  const instrument = mergedInstrument
    && JSON.stringify(mergedInstrument) !== JSON.stringify(defaultInstrument)
    ? mergedInstrument : undefined;

  return {
    ...fields,
    ...(sound && stretch === true && { stretch }),
    ...(blank && validCrossfader(crossfader) && { crossfader }),
    ...(blank && validMorph(morph) && { morph }),
    ...(blank && validMacroXy(macroXy) && { macroXy }),
    ...(blank && (xyMode === "morph" || xyMode === "macro") && (validMorph(morph) || validMacroXy(macroXy)) && { xyMode }),
    color: isCardColor(value.color) ? value.color : undefined,
    deviceParentId: typeof value.deviceParentId === "string" && value.deviceParentId ? value.deviceParentId : undefined,
    ...(deviceCard && normalizeDevice(device) && { device: normalizeDevice(device) }),
    bookmarks: validBookmarks(value.bookmarks) && Object.keys(value.bookmarks).length ? value.bookmarks : undefined,
    pan: typeof value.pan === "number" && Number.isFinite(value.pan) && value.pan >= -1 && value.pan <= 1 && value.pan !== 0 ? value.pan : undefined,
    width: !patternCard && !sequencerCard && !deviceCard && validStereoWidth(value.width) && value.width !== defaultStereoWidth ? value.width : undefined,
    samplePitch: pitch,
    muted: value.muted === true ? true : undefined,
    solo: value.solo === true ? true : undefined,
    scenePinned: value.scenePinned === true && !blank && !value.crossfader && !value.morph && !value.macroXy ? true : undefined,
    sampleStart,
    sampleEnd,
    loopStart,
    loopEnd,
    loopCrossfadeMs: sample && validLoopCrossfade(value.loopCrossfadeMs) ? value.loopCrossfadeMs : undefined,
    ...(sample && normalizePlayheads(playheads) && { playheads: normalizePlayheads(playheads) }),
    ...(sample && normalizeSectionAutomation(sectionAutomation, duration) && { sectionAutomation: normalizeSectionAutomation(sectionAutomation, duration) }),
    ...(sample && typeof playheadStart === "number" && Number.isFinite(playheadStart)
      && playheadStart > sampleStart && playheadStart < sampleEnd && { playheadStart }),
    ...(sample && reversePlayback === true && { reversePlayback: true }),
    ...(sample && normalizeSpectralEdits(spectralEdits, duration) && { spectralEdits: normalizeSpectralEdits(spectralEdits, duration) }),
    ...(sample && normalizeSampleFades({ fadeIn, fadeOut, fadeInCurve, fadeOutCurve })),
    mode: storedMode,
    instrument,
    tempo: sound ? tempo : undefined,
    ...(value.mode === "drumRack" && { rack: normalizeDrumRack(rack, sampleStart, sampleEnd, duration) }),
    ...(sound && Array.isArray(parts) && parts.length && { parts: parts.filter(isAudioRegion).slice(0, maxParts) }),
    ...(versions.length > 0 && { overdubs: versions }),
    ...(sample && isOverdubSource(overdubSource) && overdubSource !== "otherCards" && { overdubSource }),
    ...(sample && isOverdubMode(overdubMode) && overdubMode !== "add" && { overdubMode }),
    ...((sample || blank) && isLoopMidiBindings(midiBindings, midiActions) && Object.keys(midiBindings).length > 0 && { midiBindings }),
    ...(blank && isBlankLoopSettings(loopRecording) && { loopRecording }),
    ...(patternCard && { pattern: normalizePatternSettings(pattern) }),
    ...(sequencerCard && { sequencer: normalizeSequencerSettings(sequencer) }),
    ...(sound && ownSequence && (() => {
      const normalized = normalizeSequencerSettings(ownSequence);
      // Self-only: rows always target this card (fixes paste/preset ids).
      const rows = normalized.rows.map((row) => ({ ...row, cardId: value.id }));
      return rows.length || normalized.djSync || normalized.groove || normalized.timing
        || normalized.length !== 16 ? { ownSequence: { ...normalized, rows } } : {};
    })()),
    ...(sound && normalizeLinkedTransform(linkedTransform) && { linkedTransform: normalizeLinkedTransform(linkedTransform) }),
    ...(sound && normalizeTakes(takes) && { takes: normalizeTakes(takes) }),
    ...(sound && normalizeMultisampleZones(multisample) && { multisample: normalizeMultisampleZones(multisample) }),
    ...(sound && normalizeLoopDrift(drift) && { drift: normalizeLoopDrift(drift) }),
    ...(blank && !validMorph(morph) && !validMacroXy(macroXy) && normalizeCreationState(creation) && { creation: normalizeCreationState(creation) }),
    ...((sound || (blank && !validCrossfader(crossfader) && !validMorph(morph) && !validMacroXy(macroXy)))
      && normalizeLiveSettings(live) && { live: normalizeLiveSettings(live) }),
    ...((sample || value.mode === "drumRack") && normalizeImageSound(imageSound) && { imageSound: normalizeImageSound(imageSound) }),
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(SOURCE_STORE)) {
        database.createObjectStore(SOURCE_STORE, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(WORKSPACE_STORE)) {
        database.createObjectStore(WORKSPACE_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact<T>(
  stores: string | string[],
  mode: IDBTransactionMode,
  work: (transaction: IDBTransaction) => T | Promise<T>,
): Promise<T> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(stores, mode);
    const completed = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Browser storage transaction was aborted."));
    });
    try {
      const [result] = await Promise.all([(async () => work(transaction))(), completed]);
      return result;
    } catch (error) {
      try { transaction.abort(); } catch { /* The transaction may have already aborted. */ }
      throw error;
    }
  } finally {
    database.close();
  }
}

export async function hashAudioBytes(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function backfillSourceHashes(): Promise<void> {
  const sources = await transact(SOURCE_STORE, "readonly", (transaction) =>
    readRequest<AudioSourceRecord[]>(transaction.objectStore(SOURCE_STORE).getAll()));
  const updates = new Map<string, Pick<AudioSourceRecord, "contentHash" | "blob">>();
  for (const source of sources) {
    if (source.contentHash && !(source.blob instanceof File)) continue;
    try {
      const bytes = await source.blob.arrayBuffer();
      updates.set(source.id, {
        contentHash: await hashAudioBytes(bytes),
        blob: source.blob instanceof File ? new Blob([bytes], { type: source.mimeType }) : source.blob,
      });
    } catch {
      // Old File-backed records may no longer be readable after the original file is moved.
    }
  }
  if (updates.size === 0) return;
  await transact(SOURCE_STORE, "readwrite", async (transaction) => {
    const store = transaction.objectStore(SOURCE_STORE);
    for (const [id, update] of updates) {
      const current = await readRequest<AudioSourceRecord | undefined>(store.get(id));
      if (current && (!current.contentHash || current.blob instanceof File)) store.put({ ...current, ...update });
    }
  });
}

async function upsertAudioSources(store: IDBObjectStore, sources: AudioSourceRecord[]) {
  const resolved = new Map<string, string>();
  if (sources.length === 0) return resolved;
  const stored = await readRequest<AudioSourceRecord[]>(store.getAll());
  const idsByHash = new Map<string, string>();
  for (const source of stored) {
    if (source.contentHash && !idsByHash.has(source.contentHash)) idsByHash.set(source.contentHash, source.id);
  }
  for (const source of sources) {
    const existingId = source.contentHash ? idsByHash.get(source.contentHash) : undefined;
    resolved.set(source.id, existingId ?? source.id);
    if (existingId) continue;
    store.add(source);
    if (source.contentHash) idsByHash.set(source.contentHash, source.id);
  }
  return resolved;
}

export async function storeAudioSource(source: AudioSourceRecord): Promise<string> {
  return transact(SOURCE_STORE, "readwrite", async (transaction) => {
    const resolved = await upsertAudioSources(transaction.objectStore(SOURCE_STORE), [source]);
    return resolved.get(source.id)!;
  });
}

/** IDs only (no blob reads): cheap existence check for lazy restore. */
export function listAudioSourceIds(): Promise<string[]> {
  return transact(SOURCE_STORE, "readonly", async (transaction) => {
    const keys = await readRequest(transaction.objectStore(SOURCE_STORE).getAllKeys());
    return keys.filter((key): key is string => typeof key === "string");
  });
}

export async function findAudioSourceByHash(contentHash: string): Promise<AudioSourceRecord | undefined> {
  const sources = await transact(SOURCE_STORE, "readonly", (transaction) =>
    readRequest<AudioSourceRecord[]>(transaction.objectStore(SOURCE_STORE).getAll()));
  return sources.find((source) => source.contentHash === contentHash);
}

export function loadAudioSources(sourceIds: string[]): Promise<AudioSourceRecord[]> {
  if (sourceIds.length === 0) return Promise.resolve([]);
  return transact(SOURCE_STORE, "readonly", async (transaction) => {
    const store = transaction.objectStore(SOURCE_STORE);
    return Promise.all([...new Set(sourceIds)].map(async (id) => {
      const source = await readRequest<AudioSourceRecord | undefined>(store.get(id));
      if (!source) throw new Error("A sound thing is missing its audio source.");
      return source;
    }));
  });
}

function putWorkspace(store: IDBObjectStore, id: WorkspaceRecord["id"], snapshot: WorkspaceSnapshot) {
  store.put({ ...snapshot, id, savedAt: new Date().toISOString() } satisfies WorkspaceRecord);
}

export function saveWorkspace(snapshot: WorkspaceSnapshot): Promise<void> {
  return transact(WORKSPACE_STORE, "readwrite", (transaction) => {
    putWorkspace(transaction.objectStore(WORKSPACE_STORE), "current", snapshot);
  });
}

async function findUnusedSources(transaction: IDBTransaction, liveSources: ReadonlySet<string>) {
  const [keys, workspaces] = await Promise.all([
    readRequest(transaction.objectStore(SOURCE_STORE).getAllKeys()),
    readRequest<WorkspaceRecord[]>(transaction.objectStore(WORKSPACE_STORE).getAll()),
  ]);
  const sourceIds = keys.filter((key): key is string => typeof key === "string");
  const preservedSources = new Set(liveSources);
  for (const workspace of workspaces) {
    for (const id of referencedSourceIds([], workspace.routing)) preservedSources.add(id);
  }
  return unreferencedSourceIds(sourceIds, workspaces.map((workspace) => workspace.soundThings ?? []), preservedSources);
}

export function listUnusedAudioSources(liveSources: ReadonlySet<string>): Promise<string[]> {
  return transact([SOURCE_STORE, WORKSPACE_STORE], "readonly", (transaction) => findUnusedSources(transaction, liveSources));
}

export type AudioStorageSummary = { projectBytes: number; protectedBytes: number; unusedBytes: number; unusedCount: number };

export function summarizeAudioStorage(projectSources: ReadonlySet<string>, liveSources: ReadonlySet<string>): Promise<AudioStorageSummary> {
  return transact([SOURCE_STORE, WORKSPACE_STORE], "readonly", async (transaction) => {
    const [unused, sources] = await Promise.all([
      findUnusedSources(transaction, liveSources),
      readRequest<AudioSourceRecord[]>(transaction.objectStore(SOURCE_STORE).getAll()),
    ]);
    const unusedIds = new Set(unused);
    const summary: AudioStorageSummary = { projectBytes: 0, protectedBytes: 0, unusedBytes: 0, unusedCount: unused.length };
    for (const source of sources) {
      const size = source.blob.size;
      if (projectSources.has(source.id)) summary.projectBytes += size;
      else if (unusedIds.has(source.id)) summary.unusedBytes += size;
      else summary.protectedBytes += size;
    }
    return summary;
  });
}

export function deleteUnusedAudioSources(approvedIds: string[], liveSources: ReadonlySet<string>): Promise<string[]> {
  const approved = new Set(approvedIds);
  return transact([SOURCE_STORE, WORKSPACE_STORE], "readwrite", async (transaction) => {
    // Check both workspace slots again in the same transaction as deletion.
    const discarded = (await findUnusedSources(transaction, liveSources)).filter((id) => approved.has(id));
    const store = transaction.objectStore(SOURCE_STORE);
    for (const id of discarded) store.delete(id);
    return discarded;
  });
}

export function replaceWorkspace(next: WorkspaceSnapshot, previous: WorkspaceSnapshot, sources: AudioSourceRecord[] = []) {
  return transact([SOURCE_STORE, WORKSPACE_STORE], "readwrite", async (transaction) => {
    const remappedIds = await upsertAudioSources(transaction.objectStore(SOURCE_STORE), sources);
    const current = {
      ...next,
      soundThings: next.soundThings.map((thing) => remapSources(thing, remappedIds)),
      routing: remapRoutingSources(next.routing, remappedIds),
    };
    const workspaces = transaction.objectStore(WORKSPACE_STORE);
    putWorkspace(workspaces, "previous", previous);
    putWorkspace(workspaces, "current", current);
    return { current, remappedIds };
  });
}

function normalizeWorkspaceRecord(record: WorkspaceRecord): WorkspaceSnapshot {
  let projectTheme: PortableTheme | undefined;
  try { projectTheme = record.projectTheme ? parsePortableTheme(record.projectTheme) : undefined; }
  catch { projectTheme = undefined; }
  return ({
    soundThings: (record.soundThings ?? []).map(normalizeStoredSoundThing),
    hasUnsavedChanges: record.hasUnsavedChanges === true,
    projectHandle: record.projectHandle?.kind === "file" ? record.projectHandle : undefined,
    downloadName: typeof record.downloadName === "string" ? record.downloadName : undefined,
    colorGroups: normalizeColorGroups(record.colorGroups),
    scenes: readScenes(record.scenes, record.soundThings ?? []),
    ...(normalizePerformWidgets(record.performWidgets) && { performWidgets: normalizePerformWidgets(record.performWidgets) }),
    masterBpm: isBpm(record.masterBpm) ? record.masterBpm : undefined,
    ...(isTimeSignature(record.timeSignature) && { timeSignature: record.timeSignature }),
    ...(isMasterLimiterSettings(record.masterLimiter) && { masterLimiter: record.masterLimiter }),
    ...(isEqSettings(record.masterEq) && { masterEq: record.masterEq }),
    ...(record.routing && {
      routing: validateRouting(record.routing, new Set(record.soundThings.filter((card) => card.sourceId).map((card) => card.id)),
        new Set(record.soundThings.map((card) => card.id)),
        new Set(record.soundThings.filter((card) => card.sourceId).map((card) => card.id)),
        new Map<string, "morph" | "macroXy" | "device" | "chain">(record.soundThings.flatMap((card): [string, "morph" | "macroXy" | "device" | "chain"][] => card.morph ? [[card.id, "morph"]]
          : card.macroXy ? [[card.id, "macroXy"]]
          : card.device ? [[card.id, "device"]]
          : card.pattern ? [[card.id, "chain"]] : []))),
    }),
    ...(projectTheme && { projectTheme }),
  });
}

export function loadWorkspaces() {
  return transact(WORKSPACE_STORE, "readonly", async (transaction) => {
    const store = transaction.objectStore(WORKSPACE_STORE);
    const [current, previous] = await Promise.all([
      readRequest<WorkspaceRecord | undefined>(store.get("current")),
      readRequest<WorkspaceRecord | undefined>(store.get("previous")),
    ]);
    return {
      // Distinguishes first run (no record at all) from a saved empty
      // canvas, so the demo project only appears for new visitors.
      currentExists: current !== undefined,
      current: current ? normalizeWorkspaceRecord(current) : { soundThings: [], hasUnsavedChanges: false },
      previous: previous ? normalizeWorkspaceRecord(previous) : null,
    };
  });
}

const snapshotRecordId = (id: string) => `snapshot:${id}`;

export function listProjectSnapshots(): Promise<ProjectSnapshot[]> {
  return transact(WORKSPACE_STORE, "readonly", async (transaction) => {
    const records = await readRequest<WorkspaceRecord[]>(
      transaction.objectStore(WORKSPACE_STORE).getAll());
    return records
      .filter((record) => record.id.startsWith("snapshot:") && record.snapshotMeta)
      .map((record) => ({
        id: record.id.slice("snapshot:".length),
        name: record.snapshotMeta!.name,
        createdAt: record.savedAt,
        parentId: record.snapshotMeta!.parentId,
        auto: record.snapshotMeta!.auto,
        snapshot: normalizeWorkspaceRecord(record),
      }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  });
}

export function saveProjectSnapshot(entry: ProjectSnapshot): Promise<void> {
  return transact(WORKSPACE_STORE, "readwrite", async (transaction) => {
    const store = transaction.objectStore(WORKSPACE_STORE);
    const { projectHandle: _handle, ...snapshot } = entry.snapshot;
    store.put({
      ...snapshot, id: snapshotRecordId(entry.id), savedAt: entry.createdAt,
      snapshotMeta: { name: entry.name, parentId: entry.parentId, auto: entry.auto },
    } satisfies WorkspaceRecord);
    // Cap the timeline: prune oldest snapshots past the limit.
    const records = await readRequest<WorkspaceRecord[]>(store.getAll());
    const snapshots = records.filter((record) => record.id.startsWith("snapshot:"))
      .sort((a, b) => a.savedAt.localeCompare(b.savedAt));
    for (const stale of snapshots.slice(0, Math.max(0, snapshots.length - maxProjectSnapshots)))
      store.delete(stale.id);
  });
}

export function deleteProjectSnapshot(id: string): Promise<void> {
  return transact(WORKSPACE_STORE, "readwrite", (transaction) => {
    transaction.objectStore(WORKSPACE_STORE).delete(snapshotRecordId(id));
  });
}
