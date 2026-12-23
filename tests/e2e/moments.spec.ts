import { expect, test } from "@playwright/test";

test("Moments sits beside Record with Recent audio/actions tabs", async ({ page }) => {
  await page.goto("/");
  const transport = page.getByRole("group", { name: "Transport" });
  const record = transport.locator("summary.record-button");
  const moments = transport.getByRole("button", { name: "↺ Moments" });
  await expect(record).toBeVisible();
  await expect(moments).toBeVisible();
  // Moments is the next transport control after Record.
  const recordBox = (await record.boundingBox())!;
  const momentsBox = (await moments.boundingBox())!;
  expect(momentsBox.x).toBeGreaterThan(recordBox.x);
  expect(Math.abs(momentsBox.y - recordBox.y)).toBeLessThan(8);

  // Record only records now: no Recent entries behind it.
  await record.click();
  await expect(page.locator(".record-options").getByRole("button", { name: /Recent/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
  await record.click();

  // Moments opens on Recent audio, tab highlighted.
  await moments.click();
  await expect(moments).toHaveAttribute("aria-pressed", "true");
  const panel = page.getByRole("region", { name: "Moments" });
  await expect(panel).toBeVisible();
  const audioTab = panel.getByRole("button", { name: "Recent audio", exact: true });
  const actionsTab = panel.getByRole("button", { name: "Recent actions", exact: true });
  await expect(audioTab).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("region", { name: "Recent audio" })).toBeVisible();
  const audioBg = await audioTab.evaluate((el) => getComputedStyle(el).backgroundColor);
  const actionsBg = await actionsTab.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(audioBg).not.toBe(actionsBg);

  // Switch to Recent actions; highlight moves.
  await actionsTab.click();
  await expect(actionsTab).toHaveAttribute("aria-pressed", "true");
  await expect(audioTab).toHaveAttribute("aria-pressed", "false");
  await expect(panel.getByRole("region", { name: "Recent actions" })).toBeVisible();
  if (process.env.SOUNDTING_SCREENSHOT) {
    await page.screenshot({ path: process.env.SOUNDTING_SCREENSHOT });
  }

  // Moments toggles the panel closed; reopening remembers the tab.
  await moments.click();
  await expect(panel).toHaveCount(0);
  await expect(moments).toHaveAttribute("aria-pressed", "false");
  await moments.click();
  await expect(page.getByRole("region", { name: "Moments" })
    .getByRole("button", { name: "Recent actions", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
});

test("Paired capture: Sound + pattern grabs audio and played notes together", async ({ page }) => {
  const { makeToneWav } = await import("../fixtures/audio");
  const { dropAudio, readyCanvas } = await import("../fixtures/canvasActions");
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, {
    name: "paired-keys.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })),
  });
  const keys = page.getByRole("article", { name: "paired-keys.wav", exact: true });
  await expect(keys).toBeVisible();
  // Play the instrument: audio goes to the mix, notes to Recent actions.
  await keys.getByRole("button", { name: "Play C4", exact: true }).click();
  await page.waitForTimeout(300);
  await keys.getByRole("button", { name: "Play E4", exact: true }).click();
  await page.waitForTimeout(300);

  await page.getByRole("button", { name: "↺ Moments" }).click();
  const panel = page.getByRole("region", { name: "Moments" });
  await panel.getByRole("group", { name: "Paired audio and MIDI capture" })
    .getByRole("button", { name: "2 bars", exact: true }).click();

  // Both halves land side by side and Moments closes.
  await expect(page.getByRole("article", { name: "Paired take 2 bars", exact: true })).toBeVisible();
  const pattern = page.getByRole("article", { name: "Sequencer Captured pattern" });
  await expect(pattern).toBeVisible();
  await expect(pattern).toContainText("paired-keys.wav");
  await expect(panel).toHaveCount(0);
  if (process.env.SOUNDTING_SCREENSHOT) {
    await page.screenshot({ path: process.env.SOUNDTING_SCREENSHOT });
  }
});
