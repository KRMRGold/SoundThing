import { parameterRegistry, type ParameterId } from "./modulation";

// Dream Synth / nested devices: a device is a front-panel card whose
// constituent cards stay real nodes in the same flat graph (so audio,
// routing, scenes and undo keep working unchanged). Children carry a
// deviceParentId; only the level being viewed is rendered. External
// wires still land on the real internal endpoints — the device card's
// ports are the exposed entry/exit cards recorded here.

export type MacroParameter = ParameterId | "macro1" | "macro2" | "macro3" | "macro4";

export type DeviceMacroTarget = {
  targetId: string;
  parameter: MacroParameter;
  /** Normalized 0..100 positions the macro sweeps between. */
  min: number;
  max: number;
  inverted?: boolean;
};

export type DeviceMacro = {
  name: string;
  /** 0..100 */
  value: number;
  targets: DeviceMacroTarget[];
};

export const panelKinds = ["Knob", "Switch", "Pad", "Display"] as const;
export type PanelSlot = { index: number; kind: typeof panelKinds[number] };

export function panelSlots(device: DeviceSettings): PanelSlot[] {
  return device.panel ?? device.macros.map((_, index) => ({ index, kind: "Knob" }));
}

export type DeviceSettings = {
  panel?: PanelSlot[];
  childIds: string[];
  macros: DeviceMacro[];
  /** Internal effect cards external audio wires land on. */
  audioInputs: string[];
  /** Internal cards whose audio leaves the device. */
  audioOutputs: string[];
  /** Internal playable cards external notes land on. */
  noteInputs: string[];
  /** Internal playable cards whose notes leave the device. */
  noteOutputs: string[];
  /** Internal modulators exposed on the modulation-out port. */
  modulationOutputs: string[];
};

export const macroCount = 4;
export const defaultMacroNames = ["Brightness", "Echo", "Decay", "Space"];

export function defaultDevice(childIds: string[] = []): DeviceSettings {
  return {
    childIds: [...childIds],
    macros: defaultMacroNames.map((name) => ({ name, value: 50, targets: [] })),
    audioInputs: [], audioOutputs: [], noteInputs: [], noteOutputs: [], modulationOutputs: [],
  };
}

const clamp100 = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback;

function idList(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0))]
    : [];
}

export function isMacroParameter(value: unknown): value is MacroParameter {
  return typeof value === "string"
    && (Object.hasOwn(parameterRegistry, value) || /^macro[1-4]$/.test(value));
}

export function normalizeDevice(value: unknown): DeviceSettings | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Partial<DeviceSettings>;
  if (!Array.isArray(raw.childIds) || !Array.isArray(raw.macros)) return undefined;
  const macros = Array.from({ length: macroCount }, (_, index) => {
    const macro = raw.macros?.[index] as Partial<DeviceMacro> | undefined;
    const targets = Array.isArray(macro?.targets) ? macro.targets.flatMap((target) => {
      if (!target || typeof target !== "object") return [];
      const entry = target as Partial<DeviceMacroTarget>;
      if (typeof entry.targetId !== "string" || !entry.targetId || !isMacroParameter(entry.parameter)) return [];
      return [{
        targetId: entry.targetId,
        parameter: entry.parameter,
        min: clamp100(entry.min, 0),
        max: clamp100(entry.max, 100),
        ...(entry.inverted === true && { inverted: true }),
      }];
    }) : [];
    return {
      name: typeof macro?.name === "string" && macro.name.trim()
        ? macro.name.trim().slice(0, 32) : defaultMacroNames[index],
      value: clamp100(macro?.value, 50),
      targets,
    };
  });
  const panel = raw.panel;
  const validPanel = Array.isArray(panel) && panel.length === macroCount
    && panel.every(slot => slot && Number.isInteger(slot.index) && slot.index >= 0
      && slot.index < macroCount && panelKinds.includes(slot.kind))
    && new Set(panel.map(slot => slot.index)).size === macroCount;
  return {
    childIds: idList(raw.childIds),
    macros,
    audioInputs: idList(raw.audioInputs),
    audioOutputs: idList(raw.audioOutputs),
    noteInputs: idList(raw.noteInputs),
    noteOutputs: idList(raw.noteOutputs),
    modulationOutputs: idList(raw.modulationOutputs),
    ...(validPanel && { panel: panel.map(({ index, kind }) => ({ index, kind })) }),
  };
}

export function isDeviceSettings(value: unknown): value is DeviceSettings {
  return normalizeDevice(value) !== undefined
    && JSON.stringify(normalizeDevice(value)) === JSON.stringify(value);
}

