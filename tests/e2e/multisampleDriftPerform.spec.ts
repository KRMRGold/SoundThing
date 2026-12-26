import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

async function frequencyNear(page: Page, target: number) {
  await expect.poll(() => page.evaluate((pitch) => {
    const analyser = window.__soundthingTest!;
    return analyser.rms() > 0.01 && Math.abs(analyser.dominantFrequency() - pitch) < pitch * 0.06;
  }, target), { timeout: 8000 }).toBe(true);
}

test("multisample zones play their own sample, base sample outside zones", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, { name: "base.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 261.63, seconds: 4 }] })) });
  const card = page.getByRole("article", { name: "base.wav", exact: true });
  const multisample = card.getByRole("region", { name: "Multisample" });
  await expect(multisample).toBeVisible();
  await expect(multisample.getByText("One sample per key range")).toBeVisible();

  const chooser = page.waitForEvent("filechooser");
  await multisample.getByRole("button", { name: "Add sample" }).click();
  await (await chooser).setFiles({ name: "Piano_C3.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 130.81, seconds: 4 }] })) });
  await expect(multisample.getByText(/1 zone/)).toBeVisible();
  await expect(multisample.getByText(/F♯2–F♯3 · root C3|F#2–F#3 · root C3/)).toBeVisible();

  // C3 is inside the zone: the zone sample sounds at its own root.
  await card.getByRole("button", { name: "Play C3", exact: true }).click();
  await frequencyNear(page, 130.81);

  // C5 is outside every zone: the base sample sounds, pitched up.
  await page.waitForTimeout(4200);
  await card.getByRole("button", { name: "Play C5", exact: true }).click();
  await frequencyNear(page, 523.25);

  // Zones persist across reload.
  await page.waitForTimeout(1800);
  await page.reload();
  await readyCanvas(page);
  const reopened = page.getByRole("article", { name: "base.wav", exact: true });
  await expect(reopened.getByRole("region", { name: "Multisample" }).getByText(/1 zone/)).toBeVisible();
});

test("drifting loop rate wanders and returns when drift turns off", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, { name: "loop.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 4 }] })) });
  const card = page.getByRole("article", { name: "loop.wav", exact: true });
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  const drift = card.getByRole("button", { name: "Drift", exact: true });
  await drift.click();
  await expect(drift).toHaveAttribute("aria-pressed", "true");
  await card.getByLabel("Drift amount").fill("3");
  await card.getByLabel("Drift period").fill("4");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();

  const factors = new Set<number>();
  await expect.poll(async () => {
    const driftMap = await page.evaluate(() =>
      (window.__soundthingTest!.inspectEngine() as { drift?: Record<string, number> }).drift ?? {});
    for (const factor of Object.values(driftMap)) factors.add(Math.round(factor * 10000));
    return factors.size;
  }, { timeout: 10000 }).toBeGreaterThan(3);
  expect([...factors].some((factor) => Math.abs(factor - 10000) > 20)).toBe(true);

  await drift.click();
  await expect(drift).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => page.evaluate(() =>
    Object.keys((window.__soundthingTest!.inspectEngine() as { drift?: Record<string, number> }).drift ?? {}).length))
    .toBe(0);
});

test("custom perform page builds, works and persists", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const transport = page.locator("footer.statusbar").getByRole("group", { name: "Transport", exact: true });
  await transport.getByRole("button", { name: "Perform", exact: true }).click();
  const perf = page.getByRole("dialog", { name: "Performance page" });
  await perf.getByRole("tab", { name: "Custom" }).click();
  await expect(perf.getByText(/Build your own page/)).toBeVisible();
  await perf.getByRole("button", { name: "Add pad" }).click();
  await perf.getByRole("button", { name: "Add slider" }).click();
  await perf.getByRole("button", { name: "Add XY" }).click();
  await expect(perf.getByText(/3 controls/)).toBeVisible();
  await perf.getByRole("button", { name: "Done" }).click();

  // Tempo slider moves the master BPM readout.
  await perf.getByLabel("Tempo", { exact: true }).fill("0.75");
  await expect(perf.locator(".perf-bpm")).toHaveText("190 BPM");
  // XY X slider is live too.
  await perf.getByRole("slider", { name: "XY X" }).fill("0.25");
  await expect(perf.getByRole("slider", { name: "XY X" })).toHaveValue("0.25");

  await page.waitForTimeout(1800);
  await page.goto("/");
  await readyCanvas(page);
  // Perform mode itself persists across reload; only open if closed.
  if (!await perf.isVisible()) {
    await transport.getByRole("button", { name: "Perform", exact: true }).click();
  }
  await perf.getByRole("tab", { name: "Custom" }).click();
  await expect(perf.getByText(/3 controls/)).toBeVisible();
  await expect(perf.locator(".perf-bpm")).toHaveText("190 BPM");
});
