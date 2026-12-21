import { macroTargetPosition, panelSlots, type DeviceMacro, type DeviceMacroTarget, type DeviceSettings,
  type MacroParameter, type PanelSlot } from "./audio/device";
import type { SoundThingNode } from "./cardTypes";
import { applyParameterPositionToData, macroRangeFor } from "./cardParameters";

// Resolve a macro and all its nested targets in one immutable canvas edit.
export function applyDeviceMacro(current: SoundThingNode[], deviceId: string, index: number, value: number) {
  const byId = new Map(current.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const write = (id: string, macroIndex: number, macroValue: number) => {
    const key = `${id}:${macroIndex}`;
    if (seen.has(key)) return;
    seen.add(key);
    const node = byId.get(id);
    if (!node?.data.device?.macros[macroIndex]) return;
    const macros = node.data.device.macros.map((macro, i) =>
      i === macroIndex ? { ...macro, value: macroValue } : macro);
    byId.set(id, { ...node, data: { ...node.data, device: { ...node.data.device, macros } } });
    for (const target of macros[macroIndex].targets) {
      const position = macroTargetPosition(macros[macroIndex], target);
      const targetNode = byId.get(target.targetId);
      if (!targetNode) continue;
      if ((target.parameter === "macro1" || target.parameter === "macro2"
        || target.parameter === "macro3" || target.parameter === "macro4") && targetNode.data.device) {
        write(target.targetId, Number(target.parameter.slice(5)) - 1, position);
      } else if (target.parameter !== "macro1" && target.parameter !== "macro2"
        && target.parameter !== "macro3" && target.parameter !== "macro4") {
        byId.set(target.targetId, { ...targetNode,
          data: applyParameterPositionToData(targetNode.data, target.parameter, position) });
      }
    }
  };
  write(deviceId, index, Math.max(0, Math.min(100, value)));
  return current.map((node) => byId.get(node.id) ?? node);
}

function editDevice(nodes: SoundThingNode[], id: string, change: (device: DeviceSettings) => DeviceSettings) {
  return nodes.map(node => node.id === id && node.data.device
    ? { ...node, data: { ...node.data, device: change(node.data.device) } }
    : node);
}

export function editDeviceMacro(nodes: SoundThingNode[], id: string, index: number,
  change: (macro: DeviceMacro) => DeviceMacro) {
  return editDevice(nodes, id, device => ({ ...device,
    macros: device.macros.map((macro, i) => i === index ? change(macro) : macro) }));
}

export function withMacroTarget(macro: DeviceMacro, targetId: string, parameter: MacroParameter, position: number) {
  const range = macro.targets.length ? macroRangeFor(position, macro.value) : { min: 0, max: 100 };
  const targets = macro.targets.filter(entry => entry.targetId !== targetId || entry.parameter !== parameter);
  return { ...macro, value: macro.targets.length ? macro.value : position,
    targets: [...targets, { targetId, parameter, ...range }] };
}

export type TargetEdit = Partial<Pick<DeviceMacroTarget, "min" | "max" | "inverted">> | null;

export function changeMacroTarget(nodes: SoundThingNode[], id: string, index: number,
  targetIndex: number, patch: TargetEdit) {
  const macro = nodes.find(node => node.id === id)?.data.device?.macros[index];
  if (!macro?.targets[targetIndex]) return nodes;
  const updated = editDeviceMacro(nodes, id, index, entry => ({
    ...entry,
    targets: patch === null
      ? entry.targets.filter((_, i) => i !== targetIndex)
      : entry.targets.map((target, i) => i === targetIndex ? { ...target, ...patch } : target),
  }));
  return patch === null ? updated : applyDeviceMacro(updated, id, index, macro.value);
}

export function changePanel(nodes: SoundThingNode[], id: string, index: number, change: PanelSlot["kind"] | number) {
  return editDevice(nodes, id, device => {
    const panel = [...panelSlots(device)];
    const from = panel.findIndex(slot => slot.index === index);
    if (from < 0) return device;
    if (typeof change === "number") panel.splice(change, 0, ...panel.splice(from, 1));
    else panel[from] = { index, kind: change };
    const custom = panel.some((slot, i) => slot.index !== i || slot.kind !== "Knob");
    return { ...device, panel: custom ? panel : undefined };
  });
}
