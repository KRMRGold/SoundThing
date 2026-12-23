import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

function levelAt(page: Page, frequency: number) {
  return page.evaluate((frequency) => {
    const { analyser, context } = window.__soundthingTest!;
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(spectrum);
    const bin = Math.round(frequency * analyser.fftSize / context.sampleRate);
    return Math.max(...spectrum.slice(Math.max(0, bin - 2), bin + 3));
  }, frequency);
}

test("Print to Sound captures processed output incl. effects into a new card", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Drive");
  const distortion = page.getByRole("article", { name: "Drive 1", exact: true });
  await expect(distortion).toBeVisible();
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: "Drive 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");
  await distortion.getByRole("slider", { name: "Drive", exact: true }).fill("30");
  await distortion.getByRole("slider", { name: "Wet / dry", exact: true }).fill("100");
  await distortion.getByRole("slider", { name: "Output level", exact: true }).fill("-6");
  await page.getByRole("button", { name: /fit view/i }).click();

  // Right-click the card header: menu offers Print to Sound.
  await card.click({ button: "right", position: { x: 70, y: 18 } });
  const menu = page.getByRole("menu", { name: "Card menu for tone.wav" });
  await expect(menu).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-print-menu.png" });
  await menu.getByRole("button", { name: "Print to Sound", exact: true }).click();

  const printed = page.getByRole("article", { name: "tone print.wav", exact: true });
  await expect(printed).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Printed tone print\.wav/)).toBeVisible();
  // Print started the original and stopped it again afterwards.
  await expect(card.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /fit view/i }).click();
  await page.screenshot({ path: "../../your_files/soundthing-print-to-sound.png" });

  // Printed card alone (original stopped, no wires) carries the
  // distortion harmonics: effect is baked in, not just the dry tone.
  await printed.getByRole("button", { name: "Play", exact: true }).press("Enter");
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await expect.poll(() => levelAt(page, 1320), { timeout: 15_000 }).toBeGreaterThan(-40);
  await expect.poll(async () => Math.abs(
    await page.evaluate(() => window.__soundthingTest!.dominantFrequency()) - 440),
    { timeout: 15_000 }).toBeLessThan(25);

  // Linked transform: the print remembers its live source.
  const link = printed.getByRole("group", { name: "Linked transform" });
  await expect(link).toContainText("Linked print · from tone.wav");
  await expect(link.getByRole("button", { name: "Rendered", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "../../your_files/soundthing-linked-transform.png" });

  // Live: switch to the editable source, rendered loop mutes.
  await link.getByRole("button", { name: "Live", exact: true }).click();
  await expect(link.getByRole("button", { name: "Live", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Live: tone\.wav is editable/)).toBeVisible();

  // Rendered: back to the loop.
  await link.getByRole("button", { name: "Rendered", exact: true }).click();
  await expect(link.getByRole("button", { name: "Rendered", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  // Re-render: same card, fresh audio from the source.
  await page.getByRole("button", { name: /fit view/i }).click();
  await link.getByRole("button", { name: "Re-render", exact: true }).click();
  await expect(page.getByText(/Re-rendered tone print\.wav from tone\.wav/))
    .toBeVisible({ timeout: 30_000 });
  await expect(printed.getByRole("group", { name: "Linked transform" })).toBeVisible();

  // Branch: a variation copy, still linked, numbered.
  await link.getByRole("button", { name: "Branch", exact: true }).click();
  const branch = page.getByRole("article", { name: "tone print branch 2.wav", exact: true });
  await expect(branch).toBeVisible();
  await expect(branch.getByRole("group", { name: "Linked transform" }))
    .toContainText("branch 2");

  // Link survives reload; Unlink makes it a plain card.
  await page.reload();
  await readyCanvas(page);
  await page.getByRole("button", { name: /fit view/i }).click();
  const reloaded = page.getByRole("article", { name: "tone print.wav", exact: true });
  await expect(reloaded.getByRole("group", { name: "Linked transform" })).toBeVisible();
  await reloaded.getByRole("button", { name: "Unlink", exact: true }).click();
  await expect(reloaded.getByRole("group", { name: "Linked transform" })).toHaveCount(0);
});
