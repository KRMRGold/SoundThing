import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("remainders: bus, strum, LFO envelope/smooth, port labels, knob hold, fast export", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "loop.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "loop.wav", exact: true });
  await expect(card).toBeVisible();
  await card.getByLabel("Mode").selectOption("loop");

  // Bus card from the Add menu, route the loop through it.
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Bus");
  const bus = page.locator(".bus-card");
  await expect(bus).toBeVisible();
  await expect(bus.getByLabel("Bus state")).toContainText("group level");
  // Port kind labels are visible without hovering.
  const label = await page.evaluate(() => {
    const element = document.querySelector(".audio-port");
    return element ? getComputedStyle(element, "::after").content : "missing";
  });
  expect(label).toContain("audio");
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const busCheck = card.getByRole("checkbox", { name: "Bus 1", exact: true });
  if (!(await busCheck.isChecked())) await busCheck.press("Space");
  await summary.press("Enter");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.02);
  // Bus level down: group gets quieter.
  await bus.getByRole("slider", { name: "Level", exact: true }).press("Home");
  await expect.poll(rms, { timeout: 15_000 }).toBeLessThan(0.01);
  await bus.getByRole("slider", { name: "Level", exact: true }).press("0");

  // Note Player Strum mode + velocity knob.
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("NotePlayer");
  const player = page.locator(".noteFx-card");
  await expect(player).toBeVisible();
  await player.getByRole("button", { name: "Strum", exact: true }).click();
  await expect(player.getByRole("button", { name: "Strum", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(player.getByLabel("Note FX state")).toContainText("strum");
  await expect(player.getByRole("slider", { name: "Velocity", exact: true })).toBeVisible();

  // LFO envelope shape + Smooth knob.
  await page.getByRole("button", { name: "Modulator", exact: true }).click();
  const lfo = page.locator(".modulation-card");
  await expect(lfo).toBeVisible();
  await lfo.getByLabel("LFO shape").selectOption("envelope");
  await expect(lfo.getByRole("slider", { name: "Smooth", exact: true })).toBeVisible();
  await lfo.getByRole("slider", { name: "Smooth", exact: true }).press("End");

  // Knob hold: bookmark Bus Level at 0 dB, move it, hold H, release.
  const level = bus.getByRole("slider", { name: "Level", exact: true });
  await level.click({ modifiers: ["Alt"] });
  await level.press("Home");
  await expect(level).toHaveValue("-60");
  await level.evaluate((element) => (element as HTMLElement).blur());
  await page.keyboard.down("h");
  await expect(level).toHaveValue("0");
  await page.keyboard.up("h");
  await expect(level).toHaveValue("-60");
  await level.press("0");

  await page.screenshot({ path: "../../your_files/soundthing-remainders.png" });

  // Fast render export: 4 bars offline, non-silent WAV, quick.
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByLabel("Export bars").selectOption("4");
  await page.getByLabel("Fast render").check();
  const started = Date.now();
  const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
  await page.getByRole("button", { name: "Export mix", exact: true }).click();
  const download = await downloadPromise.catch(async (error) => {
    const body = await page.locator("body").innerText();
    throw new Error(`no download; page says: ${body.slice(-600)}`, { cause: error });
  });
  expect(Date.now() - started).toBeLessThan(6_000);
  await expect(page.getByText(/Exported mix.*fast render/)).toBeVisible();
  const bytes = await readFile((await download.path())!);
  const decoded = await page.evaluate(async (data) => {
    const context = new AudioContext();
    const audio = await context.decodeAudioData(new Uint8Array(data).buffer);
    let peak = 0;
    for (const sample of audio.getChannelData(0)) peak = Math.max(peak, Math.abs(sample));
    return { duration: audio.duration, peak };
  }, [...bytes]);
  expect(decoded.duration).toBeGreaterThan(7.9);
  expect(decoded.peak).toBeGreaterThan(0.05);
});

test("saved device drags from Files onto the canvas", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "dev.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 330, seconds: 1 }] })) });
  const card = page.getByRole("article", { name: "dev.wav", exact: true });
  await expect(card).toBeVisible();
  await card.click();
  await page.getByRole("button", { name: "Create Device", exact: true }).click();
  const device = page.locator(".device-card");
  await expect(device).toBeVisible();
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await page.getByRole("button", { name: "Save device", exact: true }).click();
  const entry = page.locator(".files-devices-list .files-entry").first();
  await expect(entry).toBeVisible();
  await expect(entry).toHaveAttribute("draggable", "true");
  const before = await page.locator(".device-card").count();
  await entry.evaluate((element) => {
    const transfer = new DataTransfer();
    element.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: transfer }));
    const canvas = document.querySelector(".canvas-wrap")!;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }));
  });
  await expect(page.locator(".device-card")).toHaveCount(before + 1);
});
