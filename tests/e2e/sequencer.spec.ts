import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

async function expectRms(page: Page, above: boolean) {
  await expect.poll(async () => {
    const rms = await page.evaluate(() => window.__soundthingTest!.rms());
    return above ? rms > 0.01 : rms < 0.001;
  }, { timeout: 5000, intervals: [50, 75, 100] }).toBe(true);
}

test("rack groove loops, pads play live over it, sequencer row triggers and mutes, state persists", async ({ page }) => {
  test.setTimeout(60_000); // long multi-flow test; 30s default flakes under parallel load
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
  await dropAudio(page, {
    name: "two-hits.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [440, 880].map((freq) => ({ freq, seconds: 2 })) })),
  });
  await page.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const rack = page.getByRole("article", { name: "Drum rack two-hits.wav" });
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("region");
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("2");
  await rack.getByRole("button", { name: "Slice", exact: true }).click();

  // Pad 1 on every beat of its own 16-step groove.
  for (const step of [1, 5, 9, 13]) {
    await rack.getByRole("button", { name: `Pad 1 step ${step}`, exact: true }).click();
    await expect(rack.getByRole("button", { name: `Pad 1 step ${step}`, exact: true }))
      .toHaveAttribute("aria-pressed", "true");
  }
  await rack.getByRole("button", { name: "Play rack sequence", exact: true }).click();
  await expect(rack.getByRole("button", { name: "Stop rack sequence", exact: true })).toBeVisible();
  await expectRms(page, true);
  await expect(rack.locator(".step-current")).toHaveCount(1);

  // Pads stay playable live over the looping groove.
  await rack.getByRole("button", { name: /^Pad 2,/ }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()))
    .toBeGreaterThan(0.01);
  await expect(rack.getByRole("button", { name: "Stop rack sequence", exact: true })).toBeVisible();

  await rack.getByRole("button", { name: "Stop rack sequence", exact: true }).click();
  await expectRms(page, false);

  // Sequencer card: channel-rack row triggers the rack groove.
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await expect(sequencer).toContainText("Sequencer 1");
  await sequencer.getByLabel("Add row").selectOption({ label: "Drum rack · two-hits.wav" });
  await expect(sequencer.locator(".sequencer-row")).toHaveCount(1);
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await expectRms(page, true);
  await expect(sequencer.locator(".step-current").first()).toBeVisible();

  // Row mute silences the groove it started.
  await sequencer.getByRole("button", { name: "Mute two-hits.wav row", exact: true }).click();
  await expectRms(page, false);
  await sequencer.getByRole("button", { name: "Mute two-hits.wav row", exact: true }).click();
  await expectRms(page, true);

  // Panic stops sequencers too.
  await page.getByRole("button", { name: "Panic", exact: true }).click();
  await expect(sequencer.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expectRms(page, false);

  // Autosave persistence: groove steps and the row survive a reload.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restoredRack = page.getByRole("article", { name: "Drum rack two-hits.wav" });
  await expect(restoredRack.getByRole("button", { name: "Pad 1 step 1", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".sequencer-card .sequencer-row")).toHaveCount(1);
});
