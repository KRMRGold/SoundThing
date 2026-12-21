import { test, expect } from "vitest";
import { defaultDevice, panelSlots, macroTargetPosition } from "../../src/audio/device";
import { applyDeviceMacro, changeMacroTarget, changePanel, withMacroTarget } from "../../src/deviceControls";
import type { SoundThingNode, SoundThingData } from "../../src/cardTypes";

const node = (id: string, data: Partial<SoundThingData>) => ({ id, data } as SoundThingNode);

test("nested macro edits reach the sound in the same immutable update", () => {
  const outer = defaultDevice(["inner"]);
  const inner = defaultDevice(["tone"]);
  outer.macros[0] = withMacroTarget(outer.macros[0], "inner", "macro2", 75);
  inner.macros[1] = withMacroTarget(inner.macros[1], "tone", "pan", 75);
  const nodes = [node("outer", { device: outer }), node("inner", { device: inner, deviceParentId: "outer" }),
    node("tone", { sourceId: "audio", deviceParentId: "inner", pan: .5 }), node("other", {})];
  const updated = changeMacroTarget(nodes, "outer", 0, 0, { inverted: true });
  expect(updated[1].data.device?.macros[1].value).toBe(25);
  expect(updated[2].data.pan).toBe(-.5);
  expect(updated[3]).toBe(nodes[3]);
  expect(nodes[2].data.pan).toBe(.5);
  expect(inner.macros[1].value).toBe(75);
  const disconnected = changeMacroTarget(updated, "outer", 0, 0, null);
  expect(applyDeviceMacro(disconnected, "outer", 0, 100)[2]).toBe(updated[2]);
});

test("adding a second macro target keeps its initial value", () => {
  const first = withMacroTarget(defaultDevice().macros[0], "one", "pan", 80);
  const second = withMacroTarget(first, "two", "width", 10);
  expect(macroTargetPosition(second, second.targets[1])).toBeCloseTo(10);
  expect(second.value).toBe(80);
});

test("restoring the default panel leaves legacy device settings intact", () => {
  const nodes = [node("d", { device: defaultDevice() })];
  const moved = changePanel(changePanel(nodes, "d", 0, "Pad"), "d", 0, 3);
  expect(panelSlots(moved[0].data.device!)[3]).toEqual({ index: 0, kind: "Pad" });
  const restored = changePanel(changePanel(moved, "d", 0, 0), "d", 0, "Knob");
  expect(restored[0].data.device?.panel).toBeUndefined();
});
