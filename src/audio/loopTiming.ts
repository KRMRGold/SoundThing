import type { SoundThingData, SoundThingNode } from "../cardTypes";
import type { SampleTempo } from "./tempo";
import { minPlaybackRate, maxPlaybackRate } from "./playback";

export function sameTempoClock(previous?: SampleTempo, next?: SampleTempo) {
  return previous?.originalBpm === next?.originalBpm && previous?.sync === next?.sync
    && previous?.quantize === next?.quantize && previous?.phaseBeat === next?.phaseBeat
    && (previous?.linkRatio ?? 1) === (next?.linkRatio ?? 1);
}

export function changedBeatPlacement(previous?: SampleTempo, next?: SampleTempo) {
  return (previous?.offsetBeats ?? 0) !== (next?.offsetBeats ?? 0) || previous?.beatOrigin !== next?.beatOrigin;
}

export function sampleLoopTempo(data?: SoundThingData): SampleTempo | undefined {
  if (data?.sourceId && data.loop && !data.rack && !data.pattern && !data.sequencer) return data.tempo;
}

export function runningLoopTempo(data?: SoundThingData): SampleTempo | undefined {
  return data?.playing ? sampleLoopTempo(data) : undefined;
}

export function loopPlaybackBpm(data: SoundThingData, tempo: SampleTempo, masterBpm: number) {
  return tempo.sync === "repitch" ? masterBpm : tempo.originalBpm * data.playbackRate;
}

// One card, one tempo: instrument notes play/loop at the same speed
// ratio as the loop side. Manual BPM knob = playbackRate; SYNC repitch
// = master/original (linked loops keep playbackRate updated to match).
export function cardTempoRate(data: SoundThingData, masterBpm: number) {
  const tempo = sampleLoopTempo(data);
  return tempo?.sync === "repitch" ? masterBpm / tempo.originalBpm : data.playbackRate;
}

export function proposedSyncLink(nodes: SoundThingNode[], targetId: string, referenceId: string, bpm: number) {
  if (targetId === referenceId) return;
  const tempo = sampleLoopTempo(nodes.find((node) => node.id === targetId)?.data);
  const reference = nodes.find((node) => node.id === referenceId)?.data;
  const referenceTempo = sampleLoopTempo(reference);
  if (!tempo || !reference || !referenceTempo || tempo.sync !== "off" || tempo.linkReferenceId || referenceTempo.linkReferenceId
    || nodes.some(({ data }) => data.tempo?.linkReferenceId === targetId)) return;
  const rate = loopPlaybackBpm(reference, referenceTempo, bpm) / tempo.originalBpm;
  return { tempo, rate };
}

function changedLoopTiming(previous: SoundThingData | undefined, next: SoundThingData) {
  return !previous?.playing || previous.sourceId !== next.sourceId || previous.sampleStart !== next.sampleStart
    || previous.sampleEnd !== next.sampleEnd || previous.playbackRate !== next.playbackRate
    || !sameTempoClock(previous.tempo, next.tempo) || changedBeatPlacement(previous.tempo, next.tempo);
}

export function reconcileLinkedLoops(previous: SoundThingNode[], next: SoundThingNode[], masterBpm: number, masterChanged: boolean, readRate: (id: string) => number | undefined) {
  const toSync: string[] = [];
  if (!next.some(({ data }) => data.tempo?.linkReferenceId)) return { nodes: next, toSync };

  const cards = new Map(next.map((node) => [node.id, node.data]));
  const before = new Map(previous.map((node) => [node.id, node.data]));
  const nodes = next.map((node) => {
    const { id, data } = node;
    const referenceId = data.tempo?.linkReferenceId;
    if (!referenceId || !data.tempo) return node;
    const { linkReferenceId: _removed, ...independentTempo } = data.tempo;
    const heldRate = data.playing ? readRate(id) ?? data.playbackRate : data.playbackRate;
    const unlink = () => ({ ...node, data: { ...data, playbackRate: heldRate, tempo: independentTempo } });
    const reference = cards.get(referenceId);
    const referenceTempo = sampleLoopTempo(reference);
    if (!sampleLoopTempo(data) || data.tempo.sync !== "off" || !reference || !referenceTempo || referenceTempo.linkReferenceId
      || id === referenceId) return unlink();
    const playbackRate = reference.playing ? loopPlaybackBpm(reference, referenceTempo, masterBpm) * (data.tempo.linkRatio ?? 1) / data.tempo.originalBpm : heldRate;
    if (playbackRate < minPlaybackRate || playbackRate > maxPlaybackRate) return unlink();
    const old = before.get(id);
    if (data.playing && reference.playing && (old?.tempo?.linkReferenceId !== referenceId || changedLoopTiming(old, data)
      || changedLoopTiming(before.get(referenceId), reference) || (masterChanged && referenceTempo.sync === "repitch"))) toSync.push(id);
    return playbackRate === data.playbackRate ? node : { ...node, data: { ...data, playbackRate } };
  });
  return { nodes, toSync };
}
