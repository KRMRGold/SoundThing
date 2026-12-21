import { expect, test } from "vitest";
import { printChainIds, printTailSeconds, printTerminalIds } from "../../src/audio/printToSound";
import { defaultDelay, defaultFilter } from "../../src/audio/routing";
import { defaultReverb } from "../../src/audio/reverb";

const nodes = [
  { id: "sound", outputEffectIds: ["delay"] },
  { id: "delay", outputEffectIds: ["reverb"] },
  { id: "reverb" },
  { id: "dry", outputEffectIds: ["delay"], masterOutput: true },
  { id: "loopA", outputEffectIds: ["loopB"] },
  { id: "loopB", outputEffectIds: ["loopA"] },
];

test("print terminals follow downstream effects to the end of the chain", () => {
  expect(printTerminalIds(nodes, "sound")).toEqual(["reverb"]);
  expect(printTerminalIds(nodes, "delay")).toEqual(["reverb"]);
  expect(printTerminalIds(nodes, "reverb")).toEqual(["reverb"]);
  expect(printTerminalIds(nodes, "missing")).toEqual([]);
});

test("parallel Master send keeps the dry card as a terminal too", () => {
  expect(printTerminalIds(nodes, "dry")).toEqual(["dry", "reverb"]);
});

test("feedback cycle with no terminal taps the starting card", () => {
  expect(printTerminalIds(nodes, "loopA")).toEqual(["loopA"]);
  expect(printChainIds(nodes, "sound")).toEqual(["sound", "delay", "reverb"]);
});

test("tail estimate covers delay repeats and reverb, ignores bypass", () => {
  expect(printTailSeconds([defaultFilter], 120)).toBe(0);
  const delayTail = printTailSeconds([{ ...defaultDelay, beats: 1, feedback: 50 }], 120);
  expect(delayTail).toBeGreaterThan(2);
  expect(delayTail).toBeLessThanOrEqual(8);
  expect(printTailSeconds([{ ...defaultReverb, impulse: "Concert Hall" }], 120)).toBeCloseTo(3.8);
  expect(printTailSeconds([{ ...defaultReverb, bypass: true }], 120)).toBe(0);
});
