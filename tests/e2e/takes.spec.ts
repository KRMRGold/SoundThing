import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// Takes & comp lanes live on the blank sound card (Alex's testing
// ground), not on sample cards: Live-tool captures from it stack as
// take lanes, dragging across a lane comps that span into what the
// card plays, and lanes persist across reload.
test("live captures become take lanes and drag-comping splices them", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const context = new AudioContext();
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => [
        { kind: "audioinput", deviceId: "iface-1", label: "USB Interface", groupId: "usb" },
      ],
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        await context.resume();
        const feed = context.createMediaStreamDestination();
        const oscillator = context.createOscillator();
        oscillator.frequency.value = 440;
        const level = context.createGain();
        level.gain.value = 0.5;
        oscillator.connect(level).connect(feed);
        oscillator.start();
        return feed.stream;
      },
    });
  });
  await page.goto("/");
  await readyCanvas(page);

  // Sample cards (the demo) have no Takes button.
  await expect(page.locator('[data-card-kind="sample"] button', { hasText: /^Takes/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await expect(blank).toHaveAttribute("data-card-kind", "sound");
  // The blank sound card carries Takes before the first capture.
  await blank.getByRole("button", { name: "Takes", exact: true }).click();
  await expect(blank.getByRole("group", { name: "Takes and comp", exact: true }))
    .toContainText("No takes yet");
  await blank.getByRole("button", { name: "Takes", exact: true }).click();
  await blank.getByRole("button", { name: "Live", exact: true }).click();
  const strip = blank.getByRole("group", { name: "Live input", exact: true });
  await strip.getByRole("button", { name: "Start input", exact: true }).click();
  await expect(strip.getByRole("button", { name: "Stop input", exact: true })).toBeVisible();
  await strip.getByRole("button", { name: "Record loop", exact: true }).click();
  const card = page.getByRole("article", { name: "Sound card Blank sound print.wav", exact: true });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Recorded Take 1/)).toBeVisible();
  await expect(card).toHaveAttribute("data-card-kind", "sound");
  await expect(card.getByText("Sound card", { exact: true })).toBeVisible();
  // Lanes auto-open on the sound card after the first capture.
  await expect(card.getByRole("group", { name: "Takes and comp", exact: true })).toBeVisible();

  // Second capture through the Live tool becomes Take 2, not a
  // replacement — Take 1 stays as a lane.
  await card.getByRole("button", { name: "Live tool", exact: true }).click();
  const tool = card.getByRole("group", { name: "Live input", exact: true });
  await expect(tool.getByRole("button", { name: "Stop input", exact: true })).toBeVisible();
  await tool.getByRole("button", { name: "Record loop", exact: true }).click();
  await expect(page.getByText(/Recorded Take 2/)).toBeVisible({ timeout: 20_000 });
  await card.getByRole("button", { name: "Live tool", exact: true }).click();

  await expect(card.getByRole("button", { name: "Takes 2", exact: true })).toHaveAttribute("aria-pressed", "true");
  const lanes = card.getByRole("group", { name: "Takes and comp", exact: true });
  await expect(lanes).toBeVisible();
  await expect(lanes.getByText("Take 1", { exact: true })).toBeVisible();
  await expect(lanes.getByText("Take 2", { exact: true })).toBeVisible();
  await expect(lanes.getByRole("img", { name: /Comp: Take 2 0–100%/ })).toBeVisible();

  // Drag the first half of Take 1 into the comp.
  const lane = lanes.getByRole("slider", { name: /Take 1 lane/ });
  const box = await lane.boundingBox();
  if (!box) throw new Error("Take 1 lane has no box");
  await page.mouse.move(box.x + box.width * 0.02, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText(/Comp updated/)).toBeVisible({ timeout: 20_000 });
  await expect(lanes.getByRole("img", { name: /Comp: Take 2 0–\d+%, Take 1 \d+–\d+%, Take 2/ })).toBeVisible();
  // Option C layout: small comp waveform strip, tall lanes, sample-card
  // editing controls tucked away while Takes is open.
  await expect(card).toHaveClass(/has-takes/);
  await expect(card).toHaveClass(/takes-open/);
  await expect(card).not.toHaveClass(/sample-card/);
  const waveBox = await card.locator(".waveform-editor").boundingBox();
  if (!waveBox) throw new Error("comp waveform has no box");
  expect(waveBox.height).toBeLessThanOrEqual(70);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await expect(card.getByRole("button", { name: "Trim silence", exact: true })).toBeHidden();
  await expect(card.getByRole("button", { name: "Make drum rack", exact: true })).toBeHidden();
  await expect(card.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await card.screenshot({ path: "../../your_files/soundthing-takes-sound-card.png" });

  // Lane audition hears a take solo without changing the comp.
  const compBefore = await lanes.getByRole("img", { name: /Comp:/ }).getAttribute("aria-label");
  await lanes.getByRole("button", { name: "Audition Take 1", exact: true }).click();
  await expect(page.getByText(/Auditioning Take 1/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()))
    .toBeGreaterThan(0.02);
  await lanes.getByRole("button", { name: "Audition Take 1", exact: true }).click();
  await expect(lanes.getByRole("img", { name: /Comp:/ })).toHaveAttribute("aria-label", compBefore!);

  // Keyboard comping: focus Take 2's lane, Shift+arrows select a
  // span, Enter comps it in.
  const lane2 = lanes.getByRole("slider", { name: /Take 2 lane/ });
  await lane2.focus();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Comp updated|Comp is/)).toBeVisible({ timeout: 20_000 });

  // The comp plays.
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()))
    .toBeGreaterThan(0.02);
  await card.getByRole("button", { name: "Stop", exact: true }).click();

  // Lanes and comp persist across reload.
  await page.waitForTimeout(1200);
  await page.reload();
  await readyCanvas(page);
  const restored = page.getByRole("article", { name: "Sound card Blank sound print.wav", exact: true });
  await expect(restored).toBeVisible();
  await restored.getByRole("button", { name: "Takes 2", exact: true }).click();
  const restoredLanes = restored.getByRole("group", { name: "Takes and comp", exact: true });
  await expect(restoredLanes.getByText("Take 1", { exact: true })).toBeVisible();
  await expect(restoredLanes.getByRole("img", { name: /Comp:.*Take 1/ })).toBeVisible();
});
