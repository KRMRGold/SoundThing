import { expect, test } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { defaultDevice, deviceDescendants, deviceRepresentative, macroTargetPosition,
  normalizeDevice, remapDevice, validateDeviceTree } from "../../src/audio/device";
import { defaultFilter } from "../../src/audio/routing";
import { createProjectFile, readProjectFile } from "../../src/storage/projectFile";
import type { AudioSourceRecord, StoredSoundThing } from "../../src/storage/workspace";
import { normalizeStoredSoundThing } from "../../src/storage/workspace";
import { makeToneWav } from "../fixtures/audio";

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 1 }] });
const source: AudioSourceRecord = {
  id: "tone", name: "tone.wav", mimeType: "audio/wav", size: tone.length,
  duration: 1, waveform: [0.25], blob: new Blob([tone], { type: "audio/wav" }),
};
const thing: StoredSoundThing = {
  id: "thing", sourceId: source.id, sourceName: source.name, duration: 1,
  waveform: source.waveform, position: { x: 0, y: 0 }, playbackRate: 1,
  volumeDb: -6, loop: true, sampleStart: 0, sampleEnd: 1, loopStart: 0, loopEnd: 1,
};

function deviceCard() {
  const device = defaultDevice(["thing", "filter"]);
  device.audioInputs = ["filter"];
  device.audioOutputs = ["filter"];
  device.noteInputs = ["thing"];
  device.noteOutputs = ["thing"];
  device.macros[0] = { name: "Brightness", value: 40,
    targets: [{ targetId: "filter", parameter: "cutoff", min: 0, max: 100 }] };
  return device;
}
const routing = {
  filters: [{ id: "filter", name: "Filter 1", position: { x: 600, y: 0 },
    settings: defaultFilter, deviceParentId: "device" }],
  routes: [{ soundId: "thing", filterId: "filter" }],
  masterSends: ["filter"],
};
const cards: StoredSoundThing[] = [
  { ...thing, mode: "device", id: "device", sourceId: "", sourceName: "Dream tone",
    loop: false, device: deviceCard() },
  { ...thing, deviceParentId: "device" },
];

test("macro position sweeps range and invert", () => {
  const macro = { name: "M", value: 25, targets: [] };
  expect(macroTargetPosition(macro, { targetId: "x", parameter: "cutoff", min: 10, max: 90 })).toBe(30);
  expect(macroTargetPosition(macro, { targetId: "x", parameter: "cutoff", min: 10, max: 90, inverted: true })).toBe(70);
});

test("normalize, descendants, representative and remap", () => {
  expect(normalizeDevice({ childIds: ["a", "a"], macros: [] })?.childIds).toEqual(["a"]);
  expect(normalizeDevice({ childIds: "no", macros: [] })).toBeUndefined();
  const nodes = [
    { id: "outer", data: { device: defaultDevice(["inner"]) } },
    { id: "inner", data: { device: defaultDevice(["leaf"]), deviceParentId: "outer" } },
    { id: "leaf", data: { deviceParentId: "inner" } },
    { id: "root", data: {} },
  ];
  expect([...deviceDescendants(nodes, "outer")].sort()).toEqual(["inner", "leaf"]);
  expect(deviceRepresentative(nodes, "leaf", undefined)).toBe("outer");
  expect(deviceRepresentative(nodes, "leaf", "outer")).toBe("inner");
  expect(deviceRepresentative(nodes, "leaf", "inner")).toBe("leaf");
  const remapped = remapDevice(deviceCard(), (id) => `${id}-2`);
  expect(remapped.childIds).toEqual(["thing-2", "filter-2"]);
  expect(remapped.macros[0].targets[0].targetId).toBe("filter-2");
});

test("tree validation catches outside targets and cycles", () => {
  expect(validateDeviceTree([
    { id: "device", device: deviceCard() },
    { id: "thing", deviceParentId: "device" },
    { id: "filter", deviceParentId: "device" },
  ])).toBeUndefined();
  const bad = deviceCard();
  bad.macros[0].targets[0].targetId = "outside";
  expect(validateDeviceTree([
    { id: "device", device: bad },
    { id: "thing", deviceParentId: "device" },
    { id: "filter", deviceParentId: "device" },
    { id: "outside" },
  ])).toMatch(/outside/);
  const cyclic = defaultDevice(["device"]);
  expect(validateDeviceTree([{ id: "device", device: cyclic, deviceParentId: "device" }]))
    .toMatch(/itself|not inside|no valid/);
});

test("device cards normalize as devices, not merged sounds", () => {
  const normalized = normalizeStoredSoundThing(cards[0]);
  expect(normalized.mode).toBe("device");
  expect(normalized.device?.childIds).toEqual(["thing", "filter"]);
  expect(normalized.instrument).toBeUndefined();
});

test("panel layout keeps macro identity through cloning and portable save", async () => {
  const device = deviceCard();
  device.panel = [{ index: 2, kind: "Display" }, { index: 0, kind: "Switch" },
    { index: 1, kind: "Pad" }, { index: 3, kind: "Knob" }];
  const clone = remapDevice(device, id => "copy-" + id);
  expect(clone.panel).toEqual(device.panel);
  expect(clone.macros[0].targets[0].targetId).toBe("copy-filter");
  const archive = await createProjectFile([{ ...cards[0], device }, cards[1]], [source], 120, routing);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(77);
  const restored = await readProjectFile(new File([archive], "panel.soundthing"));
  expect(restored.soundThings[0].device).toEqual(device);
  manifest.version = 76;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "old.soundthing"))).rejects.toThrow(/format 77/);
  device.panel[0].index = 0;
  expect(normalizeDevice(device)?.panel).toBeUndefined();
});

test("nested devices round-trip in format 76 and are rejected below it", async () => {
  const archive = await createProjectFile(cards, [source], 120, routing);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifest = JSON.parse(strFromU8(contents["manifest.json"]));
  expect(manifest.version).toBe(76);
  const restored = await readProjectFile(new File([archive], "device.soundthing"));
  expect(restored.soundThings).toEqual(cards);
  expect(restored.routing?.filters[0].deviceParentId).toBe("device");
  manifest.version = 75;
  contents["manifest.json"] = strToU8(JSON.stringify(manifest));
  await expect(readProjectFile(new File([zipSync(contents)], "old.soundthing")))
    .rejects.toThrow(/format 76|unsupported mode/);
});
