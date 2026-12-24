import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test("live input records silently without Monitor, monitors through a filter, Mute kills monitor", async ({ page }) => {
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
  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await add.selectOption("Filter");
  await expect(page.getByRole("article", { name: "Filter 1", exact: true })).toBeVisible();
  await add.selectOption("LiveInput");
  const live = page.getByRole("article", { name: "Live Input 1", exact: true });
  await expect(live).toBeVisible();
  // Source-only card: audio out, no audio in.
  await expect(live.locator("[data-handleid='audio-out']")).toHaveCount(1);
  await expect(live.locator("[data-handleid='audio-in']")).toHaveCount(0);

  // Wire into the filter via the Output picker.
  await live.locator("details.card-output summary[aria-label='Audio output']").click();
  await live.getByLabel("Filter 1", { exact: true }).check();

  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await live.getByRole("button", { name: "Start input", exact: true }).click();
  const meter = live.getByRole("meter", { name: "Live input level" });
  await expect.poll(async () => Number(await meter.getAttribute("aria-valuenow")))
    .toBeGreaterThan(10);
  // Monitor off by default: meter moves, master stays silent.
  await page.waitForTimeout(400);
  expect(await rms()).toBeLessThan(0.01);

  // Record loop / Print to Sound work without Monitor: capture feeds
  // the Filter silently — master stays silent while it records, and
  // the printed card still lands with the processed signal.
  const monitor = live.getByRole("button", { name: "Monitor", exact: true });
  await expect(monitor).toHaveAttribute("aria-pressed", "false");
  await expect(live.getByRole("button", { name: "Print to Sound", exact: true })).toBeEnabled();
  await live.getByRole("button", { name: "Record loop", exact: true }).click();
  await page.waitForTimeout(700);
  expect(await rms()).toBeLessThan(0.01);
  await expect(monitor).toHaveAttribute("aria-pressed", "false");
  const printed = page.getByRole("article", { name: "Live Input 1 print.wav", exact: true });
  await expect(printed).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Printed Live Input 1 print\.wav/)).toBeVisible();
  expect(await rms()).toBeLessThan(0.01);
  await page.screenshot({ path: "../../your_files/soundthing-live-input-silent-capture.png" });

  await monitor.click();
  await expect(monitor).toHaveAttribute("aria-pressed", "true");
  await expect.poll(rms).toBeGreaterThan(0.05);

  // Only two sources: any mic/line input, or tab audio. No Guitar tab —
  // Mic / Line already takes any incoming audio raw.
  await expect(live.getByRole("button", { name: "Guitar", exact: true })).toHaveCount(0);
  await expect(live.getByRole("button", { name: "Mic / Line", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(live.getByRole("button", { name: "Tab audio", exact: true })).toBeVisible();
  await expect.poll(rms).toBeGreaterThan(0.05);

  await live.screenshot({ path: "../../your_files/soundthing-live-input.png" });

  // Mute kills the monitor (and the flag), stream stays open.
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await expect(monitor).toHaveAttribute("aria-pressed", "false");
  await expect.poll(rms).toBeLessThan(0.01);
  await expect(live.getByRole("button", { name: "Stop input", exact: true })).toBeVisible();

  // Reload: card + source persist, monitor stays off.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restored = page.getByRole("article", { name: "Live Input 1", exact: true });
  await expect(restored).toBeVisible();
  await expect(restored.getByRole("button", { name: "Mic / Line", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(restored.getByRole("button", { name: "Monitor", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
});
