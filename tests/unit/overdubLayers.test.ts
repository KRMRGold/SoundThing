import { describe, expect, test } from "vitest";
import { extractLayerDifference, feedbackDecay, isOverdubMode, isOverdubVersion, renderOverdub } from "../../src/audio/overdub";

const rate = 1000;
function buffer(channels: number[][]): AudioBuffer {
  const data = channels.map((channel) => Float32Array.from(channel));
  return {
    sampleRate: rate, length: data[0].length, duration: data[0].length / rate,
    numberOfChannels: data.length, getChannelData: (index: number) => data[index],
  } as AudioBuffer;
}
async function samples(blob: Blob) {
  const view = new DataView(await blob.arrayBuffer());
  const channels = view.getUint16(22, true);
  const frames = (view.byteLength - 44) / (4 * channels);
  return Array.from({ length: channels }, (_, channel) =>
    Array.from({ length: frames }, (_, frame) => view.getFloat32(44 + (frame * channels + channel) * 4, true)));
}
const base = () => buffer([Array(1000).fill(0.4)]);
const take = (value: number, frames = 1000) => [Float32Array.from({ length: frames }, () => value)];

describe("overdub layer modes", () => {
  test("add stacks and layer blob is the take alone", async () => {
    const rendered = renderOverdub(base(), take(0.2), 0, 1, "add")!;
    const [mix] = await samples(rendered.mix);
    const [layer] = await samples(rendered.layer);
    expect(mix[500]).toBeCloseTo(0.6, 5);
    expect(layer[500]).toBeCloseTo(0.2, 5);
    expect(layer).toHaveLength(1000);
    expect(rendered.grownSeconds).toBe(0);
  });

  test("multiply doubles the region, layer on the second copy", async () => {
    const rendered = renderOverdub(base(), take(0.2), 0, 1, "multiply")!;
    const [mix] = await samples(rendered.mix);
    expect(mix).toHaveLength(2000);
    expect(mix[500]).toBeCloseTo(0.4, 5);
    expect(mix[1500]).toBeCloseTo(0.6, 5);
    expect(rendered.grownSeconds).toBe(1);
  });

  test("replace swaps the region audio", async () => {
    const [mix] = await samples(renderOverdub(base(), take(0.2), 0, 1, "replace")!.mix);
    expect(mix[500]).toBeCloseTo(0.2, 5);
  });

  test("feedback decays the old loop under the layer", async () => {
    const [mix] = await samples(renderOverdub(base(), take(0.2), 0, 1, "feedback")!.mix);
    expect(mix[500]).toBeCloseTo(0.4 * feedbackDecay + 0.2, 5);
  });

  test("punch replaces only where the input plays", async () => {
    const half = [Float32Array.from({ length: 1000 }, (_, frame) => frame < 500 ? 0 : 0.2)];
    const [mix] = await samples(renderOverdub(base(), half, 0, 1, "punch")!.mix);
    expect(mix[250]).toBeCloseTo(0.4, 3);
    expect(mix[750]).toBeCloseTo(0.2, 3);
  });

  test("silent take renders nothing; modes validate", () => {
    expect(renderOverdub(base(), take(0), 0, 1)).toBeNull();
    expect(isOverdubMode("punch")).toBe(true);
    expect(isOverdubMode("sideways")).toBe(false);
    expect(isOverdubVersion({ sourceId: "a", layerSourceId: "b", layerMode: "multiply", regionStart: 0, regionEnd: 1 })).toBe(true);
    expect(isOverdubVersion({ sourceId: "a", layerMode: "sideways" })).toBe(false);
  });

  test("extract difference recovers the layer from old projects", async () => {
    const blob = extractLayerDifference(buffer([Array(1000).fill(0.6)]), base(), 0, 1)!;
    const [layer] = await samples(blob);
    expect(layer[500]).toBeCloseTo(0.2, 5);
  });
});
