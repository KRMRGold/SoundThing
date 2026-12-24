import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("separate Live Input cards share an interface; utility FX fast-exports", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const context = new AudioContext();
    (window as unknown as { __inputCalls: number }).__inputCalls = 0;
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => [{ kind: "audioinput", deviceId: "iface-1", label: "USB Interface", groupId: "usb" }],
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        (window as unknown as { __inputCalls: number }).__inputCalls++;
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
  await add.selectOption("LiveInput");
  await add.selectOption("LiveInput");
  const first = page.getByRole("article", { name: "Live Input 1", exact: true });
  const second = page.getByRole("article", { name: "Live Input 2", exact: true });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await first.getByLabel("Live input channel").selectOption("left");
  await second.getByLabel("Live input channel").selectOption("right");
  await first.getByRole("button", { name: "Start input", exact: true }).click();
  await second.getByRole("button", { name: "Start input", exact: true }).click();
  await expect(first.getByRole("button", { name: "Stop input", exact: true })).toBeVisible();
  await expect(second.getByRole("button", { name: "Stop input", exact: true })).toBeVisible();
  for (const card of [first, second]) {
    await expect.poll(async () => Number(await card.getByRole("meter", { name: "Live input level" })
      .getAttribute("aria-valuenow"))).toBeGreaterThan(10);
  }
  // Same device: one shared browser stream fanned out by channel.
  expect(await page.evaluate(() => (window as unknown as { __inputCalls: number }).__inputCalls)).toBe(1);
  await page.screenshot({ path: "../../your_files/soundthing-multi-input-cards.png" });

  // Wider fast export: Sequencer -> sound -> Modulation FX renders
  // offline instead of falling back to realtime.
  await dropAudio(page, { name: "fasttone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const sound = page.getByRole("article", { name: "fasttone.wav", exact: true });
  await expect(sound).toBeVisible();
  await add.selectOption("ModulationFx");
  const mod = page.getByRole("article", { name: "Modulation FX 1", exact: true });
  await expect(mod).toBeVisible();
  await sound.locator("details.card-output summary[aria-label='Audio output']").click();
  await sound.getByLabel("Modulation FX 1", { exact: true }).check();
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · fasttone.wav" });
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByLabel("Export bars").selectOption("1");
  await page.getByLabel("Fast render").check();
  const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
  await page.getByRole("button", { name: "Export mix", exact: true }).click();
  await downloadPromise;
  await expect(page.getByText(/Exported mix.*fast render/)).toBeVisible();
  await expect(page.getByText(/Fast render can't do/)).toHaveCount(0);
});
