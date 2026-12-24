import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";
import { readProjectFile } from "../../src/storage/projectFile";
import { readFile } from "node:fs/promises";

test("Crossfader changes measured audio before pointer release in overview and full card", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/?demo=1");
  await readyCanvas(page);
  // Demo DJ decks already crossfade bass/hats; add a second
  // Crossfader and assign it to prove a fresh card blends too.
  await page.getByLabel("Add effects or modulation").selectOption("Crossfader");
  const blendCard = page.locator(".blend-card").filter({ hasText: "Crossfader 1" });
  await page.getByRole("button", { name: "Zoom to Crossfader 1" }).click();
  await page.waitForTimeout(400);
  await blendCard.getByLabel("A · Sound card · Demo bass.wav").check();
  await blendCard.getByLabel("B · Sound card · Demo hats.wav").check();
  await page.getByRole("button", { name: "Fit View" }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Zoom Out" }).click();
  await page.getByRole("button", { name: "Zoom Out" }).click();
  await demoOverview(page);
  await page.getByRole("button", { name: "Dismiss demo banner" }).click();
  await page.locator(".card-overview").filter({ hasText: "Demo bass.wav" }).getByText("Play", { exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await expect.poll(rms).toBeGreaterThan(0.005);
  const mute = page.locator(".card-overview").filter({ hasText: "Demo bass.wav" }).getByLabel("Mute");
  await mute.click();
  await expect.poll(rms).toBeLessThan(0.00001);
  await mute.click();
  await expect.poll(rms).toBeGreaterThan(0.005);
  const bypass = page.locator(".card-overview").filter({ hasText: "Filter 1" }).getByText("Bypass");
  await bypass.click();
  await expect(bypass).toHaveAttribute("aria-pressed", "true");
  await bypass.click();
  for (const overview of [true, false]) {
    if (!overview) await page.getByRole("button", { name: "Zoom to Crossfader 1" }).click();
    const slider = overview
      ? page.locator(".card-overview").filter({ hasText: "Crossfader 1" })
          .getByRole("slider", { name: "Overview crossfade", exact: true })
      : blendCard.getByRole("slider", { name: "Crossfade", exact: true });
    await slider.hover();
    const box = (await slider.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 8, y, { steps: 8 });
    await expect(slider).toHaveValue("100");
    await expect.poll(rms).toBeLessThan(0.00001);
    await page.mouse.move(box.x - 8, y, { steps: 10 });
    await expect(slider).toHaveValue("0");
    await expect.poll(rms).toBeGreaterThan(0.005);
    await page.mouse.up();
    await expect(slider).toHaveValue("0");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(slider).toHaveValue("50");
  }
});

test("crossfader assigns multiple sounds and moves members between groups", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await demoOverview(page);
  test.setTimeout(60000);
  await page.locator(".card-overview").filter({ hasText: "Demo bass.wav" }).getByText("Play", { exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await expect.poll(rms).toBeGreaterThan(0.005);
  await page.getByLabel("Add effects or modulation").selectOption("Crossfader");
  await page.getByRole("button", { name: "Fit View" }).click();
  await demoOverview(page);
  await page.getByRole("button", { name: "Zoom to Crossfader 1" }).click();
  const card = page.locator(".blend-card").filter({ hasText: "Crossfader 1" });
  await card.getByLabel("A · Sound card · Demo bass.wav").check();
  await card.getByLabel("B · Sound card · Demo hats.wav").check();
  const blend = card.getByLabel("Crossfade", { exact: true });
  await blend.fill("100");
  await expect.poll(rms).toBeLessThan(0.00001);
  await blend.fill("0");
  await expect.poll(rms).toBeGreaterThan(0.005);
  await blend.fill("25");
  await card.getByLabel("B · Sound card · Demo bass.wav").check();
  await expect(card.getByLabel("A · Sound card · Demo bass.wav")).not.toBeChecked();
  await expect(card.getByLabel("B · Sound card · Demo hats.wav")).toBeChecked();
});

test("scene accepts color, immediate launch and a learned MIDI note", async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    const access = new EventTarget();
    const input = { id: "main", name: "Keyboard", type: "input", state: "connected",
      onmidimessage: null as ((event: { data: Uint8Array }) => void) | null };
    Object.defineProperty(access, "inputs", { value: new Map([["main", input]]) });
    Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: async () => access });
    window.addEventListener("play-scene", () => {
      input.onmidimessage?.({ data: Uint8Array.from([144, 72, 110]) });
      input.onmidimessage?.({ data: Uint8Array.from([128, 72, 0]) });
    });
  });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await demoOverview(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Enable MIDI", exact: true }).click();
  await page.getByRole("button", { name: "Close settings" }).click();
  const bass = page.locator(".card-overview").filter({ hasText: "Demo bass.wav" });
  await bass.getByText("Play", { exact: true }).click();
  await expect(bass.getByText("Stop")).toBeVisible();
  await scenes(page);
  await page.getByText("+ Capture playing").click();
  await page.getByLabel("Settings for Scene 1").click();
  await page.getByLabel("Scene color").selectOption("green");
  await page.getByLabel("Scene launch timing").selectOption("now");
  await page.getByText("Learn MIDI", { exact: true }).click();
  const trigger = () => page.evaluate(() => window.dispatchEvent(new Event("play-scene")));
  await trigger();
  await expect(page.getByText(/note 72/)).toBeVisible();
  await bass.getByText("Stop").click();
  await expect(bass.getByText("Play", { exact: true })).toBeVisible();
  await trigger();
  await expect(bass.getByText("Stop")).toBeVisible();
});

