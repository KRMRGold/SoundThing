import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

async function dragKnobUp(page: Page, knob: Locator, pixels = 36) {
  await knob.hover();
  const box = (await knob.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - pixels, { steps: 8 });
}

test("BPM and Beat Offset apply live while dragging, one undo per drag", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, {
    name: "live-loop.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 4 }] })),
  });
  const card = page.getByRole("article", { name: "live-loop.wav", exact: true });
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => page.evaluate(() =>
    window.__soundthingTest!.inspectEngine().playing[0]?.settings.playbackRate)).toBe(1);

  // BPM: value and engine rate move before the mouse is released.
  const bpmKnob = card.getByRole("slider", { name: "BPM", exact: true });
  await dragKnobUp(page, bpmKnob);
  await expect.poll(async () =>
    Number(await card.getByRole("spinbutton", { name: "Playback BPM", exact: true }).inputValue()))
    .toBeGreaterThan(120);
  await expect.poll(() => page.evaluate(() =>
    window.__soundthingTest!.inspectEngine().playing[0]?.settings.playbackRate)).toBeGreaterThan(1);
  await page.mouse.up();
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(card.getByRole("spinbutton", { name: "Playback BPM", exact: true })).toHaveValue("120");
  await expect.poll(() => page.evaluate(() =>
    window.__soundthingTest!.inspectEngine().playing[0]?.settings.playbackRate)).toBe(1);

  // Beat Offset: same live behavior.
  const offsetKnob = card.getByRole("slider", { name: "Beat Offset", exact: true });
  await dragKnobUp(page, offsetKnob);
  await expect.poll(async () => Number(await offsetKnob.inputValue())).toBeGreaterThan(0);
  await page.mouse.up();
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(offsetKnob).toHaveValue("0");
});

test("Recent actions captures played notes and pads into an editable Sequencer", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, [
    { name: "keys.wav", mimeType: "audio/wav",
      buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) },
    { name: "hits.wav", mimeType: "audio/wav",
      buffer: Buffer.from(makeToneWav({ segments: [440, 880].map((freq) => ({ freq, seconds: 1 })) })) },
  ]);
  const keys = page.getByRole("article", { name: "keys.wav", exact: true });
  const hits = page.getByRole("article", { name: "hits.wav", exact: true });
  await expect(hits).toBeVisible();
  await hits.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const rack = page.getByRole("article", { name: "Drum rack hits.wav" });
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("region");
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("2");
  await rack.getByRole("button", { name: "Slice", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();

  // Play two piano notes and two pads, in time-ish.
  await keys.getByRole("button", { name: "Play C4", exact: true }).click();
  await page.waitForTimeout(250);
  await keys.getByRole("button", { name: "Play E4", exact: true }).click();
  await page.waitForTimeout(250);
  await rack.getByRole("button", { name: /^Pad 1,/ }).click();
  await page.waitForTimeout(250);
  await rack.getByRole("button", { name: /^Pad 2,/ }).click();

  await page.getByRole("button", { name: "↺ Moments" }).click();
  await page.getByRole("button", { name: "Recent actions", exact: true }).click();
  const panel = page.getByRole("region", { name: "Recent actions" });
  await expect(panel).toContainText("4 notes/pads · 4 rows");
  await expect(panel).toContainText("keys.wav · C4");
  await expect(panel).toContainText("hits.wav · Pad 1");
  if (process.env.SOUNDTING_SCREENSHOT) {
    await page.screenshot({ path: process.env.SOUNDTING_SCREENSHOT });
  }
  await panel.getByRole("button", { name: "New Sequencer", exact: true }).click();

  const captured = page.getByRole("article", { name: "Sequencer Captured pattern" });
  await expect(captured).toBeVisible();
  await expect(captured.locator(".sequencer-row")).toHaveCount(4);
  await expect(captured).toContainText("keys.wav · E4");
  await expect(captured).toContainText("hits.wav · Pad 2");
  expect(await captured.locator(".step-button[aria-pressed='true']").count()).toBeGreaterThanOrEqual(4);

  // Editable: paint an extra step on the first row.
  const firstRowSteps = captured.locator(".sequencer-row").first().locator(".step-button");
  const wasPressed = await firstRowSteps.nth(8).getAttribute("aria-pressed");
  await firstRowSteps.nth(8).click();
  await expect(firstRowSteps.nth(8)).toHaveAttribute("aria-pressed", wasPressed === "true" ? "false" : "true");

  // And it plays the captured notes/pads audibly.
  await captured.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 5000, intervals: [50, 75, 100] }).toBeGreaterThan(0.01);
  await captured.getByRole("button", { name: "Stop", exact: true }).click();
});