/** Normalized 0..100 position a macro value drives one target to. */
export function macroTargetPosition(macro: DeviceMacro, target: DeviceMacroTarget): number {
  const at = Math.max(0, Math.min(100, macro.value)) / 100;
  const swept = target.inverted ? 1 - at : at;
  return target.min + (target.max - target.min) * swept;
}

export type DeviceNodeLike = {
  id: string;
  data: { device?: DeviceSettings; deviceParentId?: string };
};

/** Every descendant id of a device (children, nested devices, theirs…). */
export function deviceDescendants<T extends DeviceNodeLike>(nodes: readonly T[], deviceId: string): Set<string> {
  const found = new Set<string>();
  const pending = [deviceId];
  while (pending.length) {
    const parent = pending.pop()!;
    for (const node of nodes) {
      if (node.data.deviceParentId !== parent || found.has(node.id)) continue;
      found.add(node.id);
      if (node.data.device) pending.push(node.id);
    }
  }
  return found;
}

/** Ancestor device ids for a card, nearest first. Cycle-safe. */
export function deviceAncestors<T extends DeviceNodeLike>(nodes: readonly T[], id: string): string[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const chain: string[] = [];
  const seen = new Set([id]);
  let parent = byId.get(id)?.data.deviceParentId;
  while (parent && !seen.has(parent)) {
    seen.add(parent);
    chain.push(parent);
    parent = byId.get(parent)?.data.deviceParentId;
  }
  return chain;
}

/**
 * The card representing `id` at the viewed level (`openId` undefined =
 * outer canvas): itself when it lives at that level, otherwise the
 * ancestor device that does. Undefined when it lives deeper than the
 * view without an ancestor there (shouldn't happen in a valid tree).
 */
export function deviceRepresentative<T extends DeviceNodeLike>(
  nodes: readonly T[], id: string, openId: string | undefined,
): string | undefined {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  let current: string | undefined = id;
  const seen = new Set<string>();
  while (current && !seen.has(current)) {
    seen.add(current);
    const node = byId.get(current);
    if (!node) return undefined;
    if ((node.data.deviceParentId ?? undefined) === openId) return current;
    current = node.data.deviceParentId;
  }
  return undefined;
}

/** Remap every id reference inside device settings through `remap`. */
export function remapDevice(device: DeviceSettings, remap: (id: string) => string): DeviceSettings {
  return {
    childIds: device.childIds.map(remap),
    macros: device.macros.map((macro) => ({
      ...macro,
      targets: macro.targets.map((target) => ({ ...target, targetId: remap(target.targetId) })),
    })),
    audioInputs: device.audioInputs.map(remap),
    audioOutputs: device.audioOutputs.map(remap),
    noteInputs: device.noteInputs.map(remap),
    noteOutputs: device.noteOutputs.map(remap),
    modulationOutputs: device.modulationOutputs.map(remap),
    ...(device.panel && { panel: device.panel.map(slot => ({ ...slot })) }),
  };
}

/**
 * Validate the device tree over stored cards: parents are devices,
 * childIds match parent pointers, no cycles, macro targets and ports
 * point at descendants. Returns an error message or undefined.
 */
export function validateDeviceTree(
  cards: readonly { id: string; device?: DeviceSettings; deviceParentId?: string }[],
): string | undefined {
  const byId = new Map(cards.map((card) => [card.id, card]));
  if (byId.size !== cards.length) return "This project contains duplicate card IDs.";
  for (const card of cards) {
    if (card.deviceParentId !== undefined) {
      const parent = byId.get(card.deviceParentId);
      if (!parent?.device) return "A card inside a device has no valid parent device.";
      if (!parent.device.childIds.includes(card.id)) {
        return "A device does not list one of its cards.";
      }
    }
    if (!card.device) continue;
    const descendants = deviceDescendants(
      cards.map((entry) => ({ id: entry.id, data: entry })), card.id);
    for (const childId of card.device.childIds) {
      if (byId.get(childId)?.deviceParentId !== card.id) {
        return "A device lists a card that is not inside it.";
      }
    }
    const exposed = [...card.device.audioInputs, ...card.device.audioOutputs,
      ...card.device.noteInputs, ...card.device.noteOutputs, ...card.device.modulationOutputs,
      ...card.device.macros.flatMap((macro) => macro.targets.map((target) => target.targetId))];
    if (exposed.some((id) => !descendants.has(id))) {
      return "A device port or macro points outside the device.";
    }
    // Cycle check: the device must not be its own descendant.
    if (descendants.has(card.id)) return "A device cannot contain itself.";
  }
  return undefined;
}