test("scene pads rename, reorder and automatically advance after a bar", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await demoOverview(page);
  const bass = page.locator(".card-overview").filter({ hasText: "Demo bass.wav" });
  const hats = page.locator(".card-overview").filter({ hasText: "Demo hats.wav" });
  await scenes(page);
  for (const tile of [bass, hats]) {
    await tile.getByText("Play", { exact: true }).click();
    await expect(tile.getByText("Stop")).toBeVisible();
    await page.getByText("+ Capture playing").click();
  }
  await page.getByText("Scene 2 · 2").click({ button: "right" });
  await page.getByLabel("Rename scene").fill("Open");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await page.locator(".pad-launch").filter({ hasText: "Open · 2" }).press("Alt+ArrowLeft");
  // Demo pads (Intro/Groove/Full) sit before the captured pair, so one
  // Alt+Left swaps Open ahead of Scene 1 rather than to the front.
  const padNames = await page.locator(".pad-launch").allTextContents();
  expect(padNames.findIndex(name => name.includes("Open")))
    .toBeLessThan(padNames.findIndex(name => name.includes("Scene 1")));
  await page.getByLabel("Settings for Open").click();
  await page.getByLabel("Advance to next scene").selectOption("1");
  await page.getByLabel("Scene launch timing").selectOption("now");
  await page.getByText("Open · 2").click();
  await expect(page.locator(".live-pad[data-queued]").getByText("Scene 1 · 1")).toBeVisible();
  await expect(hats.getByText("Play", { exact: true })).toBeVisible();
  await expect(bass.getByText("Stop")).toBeVisible();
  await expect(page.locator(".live-pad[data-live]")).toContainText("Scene 1");
});

// The demo fit lands near the overview hysteresis midpoint (zoom ~0.40
// at 1440x1000), so whether overview tiles appear depends on the
// runner's font metrics: CI fit just above 0.40 and these tests waited
// forever for .card-overview. Zoom out until the tiles exist instead
// of assuming the fit produced them.
async function demoOverview(page: Page) {
  await expect(page.locator(".react-flow__node")).not.toHaveCount(0);
  await expect(page.locator(".canvas-wrap")).toHaveAttribute("data-fitting-workspace", "false");
  await page.waitForTimeout(300);
  const tile = page.locator(".card-overview").first();
  for (let i = 0; i < 4 && !(await tile.isVisible().catch(() => false)); i++) {
    await page.getByRole("button", { name: "Zoom Out" }).click();
    await page.waitForTimeout(250);
  }
  await expect(tile).toBeVisible();
}

async function scenes(page: Page) {
  const menu = page.getByRole("button", { name: "Scenes", exact: true });
  if (await menu.getAttribute("aria-expanded") !== "true") await menu.click();
}

