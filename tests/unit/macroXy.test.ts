import { expect, test } from "vitest";
import {
  defaultMacroXy, macroAssignments, macroTargetPosition, remapMacroXy,
  validMacroXy, type MacroXySettings,
} from "../../src/audio/macroXy";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { StoredSoundThing } from "../../src/storage/workspace";

const settings: MacroXySettings = {
  x: 25, y: 80,
  xTargets: [{ cardId: "filter", parameter: "cutoff", min: 10, max: 90 }],
  yTargets: [{ cardId: "delay", parameter: "mix", min: 0, max: 80, invert: true }],
};

test("axis values sweep each target's Min-Max range, invert flips", () => {
  expect(macroTargetPosition(settings.xTargets[0], 0)).toBe(10);
  expect(macroTargetPosition(settings.xTargets[0], 100)).toBe(90);
  expect(macroTargetPosition(settings.xTargets[0], 50)).toBe(50);
  // Inverted: axis up sweeps max→min.
  expect(macroTargetPosition(settings.yTargets[0], 0)).toBe(80);
  expect(macroTargetPosition(settings.yTargets[0], 100)).toBe(0);
  expect(macroAssignments(settings)).toEqual([
    { cardId: "filter", parameter: "cutoff", position: 30 },
    { cardId: "delay", parameter: "mix", position: 16 },
  ]);
  expect(macroAssignments(defaultMacroXy)).toEqual([]);
});

test("validation rejects bad shapes and unknown parameters", () => {
  expect(validMacroXy(settings)).toBe(true);
  expect(validMacroXy(defaultMacroXy)).toBe(true);
  expect(validMacroXy({ ...settings, x: 101 })).toBe(false);
  expect(validMacroXy({ ...settings, xTargets: [{ cardId: "f", parameter: "nope", min: 0, max: 1 }] })).toBe(false);
  expect(validMacroXy({ ...settings, yTargets: [{ cardId: "", parameter: "mix", min: 0, max: 1 }] })).toBe(false);
  expect(validMacroXy({ ...settings, yTargets: "mix" })).toBe(false);
});

test("remap follows duplicates and drops unknown targets when known is given", () => {
  const remapped = remapMacroXy(settings, (id) => `${id}-copy`);
  expect(remapped.xTargets[0].cardId).toBe("filter-copy");
  const filtered = remapMacroXy(settings, (id) => id, new Set(["filter"]));
  expect(filtered.xTargets).toHaveLength(1);
  expect(filtered.yTargets).toHaveLength(0);
});

test("macro XY settings round-trip through a project file", async () => {
  const card: StoredSoundThing = {
    id: "macro", sourceId: "", sourceName: "Macro XY 1", mode: "empty",
    duration: 0, waveform: [], position: { x: 0, y: 0 },
    playbackRate: 1, volumeDb: -6, loop: false,
    sampleStart: 0, sampleEnd: 0, loopStart: 0, loopEnd: 0,
    macroXy: settings,
  };
  const file = await createProjectFile([card], [], 120);
  const read = await readProjectFile(new File([file], "macro.soundthing"));
  expect(read.soundThings[0].macroXy).toEqual(settings);
});
