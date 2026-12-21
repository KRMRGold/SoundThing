import { expect, test } from "vitest";
import type { SoundThingData, SoundThingNode } from "../../src/cardTypes";
import { playingDevices, sameCardContent } from "../../src/canvasState";
import { reconcileLinkedLoops } from "../../src/audio/loopTiming";

const node = (id: string, data: Partial<SoundThingData>) => ({ id, data } as SoundThingNode);

test("only visual cursor changes keep mixer and snapshot inputs stable", () => {
  const base = node("a", { playing: true, sequenceStep: 1, volumeDb: -6 }).data;
  expect(sameCardContent(base, { ...base, sequenceStep: 2 })).toBe(true);
  expect(sameCardContent(base, { ...base, patternCells: [2] })).toBe(true);
  expect(sameCardContent(base, { ...base, sequenceStep: 2, volumeDb: 0 })).toBe(false);
  expect(sameCardContent(base, { ...base, sequenceStep: 2, playing: false })).toBe(false);
  expect(sameCardContent(base, { ...base, sequenceStep: 2, muted: true })).toBe(false);
});

test("nested playing indicators include only ancestors of active cards", () => {
  const nodes = [node("outer", {}), node("inner", { deviceParentId: "outer" }),
    node("voice", { deviceParentId: "inner", playing: true }),
    node("second", { deviceParentId: "inner", sequencePlaying: true }),
    node("quiet", { deviceParentId: "other" })];
  expect(playingDevices(nodes)).toEqual(new Set(["inner", "outer"]));
  expect(playingDevices(nodes.slice(0, 2)).size).toBe(0);
});

test("losing the tempo reference keeps the live loop rate", () => {
  const follower = node("follower", { playing: true, sourceId: "take", loop: true, playbackRate: 1,
    tempo: { originalBpm: 120, sync: "off", quantize: "none", linkReferenceId: "gone" } });
  const result = reconcileLinkedLoops([follower], [follower], 120, false, () => 1.25);
  expect(result.nodes[0].data.playbackRate).toBe(1.25);
  expect(result.nodes[0].data.tempo?.linkReferenceId).toBeUndefined();
  expect(result.toSync).toEqual([]);
});
