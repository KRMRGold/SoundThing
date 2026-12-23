import { describe, expect, it } from "vitest";
import {
  nextBranch, normalizeLinkedTransform, remapLinkedTransform, validLinkedTransform,
} from "../../src/audio/linkedTransform";
import { normalizeStoredSoundThing, type StoredSoundThing } from "../../src/storage/workspace";

const link = { kind: "print" as const, sourceCardId: "src", sourceName: "tone.wav", bars: 4 };

describe("linked transform", () => {
  it("validates and normalizes, dropping junk", () => {
    expect(validLinkedTransform(link)).toBe(true);
    expect(validLinkedTransform({ ...link, bars: 0 })).toBe(false);
    expect(validLinkedTransform({ ...link, branch: 1 })).toBe(false);
    expect(validLinkedTransform({ ...link, live: false })).toBe(false);
    expect(normalizeLinkedTransform({ ...link, bars: 4.4, extra: 1 }))
      .toEqual({ kind: "print", sourceCardId: "src", sourceName: "tone.wav", bars: 4 });
    expect(normalizeLinkedTransform(undefined)).toBeUndefined();
  });

  it("branches count up per source", () => {
    expect(nextBranch([link], "src")).toBe(2);
    expect(nextBranch([link, { ...link, branch: 2 }, { ...link, sourceCardId: "other", branch: 9 }], "src")).toBe(3);
    expect(nextBranch([], "src")).toBe(2);
  });

  it("remaps the source id on copy", () => {
    expect(remapLinkedTransform(link, (id) => `${id}-copy`)?.sourceCardId).toBe("src-copy");
    expect(remapLinkedTransform(undefined, (id) => id)).toBeUndefined();
  });

  it("survives stored-card normalization only on sound cards", () => {
    const base: StoredSoundThing = {
      id: "printed", sourceId: "audio", sourceName: "tone print.wav", duration: 2,
      waveform: [0.5], position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6,
      loop: true, sampleStart: 0, sampleEnd: 2, loopStart: 0, loopEnd: 2,
      mode: "sound", linkedTransform: { ...link, branch: 2, live: true },
    };
    expect(normalizeStoredSoundThing(base).linkedTransform)
      .toEqual({ ...link, branch: 2, live: true });
    expect(normalizeStoredSoundThing({ ...base, mode: "pattern", sourceId: "" }).linkedTransform)
      .toBeUndefined();
  });
});
