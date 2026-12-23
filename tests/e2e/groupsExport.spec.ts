import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("canvas groups collapse, wire filters count, sequencer fast-exports", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "grouptone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "grouptone.wav", exact: true });
  await expect(card).toBeVisible();
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · grouptone.wav" });
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 10_000 }).toBeGreaterThan(0.01);

  // Put the selected sound card in the Blue group, collapse it, expand.
  await card.locator("strong[title=\"Double-click to rename\"]").click();
  await page.locator("summary", { hasText: "Groups" }).click();
  await page.getByLabel("Put selected cards in group").selectOption("blue");
  await expect(page.getByRole("button", { name: "Collapse group Blue" })).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-groups-export.png" });
  await page.getByRole("button", { name: "Collapse group Blue" }).click();
  await expect(card).toBeHidden();
  await page.getByRole("button", { name: "Expand group Blue" }).click();
  await expect(card).toBeVisible();
  await page.locator("summary", { hasText: "Groups" }).click();

  // Wire filters show counts and toggle by kind.
  await page.locator("summary", { hasText: "Wires" }).click();
  await expect(page.getByLabel("Show audio wires")).toBeChecked();
  await page.getByLabel("Show audio wires").uncheck();
  await expect(page.locator("summary", { hasText: "Wires (5/6)" })).toBeVisible();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.getByLabel("Show audio wires")).toBeChecked();
  await page.locator("summary", { hasText: "Wires" }).click();

  // Fast render now covers Sequencer playback, not just loops.
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByLabel("Export bars").selectOption("1");
  await page.getByLabel("Fast render").check();
  const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
  await page.getByRole("button", { name: "Export mix", exact: true }).click();
  await downloadPromise;
  await expect(page.getByText(/Exported mix.*fast render/)).toBeVisible();
});
