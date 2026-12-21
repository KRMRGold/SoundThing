import { describe, expect, it } from "vitest";
import {
  euclideanPattern, euclideanSteps, isEuclidean, normalizeEuclidean, seededRng,
} from "../../src/audio/euclidean";
import {
  fillRackPadEuclidean, fillSequencerRowEuclidean, isRackSequence,
  isSequencerSettings, normalizeRackSequence, normalizeSequencerSettings,
  resizeSequencer, swapRackSequencePads, updateRackEuclid, updateSequencerEuclid,
  type SequencerSettings,
} from "../../src/audio/sequencer";
import { randomizeSequencer } from "../../src/audio/randomize";

const onSteps = (steps: boolean[]) =>
  steps.flatMap((on, step) => on ? [step] : []);

describe("euclidean pattern", () => {
  it("spreads hits evenly (classic rhythms)", () => {
    expect(onSteps(euclideanPattern(3, 8))).toEqual([0, 3, 6]); // tresillo
    expect(onSteps(euclideanPattern(5, 16))).toEqual([0, 4, 7, 10, 13]);
    expect(onSteps(euclideanPattern(4, 16))).toEqual([0, 4, 8, 12]);
    expect(onSteps(euclideanPattern(7, 16))).toEqual([0, 3, 5, 7, 10, 12, 14]);
    expect(onSteps(euclideanPattern(1, 16))).toEqual([0]);
    expect(onSteps(euclideanPattern(0, 16))).toEqual([]);
    expect(onSteps(euclideanPattern(16, 16))).toHaveLength(16);
    expect(onSteps(euclideanPattern(99, 16))).toHaveLength(16);
  });

  it("rotation shifts hits later and wraps", () => {
    expect(onSteps(euclideanPattern(3, 8, 1))).toEqual([1, 4, 7]);
    expect(onSteps(euclideanPattern(3, 8, 8))).toEqual([0, 3, 6]);
    expect(onSteps(euclideanPattern(3, 8, -1))).toEqual([2, 5, 7]);
  });

  it("probability thinning is seeded and repeatable", () => {
    const settings = { hits: 8, rotation: 0, probability: 50, seed: 7 };
    const first = euclideanSteps(settings, 16);
    expect(euclideanSteps(settings, 16)).toEqual(first);
    expect(onSteps(first).length).toBeLessThan(8);
    expect(onSteps(first).every((step) => step % 2 === 0)).toBe(true);
    // Same seed, higher probability keeps a superset (draws don't reshuffle).
    const more = euclideanSteps({ ...settings, probability: 90 }, 16);
    expect(onSteps(first).every((step) => more[step])).toBe(true);
    // Different seed, different survivors (overwhelmingly likely).
    expect(euclideanSteps({ ...settings, seed: 8 }, 16)).not.toEqual(first);
    expect(euclideanSteps({ ...settings, probability: 100 }, 16))
      .toEqual(euclideanPattern(8, 16));
    expect(onSteps(euclideanSteps({ ...settings, probability: 0 }, 16))).toEqual([]);
  });

  it("seeded rng is deterministic", () => {
    const a = seededRng(42); const b = seededRng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it("normalizes and validates settings against the length", () => {
    expect(normalizeEuclidean({ hits: 99, rotation: 99, probability: 150, seed: -1 }, 16))
      .toEqual({ hits: 16, rotation: 15, probability: 100, seed: 0 });
    expect(normalizeEuclidean(null, 16)).toBeUndefined();
    expect(isEuclidean({ hits: 5, rotation: 0, probability: 100, seed: 1 }, 16)).toBe(true);
    expect(isEuclidean({ hits: 17, rotation: 0, probability: 100, seed: 1 }, 16)).toBe(false);
    expect(isEuclidean({ hits: 5, rotation: 16, probability: 100, seed: 1 }, 16)).toBe(false);
  });
});

describe("euclidean fills", () => {
  const base: SequencerSettings = {
    length: 16,
    rows: [{ cardId: "a", steps: Array.from({ length: 16 }, (_, i) => i === 0) }],
  };

  it("first update stores settings without touching steps; Fill applies", () => {
    const stored = updateSequencerEuclid(base, 0, { hits: 3 });
    expect(stored.rows[0].euclid).toEqual({ hits: 3, rotation: 0, probability: 100, seed: 1 });
    expect(onSteps(stored.rows[0].steps)).toEqual([0]);
    const filled = fillSequencerRowEuclidean(stored, 0);
    expect(onSteps(filled.rows[0].steps)).toEqual([0, 6, 11]);
  });

  it("once generator-owned, tweaks refill live", () => {
    const owned = fillSequencerRowEuclidean(updateSequencerEuclid(base, 0, { hits: 3 }), 0);
    const tweaked = updateSequencerEuclid(owned, 0, { hits: 4, rotation: 2 });
    expect(onSteps(tweaked.rows[0].steps)).toEqual([2, 6, 10, 14]);
  });

  it("lock rows paint lock values on filled hits", () => {
    const lockBase: SequencerSettings = { length: 16, rows: [{
      cardId: "fx", steps: Array(16).fill(false),
      effect: { mode: "lock", parameter: "mix", lockValue: 85 },
    }] };
    const filled = fillSequencerRowEuclidean(
      updateSequencerEuclid(lockBase, 0, { hits: 4 }), 0);
    expect(onSteps(filled.rows[0].steps)).toEqual([0, 4, 8, 12]);
    expect(filled.rows[0].effect?.locks?.filter((lock) => lock !== null))
      .toEqual([85, 85, 85, 85]);
  });

  it("rack pad fill keeps other pads and swaps with pad moves", () => {
    const sequence = normalizeRackSequence({
      length: 16,
      steps: Array.from({ length: 16 }, (_, step) => step === 4 ? [1] : []),
    })!;
    const stored = updateRackEuclid(sequence, 0, { hits: 3 })!;
    expect(stored.steps[4]).toEqual([1]);
    const filled = fillRackPadEuclidean(stored, 0)!;
    expect(filled.steps.flatMap((pads, step) => pads.includes(0) ? [step] : []))
      .toEqual([0, 6, 11]);
    expect(filled.steps[4]).toEqual([1]);
    const swapped = swapRackSequencePads(filled, 0, 2)!;
    expect(swapped.euclid?.[2]).toEqual({ hits: 3, rotation: 0, probability: 100, seed: 1 });
    expect(swapped.euclid?.[0]).toBeUndefined();
  });

  it("settings survive normalize/resize and validate", () => {
    const settings = fillSequencerRowEuclidean(updateSequencerEuclid(base, 0, { hits: 5 }), 0);
    expect(normalizeSequencerSettings(settings)).toEqual(settings);
    expect(isSequencerSettings(settings)).toBe(true);
    expect(isSequencerSettings({ ...settings, rows: [{ ...settings.rows[0],
      euclid: { hits: 99, rotation: 0, probability: 100, seed: 1 } }] })).toBe(false);
    const resized = resizeSequencer(settings, 8);
    expect(resized.rows[0].euclid?.hits).toBe(5);
    expect(resizeSequencer(settings, 4).rows[0].euclid?.hits).toBe(4);
    const rack = fillRackPadEuclidean(updateRackEuclid(undefined, 2, { hits: 5 }), 2)!;
    expect(isRackSequence(rack)).toBe(true);
    expect(normalizeRackSequence(rack)).toEqual(rack);
  });

  it("randomize rolls euclidean rows with settings kept", () => {
    let state = 12345;
    const rng = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648; };
    for (let roll = 0; roll < 50; roll += 1) {
      const settings = randomizeSequencer(base, rng);
      const row = settings.rows[0];
      expect(row.euclid).toBeDefined();
      expect(isEuclidean(row.euclid, settings.length)).toBe(true);
      expect(row.steps.some(Boolean)).toBe(true);
      expect(isSequencerSettings(settings)).toBe(true);
    }
  });
});

describe("project format 73", () => {
  it("round-trips euclidean rows and rack pads, rejected below 73", async () => {
    const { createProjectFile, readProjectFile } = await import("../../src/storage/projectFile");
    const { strFromU8, strToU8, unzipSync, zipSync } = await import("fflate");
    const euclid = { hits: 5, rotation: 1, probability: 80, seed: 42 };
    const sequencerThing = {
      id: "seq", sourceId: "", sourceName: "Sequencer 1", duration: 0, waveform: [],
      position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6, loop: false,
      sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0, mode: "sequencer" as const,
      sequencer: { length: 16, rows: [{ cardId: "missing-card", steps: euclideanSteps(euclid, 16), euclid }] },
    };
    const blob = await createProjectFile([sequencerThing], [], 120);
    const archive = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const manifest = JSON.parse(strFromU8(archive["manifest.json"]));
    expect(manifest.version).toBe(73);
    const restored = await readProjectFile(new File([blob], "euclid.soundthing"));
    expect(restored.soundThings[0].sequencer?.rows[0].euclid).toEqual(euclid);
    // Same manifest claiming format 72 must be rejected, not silently loaded.
    manifest.version = 72;
    archive["manifest.json"] = strToU8(JSON.stringify(manifest));
    await expect(readProjectFile(new File([zipSync(archive)], "old.soundthing")))
      .rejects.toThrow("Euclidean sequencing requires project format 73.");
  });
});