test("capture a scene, cancel, then switch loops on a bar and save the references", async ({ page }, info) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const tile = (name: string) => page.locator(".card-overview").filter({ hasText: name });
  const bass = tile("Demo bass.wav");
  const hats = tile("Demo hats.wav");
  await bass.getByText("Play", { exact: true }).click();
  await expect(bass.getByText("Stop")).toBeVisible();
  await scenes(page);
  await page.getByLabel("Scene name", { exact: true }).fill("Verse");
  await page.getByText("+ Capture playing").click();
  await expect(page.getByText("Verse · 1")).toBeVisible();
  await hats.getByText("Play", { exact: true }).click();
  await expect(hats.getByText("Stop")).toBeVisible();
  await scenes(page);
  // Give the cancel gesture a full bar, regardless of test runner speed.
  const beat = () => page.evaluate(() => window.__soundthingTest!.masterBeatPhase().beat);
  await page.waitForFunction(() => window.__soundthingTest!.masterBeatPhase().beat % 4 < 0.5);
  await page.getByText("Verse · 1").click();
  await page.locator(".live-pad[data-queued]").getByText("Verse · 1").click({ timeout: 3000 });
  await expect(page.getByText("Verse · 1")).toBeVisible();
  const afterCancel = await beat();
  await page.waitForFunction(start => window.__soundthingTest!.masterBeatPhase().beat >= start + 4, afterCancel);
  await expect(hats.getByText("Stop")).toBeVisible();
  const nextBar = (Math.floor((await beat()) / 4) + 1) * 4;
  await page.getByText("Verse · 1").click();
  await expect(hats.getByText("Play", { exact: true })).toBeVisible();
  expect(await beat()).toBeGreaterThanOrEqual(nextBar - 0.01);
  await expect(bass.getByText("Stop")).toBeVisible();
  await page.getByRole("button", { name: "Stop all" }).click();
  await scenes(page);
  await page.getByText("Verse · 1").click();
  await expect(bass.getByText("Stop")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.001);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  const file = info.outputPath("scene.soundthing");
  await (await download).saveAs(file);
  const project = await readProjectFile(new File([new Uint8Array(await readFile(file))], "scene.soundthing"));
  expect(project.scenes).toHaveLength(4); // demo Intro/Groove/Full + Verse
  expect(project.scenes).toContainEqual({ name: "Verse", cards: [project.soundThings.find(s => s.sourceName === "Demo bass.wav")!.id] });
  await page.reload();
  await readyCanvas(page);
  await scenes(page);
  await expect(page.getByText("Verse · 1")).toBeVisible();
});

test("scene recalls Pattern and Sequencer without doubling the loops and groove they drive", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const running = (name: string) => page.locator(".card-overview").filter({ hasText: name }).getByText("Stop");
  await page.getByRole("button", { name: "Play all" }).click();
  await expect(running("Chain 1")).toBeVisible();
  await expect(running("Sequencer 1")).toBeVisible();
  await expect(running("Demo drums.wav")).toBeVisible();
  await scenes(page);
  await page.getByText("+ Capture playing").click();
  await expect(page.getByText("Scene 1 · 2")).toBeVisible();
  await page.getByRole("button", { name: "Stop all" }).click();
  await expect(running("Chain 1")).toHaveCount(0);
  await scenes(page);
  await page.getByText("Scene 1 · 2").click();
  await expect(running("Chain 1")).toBeVisible();
  await expect(running("Sequencer 1")).toBeVisible();
  await expect(running("Demo drums.wav")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.001);
});

test("Rec from a stopped loop starts playback and arms one layer", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "loop.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const loop = page.getByRole("article", { name: "loop.wav" });
  await loop.getByLabel("Mode", { exact: true }).selectOption("loop");
  await loop.getByRole("button", { name: "Add layer" }).click();
  await expect(loop.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(loop.getByRole("button", { name: "Cancel take" })).toBeVisible();
  await loop.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(loop.getByRole("button", { name: "Cancel take" })).toHaveCount(0);
  await expect(loop.getByRole("button", { name: "Add layer" })).toBeEnabled();
});

test("Scene strip stays open on canvas click, collapses and leaves Record usable", async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await scenes(page);
  await expect(page.getByLabel("Scene name", { exact: true })).toBeVisible();
  await page.locator(".record-menu summary").click();
  await expect.poll(() => page.locator(".record-options").evaluate(el => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.left + 8, r.bottom - 6));
  })).toBe(true);
  await page.locator(".record-menu summary").click();
  await page.mouse.click(680, 300);
  await expect(page.getByLabel("Scene name", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Scenes", exact: true }).click();
  await expect(page.getByLabel("Scene name", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Scenes", exact: true })).toHaveAttribute("aria-expanded", "false");
  const record = page.locator(".record-menu summary");
  await record.click();
  const options = page.locator(".record-options");
  await expect(options).toBeVisible();
  const recordBox = await record.boundingBox();
  const optionsBox = await options.boundingBox();
  expect(optionsBox!.y + optionsBox!.height).toBeLessThanOrEqual(recordBox!.y);
  expect(optionsBox!.y).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: info.outputPath("soundthing-record-scenes.png") });
});

