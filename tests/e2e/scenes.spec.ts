import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";
import { readProjectFile } from "../../src/storage/projectFile";
import { readFile } from "node:fs/promises";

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
  await page.getByText("Verse · Queued").click({ timeout: 3000 });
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
  expect(project.scenes).toEqual([{ name: "Verse", cards: [project.soundThings.find(s => s.sourceName === "Demo bass.wav")!.id] }]);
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
  await expect(running("Pattern 1")).toBeVisible();
  await expect(running("Sequencer 1")).toBeVisible();
  await expect(running("Demo drums.wav")).toBeVisible();
  await scenes(page);
  await page.getByText("+ Capture playing").click();
  await expect(page.getByText("Scene 1 · 2")).toBeVisible();
  await page.getByRole("button", { name: "Stop all" }).click();
  await expect(running("Pattern 1")).toHaveCount(0);
  await scenes(page);
  await page.getByText("Scene 1 · 2").click();
  await expect(running("Pattern 1")).toBeVisible();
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

test("Scenes menu closes on outside click and Record options open upward", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await scenes(page);
  await expect(page.getByLabel("Scene name", { exact: true })).toBeVisible();
  await page.mouse.click(680, 300);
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
  await page.screenshot({ path: "../../your_files/soundthing-record-scenes.png" });
});
