import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// B: Live strip on a sound card. C: Live tool on a blank card whose
// Record loop take lands on the same card, turning it into a sample
// card with the strip still there for playing over the take.
test("blank Live tool records onto itself, then Live strip plays over the sample", async ({ page }) => {
  test.setTimeout(90_000);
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
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());

  // C: blank card, Live tool beside Draw/Record/Tone/Noise/File.
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await expect(blank).toBeVisible();
  await blank.getByRole("button", { name: "Live", exact: true }).click();
  await expect(blank.getByRole("button", { name: "Live", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  const strip = blank.getByRole("group", { name: "Live input", exact: true });
  await expect(strip).toBeVisible();
  await strip.getByRole("button", { name: "Start input", exact: true }).click();
  const meter = strip.getByRole("meter", { name: "Live input level" });
  await expect.poll(async () => Number(await meter.getAttribute("aria-valuenow")))
    .toBeGreaterThan(10);
  // Monitor off by default: meter moves, master stays silent.
  await page.waitForTimeout(400);
  expect(await rms()).toBeLessThan(0.01);
  const monitor = strip.getByRole("button", { name: "Monitor", exact: true });
  await expect(monitor).toHaveAttribute("aria-pressed", "false");
  await monitor.click();
  await expect.poll(rms).toBeGreaterThan(0.05);
  await monitor.click();
  await expect.poll(rms).toBeLessThan(0.01);

  // Record loop with Monitor off: silent capture, take lands on this
  // same card and it becomes a sample card.
  await strip.getByRole("button", { name: "Record loop", exact: true }).click();
  await page.waitForTimeout(700);
  expect(await rms()).toBeLessThan(0.01);
  const card = page.getByRole("article", { name: "Blank sound print.wav", exact: true });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Recorded onto this card/)).toBeVisible();
  await expect(blank).toHaveCount(0);

  // B: the strip is still on the card, stream still running, and
  // Monitor plays the live source over the recorded sample.
  const liveStrip = card.getByRole("group", { name: "Live input", exact: true });
  await expect(liveStrip).toBeVisible();
  await expect(liveStrip.getByRole("button", { name: "Stop input", exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await liveStrip.getByRole("button", { name: "Monitor", exact: true }).click();
  await expect.poll(rms).toBeGreaterThan(0.05);
  await card.screenshot({ path: "../../your_files/soundthing-live-strip.png" });

  // Record loop from the strip spawns a print beside the card.
  await liveStrip.getByRole("button", { name: "Monitor", exact: true }).click();
  await liveStrip.getByRole("button", { name: "Record loop", exact: true }).click();
  const printed = page.getByRole("article", { name: "Blank sound print print.wav", exact: true });
  await expect(printed).toBeVisible({ timeout: 20_000 });

  // Live settings persist across reload; Monitor comes back off.
  await page.waitForTimeout(1200);
  await page.reload();
  await readyCanvas(page);
  const restored = page.getByRole("article", { name: "Blank sound print.wav", exact: true });
  await expect(restored).toBeVisible();
  const restoredStrip = restored.getByRole("group", { name: "Live input", exact: true });
  await expect(restoredStrip).toBeVisible();
  await expect(restoredStrip.getByRole("button", { name: "Monitor", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  await expect(restoredStrip.getByRole("button", { name: "Start input", exact: true })).toBeVisible();
});