test("scene loop wraps Full to Groove and can hold Full", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await scenes(page);
  await page.getByLabel("Loop scenes").click();
  const pads = page.locator(".live-pad");
  // Button role keeps this unambiguous.
  const start = page.getByRole("button", { name: "Loop start", exact: true });
  await start.dragTo(pads.nth(1));
  await expect(pads.nth(1).locator(".scene-edge.start")).toHaveCount(1);
  await pads.nth(2).locator(".pad-launch").click();
  await expect(page.locator(".live-pad[data-queued]")).toContainText("Groove", { timeout: 10000 });
  await expect(page.locator(".live-pad[data-live]")).toContainText("Groove", { timeout: 10000 });
  await start.press("ArrowRight");
  await expect(pads.nth(2).locator(".scene-edge")).toHaveCount(2);
  await expect(page.locator(".live-pad[data-live]")).toContainText("Full", { timeout: 10000 });
  await expect(page.locator(".live-pad[data-queued]")).toHaveCount(0);
  await page.getByRole("button", { name: "Stop all" }).click();
});

test("demo scenes launch Intro and auto-advance through Groove to Full", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await scenes(page);
  await expect(page.getByText("Intro · 1")).toBeVisible();
  await expect(page.getByText(/2 bars →/).first()).toBeVisible();
  await expect(page.getByText("Groove · 1")).toBeVisible();
  await expect(page.getByText("Full · 2")).toBeVisible();
  await page.getByText("Intro · 1").click();
  // Intro is the nested Chain alone; it sounds, then queues Groove.
  await expect(page.locator(".live-pad[data-live]")).toContainText("Intro", { timeout: 10000 });
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 8000, intervals: [100, 200] }).toBeGreaterThan(0.003);
  await expect(page.locator(".live-pad[data-queued]")).toContainText("Groove", { timeout: 10000 });
  await expect(page.locator(".live-pad[data-live]")).toContainText("Groove", { timeout: 10000 });
  await expect(page.locator(".live-pad[data-queued]")).toContainText("Full", { timeout: 10000 });
  await expect(page.locator(".live-pad[data-live]")).toContainText("Full", { timeout: 10000 });
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 8000, intervals: [100, 200] }).toBeGreaterThan(0.005);
  await page.getByRole("button", { name: "Stop all" }).click();
});

test("pinned card survives scene launch, Stop all still stops it, variation keeps phase", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await demoOverview(page);
  const tile = (name: string) => page.locator(".card-overview").filter({ hasText: name });
  const bass = tile("Demo bass.wav");
  const hats = tile("Demo hats.wav");
  await bass.getByText("Play", { exact: true }).click();
  await expect(bass.getByText("Stop")).toBeVisible();
  await bass.getByLabel("Pin for scenes").click();
  await expect(bass.getByLabel("Pin for scenes")).toHaveAttribute("aria-pressed", "true");
  await hats.getByText("Play", { exact: true }).click();
  await expect(hats.getByText("Stop")).toBeVisible();
  await scenes(page);
  await page.getByText("+ Capture playing").click();
  // Pinned bass is excluded from capture: only hats are in the scene.
  await expect(page.getByText("Scene 1 · 1")).toBeVisible();
  await page.getByLabel("Settings for Scene 1").click();
  await page.getByLabel("Scene launch timing").selectOption("now");
  await hats.getByText("Stop").click();
  await expect(hats.getByText("Play", { exact: true })).toBeVisible();
  await page.getByText("Scene 1 · 1").click();
  await expect(hats.getByText("Stop")).toBeVisible();
  await expect(bass.getByText("Stop")).toBeVisible();
  // Capture both players, then pin bass AFTER capture. The saved pair
  // should still match after a launch with bass protected.
  await bass.getByLabel("Pin for scenes").click();
  await page.getByText("+ Capture playing").click();
  await expect(page.getByText("Scene 2 · 2")).toBeVisible();
  await bass.getByLabel("Pin for scenes").click();
  await page.getByText("Scene 2 · 2").click();
  await expect(page.locator(".live-pad[data-live]")).toContainText("Scene 2", { timeout: 10000 });
  // Stop all overrides the pin.
  await page.getByRole("button", { name: "Stop all" }).click();
  await expect(bass.getByText("Play", { exact: true })).toBeVisible();
  // Variation: unpin, let bass run mid-loop, launch hats-only scene;
  // hats should enter at bass's beat position, not at its start.
  await bass.getByLabel("Pin for scenes").click();
  await bass.getByText("Play", { exact: true }).click();
  await expect(bass.getByText("Stop")).toBeVisible();
  await page.waitForTimeout(1100);
  await scenes(page);
  await page.getByText("Scene 1 · 1").click();
  await expect(hats.getByText("Stop")).toBeVisible();
  await expect(bass.getByText("Play", { exact: true })).toBeVisible();
  await expect.poll(async () => Math.max(...await page.evaluate(() =>
    window.__soundthingTest!.inspectEngine().playing.map(entry => entry.position))),
    { timeout: 4000 }).toBeGreaterThan(0.35);
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.001);
});
