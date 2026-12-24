import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio } from "../fixtures/canvasActions";

const low = makeToneWav({ segments: [{ freq: 110, seconds: 4 }] });
const high = makeToneWav({ segments: [{ freq: 1760, seconds: 4 }] });
const oneSecond = makeToneWav({ segments: [{ freq: 330, seconds: 1 }] });

test("envelope follower opens a filter from another card's loudness", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, [
    { name: "key.wav", mimeType: "audio/wav", buffer: Buffer.from(low) },
    { name: "voice.wav", mimeType: "audio/wav", buffer: Buffer.from(high) },
  ]);
  const key = page.getByRole("article", { name: "key.wav", exact: true });
  const voice = page.getByRole("article", { name: "voice.wav", exact: true });
  await expect(key).toBeVisible();
  await expect(voice).toBeVisible();
  for (const card of [key, voice]) {
    await card.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  }
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  await expect(filter).toBeVisible();
  await filter.getByRole("slider", { name: "Cutoff", exact: true }).press("Home");
  await page.getByRole("button", { name: "Modulator", exact: true }).click();
  await page.getByRole("article", { name: /^LFO \d+$/ }).last().getByRole("button", { name: "Envelope", exact: true }).click();
  const envelope = page.getByRole("article", { name: "Envelope follower 1", exact: true });
  await expect(envelope).toBeVisible();
  await envelope.getByRole("slider", { name: "Gain", exact: true }).press("End");
  await page.getByRole("button", { name: "Fit View" }).click();

  const menu = page.getByRole("menu", { name: "Connect", exact: true });
  // Voice -> Filter (audio), Key -> Envelope (sidechain), Envelope -> Cutoff.
  await voice.getByLabel("Audio output for voice.wav").click();
  await menu.getByRole("menuitemcheckbox", { name: "Filter 1", exact: true }).click();
  await page.keyboard.press("Escape");
  await key.getByLabel("Control output for key.wav").click();
  await menu.getByRole("menuitemcheckbox", { name: "Envelope follower 1", exact: true }).click();
  await page.keyboard.press("Escape");
  await envelope.getByLabel("Modulation output for Envelope follower 1").click();
  await menu.getByLabel("Search connections").fill("cutoff");
  await menu.getByRole("menuitemcheckbox", { name: /Filter 1 · Cutoff/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".control-wire")).toHaveCount(1);
  await expect(page.locator(".modulation-wire")).toHaveCount(1);
  await page.screenshot({ path: "../../your_files/soundthing-envelope-event.png" });

  const band = () => page.evaluate(async () => {
    const hooks = window.__soundthingTest!;
    const spectrum = new Float32Array(hooks.analyser.frequencyBinCount);
    let peak = -Infinity;
    const end = performance.now() + 700;
    while (performance.now() < end) {
      hooks.analyser.getFloatFrequencyData(spectrum);
      const bin = Math.round(1760 * hooks.analyser.fftSize / hooks.context.sampleRate);
      peak = Math.max(peak, spectrum[bin]);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return { peak, rms: hooks.rms(), dominant: hooks.dominantFrequency(),
      cutoff: document.querySelector('[aria-label="Cutoff"]')?.getAttribute("aria-valuetext") };
  });

  // Voice alone through the closed filter: 1760 Hz is buried.
  await voice.getByRole("button", { name: "Play", exact: true }).press("Enter");
  const closed = await band();
  // Key loudness drives the envelope, which opens the cutoff.
  await key.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(async () => Number((await envelope.locator(".envelope-meter-panel span").nth(1).textContent())?.replace("%", "")),
    { timeout: 5_000 }).toBeGreaterThan(50);
  const open = await band();
  expect(open.peak).toBeGreaterThan(closed.peak + 12);
});

test("loop-end event wire toggles another card each cycle", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, [
    { name: "clock.wav", mimeType: "audio/wav", buffer: Buffer.from(oneSecond) },
    { name: "target.wav", mimeType: "audio/wav", buffer: Buffer.from(high) },
  ]);
  const clock = page.getByRole("article", { name: "clock.wav", exact: true });
  const target = page.getByRole("article", { name: "target.wav", exact: true });
  await expect(clock).toBeVisible();
  await expect(target).toBeVisible();
  for (const card of [clock, target]) {
    await card.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  }
  await page.getByRole("button", { name: "Fit View" }).click();
  await clock.getByLabel("Event output for clock.wav").click();
  const menu = page.getByRole("menu", { name: "Connect", exact: true });
  await menu.getByLabel("Search connections").fill("toggle on loop");
  await menu.getByRole("menuitemcheckbox", { name: "target.wav · toggle on loop end", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".event-wire")).toHaveCount(1);

  await clock.getByRole("button", { name: "Play", exact: true }).press("Enter");
  // First wrap (~1s) starts the target; second wrap stops it again.
  await expect(target.getByRole("button", { name: "Stop", exact: true })).toBeVisible({ timeout: 4_000 });
  await expect(target.getByRole("button", { name: "Play", exact: true })).toBeVisible({ timeout: 4_000 });
});
