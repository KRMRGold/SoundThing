import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("head pitch, hold and speed envelope sound in loop playback", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "headpitch.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [
      { freq: 440, seconds: 2 }, { freq: 880, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "headpitch.wav", exact: true });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Add playhead" }).click();
  const head2 = card.getByRole("group", { name: "Playhead 2" });
  await head2.getByRole("slider", { name: "H2 pitch" }).press("End");
  await expect(head2.getByRole("slider", { name: "H2 pitch" })).toHaveValue("24");
  await head2.getByRole("slider", { name: "H2 speed end" }).press("End");
  await head2.getByRole("button", { name: "H2 hold" }).click();
  await expect(head2.getByRole("button", { name: "H2 hold" }))
    .toHaveAttribute("aria-pressed", "true");
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const channels = () => page.evaluate(() => window.__soundthingTest!.channelRms());
  await expect.poll(async () => {
    const [left, right] = await channels();
    return right - left;
  }, { timeout: 15_000 }).toBeGreaterThan(0.005);
  await card.screenshot({ path: "../../your_files/soundthing-head-pitch-hold.png" });
});

test("make synth origin: cycle, re-analyze and A/B audition", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "pluck.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "pluck.wav", exact: true });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Make synth", exact: true }).click();
  const synth = page.getByRole("article", { name: "pluck synth", exact: true });
  await expect(synth).toBeVisible();
  const origin = synth.getByRole("group", { name: "Synth origin" });
  await expect(origin).toBeVisible();
  await origin.getByRole("slider", { name: "Cycle" }).press("End");
  await origin.getByRole("button", { name: "Re-analyze", exact: true }).click();
  await expect(page.getByText(/Re-analyzed at root/)).toBeVisible();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await origin.getByRole("button", { name: "Audition original" }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await page.waitForTimeout(2_200);
  await origin.getByRole("button", { name: "Audition synth" }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await synth.screenshot({ path: "../../your_files/soundthing-synth-origin-ab.png" });
});

test("morph X takes an LFO and auto-mutate toggles", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "clock.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const clock = page.getByRole("article", { name: "clock.wav", exact: true });
  await clock.getByLabel("Mode", { exact: true }).selectOption("loop");
  await clock.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("XYControl");
  const morph = page.getByRole("article", { name: "XY Control 1", exact: true });
  await expect(morph).toBeVisible();
  const morphX = morph.getByRole("slider", { name: "Morph X", exact: true });
  await morphX.click({ button: "right" });
  const menu = page.getByRole("dialog", { name: "Morph X knob menu" });
  await expect(menu).toBeVisible();
  await menu.getByRole("button", { name: "Add LFO", exact: true }).click();
  const lfo = page.getByRole("article", { name: "LFO 1", exact: true });
  await expect(lfo).toContainText("XY Control 1 · Morph X");
  await lfo.getByRole("button", { name: "Bypass", exact: true }).click();
  await lfo.getByRole("combobox", { name: "LFO rate mode" }).selectOption("hz");
  await lfo.getByRole("slider", { name: "Rate", exact: true }).fill("2");
  // The LFO drives X away from center through the live feedback poll.
  await expect.poll(async () => Math.abs(Number(await morphX.inputValue()) - 50),
    { timeout: 20_000 }).toBeGreaterThan(2);
  await morph.getByRole("button", { name: "Auto-mutate", exact: true }).click();
  await expect(morph.getByRole("button", { name: "Auto-mutate", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await morph.getByLabel("Auto-mutate bars").selectOption("1");
  await morph.screenshot({ path: "../../your_files/soundthing-morph-modulated.png" });
});
