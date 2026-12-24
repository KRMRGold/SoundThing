import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio } from "../fixtures/canvasActions";

const wav = makeToneWav({ segments: [{ freq: 440, seconds: 6 }] });
const masterRms = (page: Page) => page.evaluate(() => window.__soundthingTest!.rms());

test("emergency mute, true-peak ceiling, meters and runaway auto-mute", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await dropAudio(page, { name: "safety-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const sound = page.getByRole("article", { name: "safety-tone.wav", exact: true });
  await expect(sound).toBeVisible();
  const footer = page.locator("footer.statusbar");
  const mute = footer.getByRole("button", { name: "Emergency mute" });
  await expect(mute).toHaveText("Mute");
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await expect(footer.locator(".master-limiter-ceiling output")).toHaveText("-1 dBTP");

  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.01);

  // Meters report measured true peak and loudness with units.
  const meters = footer.getByRole("button", { name: "Master meters" });
  await expect(meters).toContainText("dBTP");
  await expect(meters).toContainText("LUFS-M");
  await expect(meters).not.toContainText("-∞");
  await meters.click();
  const panel = page.getByRole("dialog", { name: "Master meter details" });
  await expect(panel).toContainText("True peak");
  await expect(panel).toContainText("RMS");
  await expect(panel).toContainText("Digital levels only");
  await page.screenshot({ path: "test-results/audio-safety.png" });
  await page.keyboard.press("Escape");

  // Mute is the stop-everything button (no separate Panic button):
  // engaging it silences the output and stops the card; unmuting
  // only reopens the output, Play restarts the sound.
  await expect(footer.getByRole("button", { name: "Panic", exact: true })).toHaveCount(0);
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => masterRms(page), { timeout: 3000 }).toBeLessThan(0.002);
  await expect(sound.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => masterRms(page), { timeout: 3000 }).toBeGreaterThan(0.01);

  // True-peak ceiling: drive the master hard into a -12 dBTP ceiling
  // and the audible RMS stays at/below that ceiling.
  await sound.getByRole("slider", { name: "Level", exact: true }).fill("6");
  await footer.locator(".master-volume").getByRole("slider", { name: "Volume" }).fill("12");
  await footer.getByLabel("Master limiter ceiling").fill("-12");
  await page.waitForTimeout(600);
  expect(await masterRms(page)).toBeLessThan(0.3);
  await expect(meters).not.toContainText("-∞");

  // Runaway: ceiling back to 0 with everything pinned trips the
  // safety mute on its own, which also stops the source, so the
  // output goes calm and deliberate unmute works.
  await footer.getByLabel("Master limiter ceiling").fill("0");
  await expect(mute).toHaveText("Muted — feedback", { timeout: 8000 });
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => masterRms(page), { timeout: 3000 }).toBeLessThan(0.002);
  await expect(sound.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await page.waitForTimeout(900);
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await expect(mute).toHaveText("Mute");
});
