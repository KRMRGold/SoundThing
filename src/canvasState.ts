import type { SoundThingData, SoundThingNode } from "./cardTypes";
import type { DeviceSettings } from "./audio/device";

// Cursor moves change the rendered node only. Actual edits still propagate.
export function sameCardContent(a: SoundThingData, b: SoundThingData) {
  if (a === b) return true;
  if (a.sequenceStep === b.sequenceStep && a.patternCells === b.patternCells) return false;
  const fields = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof SoundThingData)[]);
  fields.delete("sequenceStep");
  fields.delete("patternCells");
  for (const key of fields) if (a[key] !== b[key]) return false;
  return true;
}

// Walk up from active cards. Shared ancestors are visited only once.
export function playingDevices(nodes: readonly SoundThingNode[]) {
  const playing = new Set<string>();
  const parents = new Map(nodes.map(node => [node.id, node.data.deviceParentId]));
  for (const { data } of nodes) {
    if (!data.playing && !data.sequencePlaying) continue;
    let id = data.deviceParentId;
    while (id && !playing.has(id)) {
      playing.add(id);
      id = parents.get(id);
    }
  }
  return playing;
}

export const cleanDeviceRefs = (nodes: SoundThingNode[]): SoundThingNode[] => {
  const ids = new Set(nodes.map((node) => node.id));
  const parents = new Map(nodes.map(node => [node.id, node.data.deviceParentId]));
  return nodes.map((node) => {
    let data = node.data;
    if (data.deviceParentId && !ids.has(data.deviceParentId)) {
      data = { ...data, deviceParentId: undefined };
    }
    if (data.device) {
      const keep = (list: string[]) => list.filter((id) => ids.has(id));
      const device: DeviceSettings = {
        childIds: data.device.childIds.filter(id => parents.get(id) === node.id),
        macros: data.device.macros.map((macro) => ({ ...macro,
          targets: macro.targets.filter((target) => ids.has(target.targetId)) })),
        audioInputs: keep(data.device.audioInputs), audioOutputs: keep(data.device.audioOutputs),
        noteInputs: keep(data.device.noteInputs), noteOutputs: keep(data.device.noteOutputs),
        modulationOutputs: keep(data.device.modulationOutputs),
        ...(data.device.panel && { panel: data.device.panel }),
      };
      if (JSON.stringify(device) !== JSON.stringify(data.device)) data = { ...data, device };
    }
    return data === node.data ? node : { ...node, data };
  });
};
