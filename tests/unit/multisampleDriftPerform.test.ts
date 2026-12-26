import { describe, expect, it } from "vitest";
import {
  assignMultisampleRanges, matchingMultisampleZones, normalizeMultisampleZones,
  rootNoteFromName, type MultisampleZone,
} from "../../src/audio/multisample";
import { driftFactor, normalizeLoopDrift } from "../../src/audio/drift";
import { normalizePerformWidgets } from "../../src/performWidgets";
import { referencedSourceIds, remapSources } from "../../src/storage/sourceReferences";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import { normalizeStoredSoundThing } from "../../src/storage/workspace";

const zone = (id: string, rootNote: number, extra: Partial<MultisampleZone> = {}): MultisampleZone => ({
  id, name: id, sourceId: `src-${id}`, sourceName: `${id}.wav`, rootNote,
  lowNote: rootNote - 6, highNote: rootNote + 6, lowVelocity: 1, highVelocity: 127,
  duration: 2, start: 0, end: 2, volumeDb: 0, ...extra,
});

describe("multisample zones", () => {
  it("reads roots from file names", () => {
    expect(rootNoteFromName("Piano_C3.wav")).toBe(48);
    expect(rootNoteFromName("bass-F#2-soft.wav")).toBe(42);
    expect(rootNoteFromName("pad_Db4.wav")).toBe(61);
    expect(rootNoteFromName("loop-120bpm.wav")).toBeUndefined();
  });

  it("splits ranges at root midpoints", () => {
    const zones = assignMultisampleRanges([zone("hi", 72), zone("lo", 48), zone("mid", 60)]);
    expect(zones.map((entry) => [entry.lowNote, entry.rootNote, entry.highNote])).toEqual([
      [36, 48, 54], [55, 60, 66], [67, 72, 84],
    ]);
  });

  it("matches by key and velocity together, layering overlaps", () => {
    const zones = [
      zone("soft", 60, { lowVelocity: 1, highVelocity: 64 }),
      zone("hard", 60, { lowVelocity: 65, highVelocity: 127 }),
      zone("layer", 60),
    ];
    expect(matchingMultisampleZones(zones, 60, 0.3).map((entry) => entry.id)).toEqual(["soft", "layer"]);
    expect(matchingMultisampleZones(zones, 60, 1).map((entry) => entry.id)).toEqual(["hard", "layer"]);
    expect(matchingMultisampleZones(zones, 30, 1)).toEqual([]);
  });

  it("normalizes and drops malformed zones", () => {
    expect(normalizeMultisampleZones([{ id: "x" }])).toBeUndefined();
    expect(normalizeMultisampleZones([zone("a", 60, { lowNote: 90, highNote: 10 })])?.[0])
      .toMatchObject({ lowNote: 60, highNote: 60 });
  });

  it("keeps zone audio referenced and remapped", () => {
    const card = { sourceId: "base", multisample: [zone("a", 60)] };
    expect([...referencedSourceIds([card])].sort()).toEqual(["base", "src-a"]);
    expect(remapSources(card, new Map([["src-a", "new-a"]])).multisample?.[0].sourceId).toBe("new-a");
  });
});

describe("drifting loops", () => {
  it("wanders within amount and differs by seed", () => {
    const drift = { enabled: true, amountPercent: 1, periodSeconds: 20, seed: 7 };
    for (let t = 0; t < 200; t += 0.7) {
      expect(Math.abs(driftFactor(drift, t) - 1)).toBeLessThanOrEqual(0.0101);
    }
    const other = { ...drift, seed: 99 };
    const differs = [0, 3, 9, 17, 31].some((t) =>
      Math.abs(driftFactor(drift, t) - driftFactor(other, t)) > 0.001);
    expect(differs).toBe(true);
    expect(driftFactor({ ...drift, enabled: false }, 10)).toBe(1);
    expect(normalizeLoopDrift({ enabled: true, amountPercent: 99 })?.amountPercent).toBe(3);
  });
});

describe("custom perform widgets", () => {
  it("normalizes widgets and drops malformed ones", () => {
    expect(normalizePerformWidgets([
      { id: "1", kind: "pad", label: "Bass", action: "card:abc" },
      { id: "2", kind: "nope", label: "Bad" },
      { kind: "slider", label: "No id" },
    ])).toEqual([{ id: "1", kind: "pad", label: "Bass", action: "card:abc" }]);
  });

  it("round-trips zones, drift and widgets through a project file", async () => {
    const source = (id: string) => ({
      id, name: `${id}.wav`, mimeType: "audio/wav", size: 12, duration: 2,
      waveform: [0.5], blob: new Blob([new Uint8Array([82, 73, 70, 70, 36, 0, 0, 0, 87, 65, 86, 69])]),
    });
    const card = normalizeStoredSoundThing({
      id: "card-1", sourceId: "base", sourceName: "base.wav", duration: 2,
      waveform: [0.5], position: { x: 0, y: 0 }, playbackRate: 1, volumeDb: -6,
      loop: true, sampleStart: 0, sampleEnd: 2, loopStart: 0, loopEnd: 2,
      mode: "sound", multisample: [zone("a", 60)],
      drift: { enabled: true, amountPercent: 0.8, periodSeconds: 30, seed: 42 },
    } as never);
    const widgets = [{ id: "w1", kind: "xy" as const, label: "Blend",
      xParameter: "crossfade", yParameter: "tempo" }];
    const file = await createProjectFile([card], [source("base"), source("src-a")],
      120, undefined, undefined, undefined, undefined, undefined, undefined, undefined, widgets);
    const imported = await readProjectFile(new File([file], "test.soundthing"));
    expect(imported.soundThings[0].multisample?.[0].rootNote).toBe(60);
    expect(imported.soundThings[0].drift).toEqual(
      { enabled: true, amountPercent: 0.8, periodSeconds: 30, seed: 42 });
    expect(imported.performWidgets).toEqual(widgets);
    expect(imported.audioSources.map((entry) => entry.id).sort()).toEqual(["base", "src-a"]);
  });
});
