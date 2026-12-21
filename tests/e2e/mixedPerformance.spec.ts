import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
import { expect, test } from "@playwright/test";
import { projectAction, readyCanvas } from "../fixtures/canvasActions";

test("mixed performance survives portable save and reopen", async ({ page, browser }, info) => {
  test.setTimeout(120000);
  await page.goto("/");
  await readyCanvas(page);
  // Build a repeatable fixture through the dev server's actual project writer.
  const download = page.waitForEvent("download");
  await page.evaluate(async () => {
    const load = (path: string) => import(path);
    const { buildDemoWorkspace } = await load("/src/demoProject.ts");
    const { createProjectFile } = await load("/src/storage/projectFile.ts");
    const { defaultSynth } = await load("/src/audio/synth.ts");
    const { defaultTape } = await load("/src/audio/tape.ts");
    const sources: import("../../src/storage/workspace").AudioSourceRecord[] = [];
    const demo = await buildDemoWorkspace(async (blob: Blob, name: string) => {
      const id = crypto.randomUUID();
      const buffer = await window.__soundthingTest!.context.rawContext.decodeAudioData(await blob.arrayBuffer());
      const duration = buffer.duration, waveform = [.25];
      sources.push({ id, name, mimeType: "audio/wav", size: blob.size, blob, duration, waveform });
      return { sourceId: id, sourceName: name, duration, waveform };
    });
    const graph = demo.routing;
    // Nest the demo instrument while keeping the live routes to its real endpoints.
    const inner = demo.soundThings.find((card: { id: string }) => card.id === "demo-device");
    const outer = structuredClone(inner);
    outer.id = "outer-device";
    outer.sourceName = "Performance instrument";
    outer.device.childIds = [inner.id];
    outer.device.panel = ["Display", "Knob", "Switch", "Pad"].map((kind, index) => ({ index, kind }));
    inner.deviceParentId = outer.id;
    demo.soundThings.push(outer);
    const arp = demo.soundThings.find((s: {id: string}) => s.id === "demo-arp");
    arp.playheads.push({ ...arp.playheads[0], pan: -60, speed: 1 }, { ...arp.playheads[0], pan: 0, speed: .75 });
    arp.overdubMode = "multiply";
    arp.overdubs = [{ sourceId: arp.sourceId, layerSourceId: sources[0].id, layerMode: "add" }];
    demo.soundThings[0].scenePinned = true;
    // Append to the demo's own effects: replacing graph.tapes would
    // delete demo-tape while its hats route still points at it, and
    // portable save rightly rejects the dangling connection.
    graph.synths = [...(graph.synths ?? []), { id: "keys", settings: defaultSynth, name: "Synth 1", position: { x: 600, y: 2200 } }];
    graph.tapes = [...(graph.tapes ?? []), { id: "tape", settings: defaultTape, name: "Tape 2", position: { x: 1200, y: 2200 } }];
    graph.recorders.push({ ...graph.recorders[0], id: "deck2", name: "Recorder 2", position: { x: 0, y: 2200 } });
    graph.routes.push({ soundId: "demo-hats", filterId: "deck2" }, { soundId: "keys", filterId: "tape" });
    const file = await createProjectFile(demo.soundThings, sources, 120, graph, undefined, undefined, undefined, demo.scenes);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = "fixture.soundthing";
    a.click();
  });
  const open = async (target: typeof page, path: string) => {
    const picker = target.waitForEvent("filechooser");
    await projectAction(target, "Open project");
    await (await picker).setFiles(path);
    await expect(target.locator('[data-id="deck2"]')).toHaveCount(1, { timeout: 15000 });
  };
  await open(page, (await (await download).path())!);
  await page.getByRole("button", { name: "Play all", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(.001);
  const profiler = process.env.PROFILE_MIX ? await page.context().newCDPSession(page) : null;
  if (profiler) {
    await profiler.send("Profiler.enable");
    await profiler.send("Profiler.start");
    await profiler.send("Performance.enable");
  }
  const baseline = await profiler?.send("Performance.getMetrics");
  const metrics = await page.evaluate(async () => {
    const path = "/src/audio/cardMixer.ts";
    const { synthNote, getRecorderEngine } = await import(path);
    const decks = ["demo-recorder","deck2"].map(getRecorderEngine);
    const notes = [48, 52, 55, 59, 62, 67];
    decks.forEach(deck => deck.record(0));
    notes.forEach(note => synthNote("keys", note, .6, true));
    const start = performance.now();
    let last = start, worst = 0, frames = 0, silent = 0;
    while (last - start < 5000) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const now = performance.now();
      worst = Math.max(worst, now - last);
      last = now;
      frames++;
      if (window.__soundthingTest!.rms() < .0001) silent++;
    }
    decks.forEach(deck => deck.stop());
    notes.forEach(note => synthNote("keys", note, .6, false));
    return { fps: frames * 1000 / (last - start), worst, silent, frames };
  });
  console.log("Mixed playback", metrics);
  if (profiler && baseline) {
    const { metrics: after } = await profiler.send("Performance.getMetrics");
    const { profile } = await profiler.send("Profiler.stop");
    console.log("Main thread", after.filter(m => ["TaskDuration","LayoutDuration","RecalcStyleDuration","ScriptDuration"].includes(m.name))
      .map(m => [m.name, m.value - baseline.metrics.find(b => b.name === m.name)!.value]));
    console.log("CPU samples", profile.nodes.sort((a,b) => (b.hitCount ?? 0) - (a.hitCount ?? 0)).slice(0,10)
      .map(n => [n.callFrame.functionName, n.hitCount, n.callFrame.url.split("/").at(-1)?.split("?")[0]]));
    await profiler.detach();
  }
  expect(metrics.silent).toBeLessThan(metrics.frames / 2);
  await page.getByRole("button", { name: "Stop all" }).click();
  // Save immediately after Stop. The app must wait for both final blocks.
  const save = page.waitForEvent("download");
  await projectAction(page, "Save");
  const path = info.outputPath("mixed.soundthing");
  await (await save).saveAs(path);
  const files = unzipSync(await readFile(path));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  const arp = manifest.soundThings.find((s: { id: string }) => s.id === "demo-arp");
  expect(arp.playheads).toHaveLength(3);
  expect(arp.overdubMode).toBe("multiply");
  expect(arp.overdubs[0].layerSourceId).toBeTruthy();
  expect(manifest.soundThings.find((s: { id: string }) => s.id === "demo-bass").scenePinned).toBe(true);
  const tracks = manifest.routing.recorders.map((deck: { settings: { tracks: { sourceId: string }[] } }) =>
    deck.settings.tracks[0].sourceId);
  expect(new Set(tracks).size).toBe(2);
  expect(tracks.every(Boolean)).toBe(true);
  const fresh = await browser.newPage();
  try {
    await fresh.goto("/");
    await readyCanvas(fresh);
    await open(fresh, path);
    await expect.poll(() => fresh.evaluate(async () => {
      const path = "/src/audio/cardMixer.ts";
      const { getRecorderEngine } = await import(path);
      return ["demo-recorder","deck2"].every(id => getRecorderEngine(id)?.trackPeaks(0)?.some((p: number) => p > 0));
    }), { timeout: 12000 }).toBe(true);
    for (const id of ["outer-device","keys","tape","demo-resonator","demo-sequencer"]) await expect(fresh.locator('[data-id="' + id + '"]')).toHaveCount(1);
    await fresh.getByRole("button", { name: "Play all", exact: true }).click();
    await expect.poll(() => fresh.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(.001);
    await expect.poll(() => fresh.evaluate(() => window.__soundthingTest!.inspectEngine().playing
      .find(v => v.id === "demo-arp")?.settings.playheads?.length), { timeout: 12000 }).toBe(3);
    await fresh.getByRole("button", { name: "Stop all" }).click();
    const counts = () => fresh.evaluate(async () => {
      const path = "/src/audio/cardMixer.ts";
      return (await import(path)).inspectMixerCounts();
    });
    const loaded = await counts();
    expect(loaded.effects).toBeGreaterThanOrEqual(6);
    await fresh.locator(".react-flow__pane").click({ position: { x: 10, y: 10 } });
    for (let cycle = 0; cycle < 3; cycle++) {
      await fresh.keyboard.press("Control+a");
      await fresh.keyboard.press("Delete");
      const empty = { effects: 0, channels: 0, controls: 0, taps: 0, destinations: 0 };
      await expect.poll(counts).toEqual(empty);
      await fresh.keyboard.press("Control+z");
      await expect.poll(async () => (await counts()).effects).toBe(loaded.effects);
      await fresh.keyboard.press("Control+Shift+z");
      await expect.poll(counts).toEqual(empty);
      await fresh.keyboard.press("Control+z");
      await expect.poll(async () => (await counts()).effects).toBe(loaded.effects);
    }
    await fresh.getByRole("button", { name: "Play all", exact: true }).click();
    await expect.poll(() => fresh.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(.001);
  } finally { await fresh.close(); }
});
