import { describe, expect, it } from "vitest";
import { chainRange, duplicatePatternColumn, normalizePatternSettings,
  patternUsesClipLaunch, updatePatternCellCard, updatePatternColumnRange,
  type PatternSettings } from "../../src/audio/patternCard";
import { defaultDraw, drawBandGains, normalizeDraw, validDraw } from "../../src/audio/creativeFilterSettings";
import { validateRouting } from "../../src/audio/routing";
import { defaultFilter } from "../../src/audio/routing";

const chain: PatternSettings = { rangeStart: 0, rangeEnd: 2, columns: [
  { cells: [{ cardId: "a", beats: 1 }, { cardId: "b", beats: 1 }, { cardId: "c", beats: 1 }], lengthBeats: 3 },
  { cells: [{ cardId: "a", beats: 2 }, { cardId: null, beats: 2 }], lengthBeats: 4 },
] };

describe("chain clip launch", () => {
  it("per-lane range overrides the Chain-wide selection", () => {
    const next = updatePatternColumnRange(chain, 0, 1, 2);
    expect(chainRange(next, next.columns[0])).toEqual({ start: 1, end: 2 });
    expect(chainRange(next, next.columns[1])).toEqual({ start: 0, end: 1 });
    expect(patternUsesClipLaunch(next)).toBe(true);
    const full = updatePatternColumnRange(next, 0, 0, 2);
    expect(full.columns[0].rangeStart).toBeUndefined();
    expect(patternUsesClipLaunch(full)).toBe(false);
  });
  it("normalizes and validates lane ranges", () => {
    const normalized = normalizePatternSettings({ columns: [
      { cells: [{ cardId: "a", beats: 1 }, { cardId: "b", beats: 1 }], lengthBeats: 2, rangeStart: 1, rangeEnd: 9 }] });
    expect(normalized.columns[0]).toMatchObject({ rangeStart: 1, rangeEnd: 1 });
  });
  it("duplicates a lane independently and reconnects missing steps", () => {
    const dup = duplicatePatternColumn(chain, 0);
    expect(dup.columns).toHaveLength(3);
    dup.columns[1].cells[0].beats = 9;
    expect(chain.columns[0].cells[0].beats).toBe(1);
    const reconnected = updatePatternCellCard(chain, 0, 2, "z");
    expect(reconnected.columns[0].cells[2].cardId).toBe("z");
  });
});

describe("draw freeform filter", () => {
  it("morphs band gains between curves", () => {
    expect(drawBandGains(defaultDraw, 0)).toEqual(defaultDraw.a);
    expect(drawBandGains(defaultDraw, 100)).toEqual(defaultDraw.b);
    expect(drawBandGains(defaultDraw, 50)[0]).toBeCloseTo(-5);
  });
  it("validates and normalizes curves", () => {
    expect(validDraw(defaultDraw)).toBe(true);
    expect(validDraw({ ...defaultDraw, a: [0, 1] })).toBe(false);
    expect(normalizeDraw({ a: [99], morph: 250 }).a[0]).toBe(18);
    expect(normalizeDraw({ morph: 250 }).morph).toBe(100);
  });
  it("routes as a filter card", () => {
    const routing = validateRouting({
      filters: [{ id: "f1", name: "Filter 1", position: { x: 0, y: 0 },
        settings: { ...defaultFilter, type: "draw", draw: defaultDraw } }],
      routes: [{ soundId: "s1", filterId: "f1" }],
    }, new Set(["s1"]));
    expect(routing.filters[0].settings.type).toBe("draw");
  });
});

import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";
import type { RoutingGraph } from "../../src/audio/routing";

describe("format 104", () => {
  it("round-trips draw filter + lane clip range, rejected below", async () => {
    const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
    const source = { id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
      duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }) };
    const sound: StoredSoundThing = { id: "sound", sourceId: "tone", sourceName: "tone.wav",
      duration: 1, waveform: [0.25], position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6,
      loop: true, sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1 };
    const chainCard: StoredSoundThing = { ...sound, id: "chain1", sourceId: "", sourceName: "Chain",
      mode: "pattern", pattern: { columns: [
        { cells: [{ cardId: "sound", beats: 1 }, { cardId: "sound", beats: 1 }], lengthBeats: 2, rangeStart: 1, rangeEnd: 1 }] } };
    const routing: RoutingGraph = { filters: [{ id: "f1", name: "Filter 1", position: { x: 300, y: 0 },
      settings: { ...defaultFilter, type: "draw", draw: defaultDraw } }],
      routes: [{ soundId: "sound", filterId: "f1" }] };
    const archive = await createProjectFile([sound, chainCard], [source], 120, routing);
    const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files["manifest.json"]));
    expect(manifest.version).toBe(104);
    const read = await readProjectFile(archive);
    expect(read.routing?.filters[0].settings.type).toBe("draw");
    expect(read.soundThings[1].pattern?.columns[0].rangeStart).toBe(1);
    manifest.version = 103;
    files["manifest.json"] = strToU8(JSON.stringify(manifest));
    await expect(readProjectFile(new Blob([zipSync(files)], { type: "application/zip" })))
      .rejects.toThrow(/format 104/);
  });
});
