import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// Takes & comp lanes: Live-tool captures land as take lanes instead
// of replacing the sample; dragging across a lane comps that span
// into what the card plays; lanes persist across reload.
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

  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await blank.getByRole("button", { name: "Live", exact: true }).click();
  const strip = blank.getByRole("group", { name: "Live input", exact: true });
  await strip.getByRole("button", { name: "Start input", exact: true }).click();
  await expect(strip.getByRole("button", { name: "Stop input", exact: true })).toBeVisible();
  await strip.getByRole("button", { name: "Record loop", exact: true }).click();
  const card = page.getByRole("article", { name: "Blank sound print.wav", exact: true });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Recorded Take 1/)).toBeVisible();

  // Second capture through the Live tool becomes Take 2, not a
  // replacement — Take 1 stays as a lane.
  await card.getByRole("button", { name: "Live tool", exact: true }).click();
  const tool = card.getByRole("group", { name: "Live input", exact: true });
  await expect(tool.getByRole("button", { name: "Stop input", exact: true })).toBeVisible();
  await tool.getByRole("button", { name: "Record loop", exact: true }).click();
  await expect(page.getByText(/Recorded Take 2/)).toBeVisible({ timeout: 20_000 });
  await card.getByRole("button", { name: "Live tool", exact: true }).click();

  await card.getByRole("button", { name: "Takes 2", exact: true }).click();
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
  await card.screenshot({ path: "../../your_files/soundthing-takes-comp.png" });

  // The comp plays.
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()))
    .toBeGreaterThan(0.02);
  await card.getByRole("button", { name: "Stop", exact: true }).click();

  // Lanes and comp persist across reload.
  await page.waitForTimeout(1200);
  await page.reload();
  await readyCanvas(page);
  const restored = page.getByRole("article", { name: "Blank sound print.wav", exact: true });
  await expect(restored).toBeVisible();
  await restored.getByRole("button", { name: "Takes 2", exact: true }).click();
  const restoredLanes = restored.getByRole("group", { name: "Takes and comp", exact: true });
  await expect(restoredLanes.getByText("Take 1", { exact: true })).toBeVisible();
  await expect(restoredLanes.getByRole("img", { name: /Comp: Take 2 0–\d+%, Take 1 \d+–\d+%, Take 2/ })).toBeVisible();
});
