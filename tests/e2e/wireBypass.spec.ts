import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("right-click a wire to bypass it: dashed, silent, re-enable restores", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Delay");
  const delay = page.locator(".delay-card");
  await expect(delay).toBeVisible();
  await delay.getByRole("slider", { name: "Mix", exact: true }).press("End");
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  await card.getByRole("checkbox", { name: "Delay 1", exact: true }).press("Space");
  await summary.press("Enter");
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await expect.poll(rms, { timeout: 20_000 }).toBeGreaterThan(0.01);

  const wire = page.locator(".react-flow__edge.audio-wire .react-flow__edge-interaction").first();
  await wire.click({ button: "right", force: true });
  const menu = page.getByRole("menu", { name: "Wire menu" });
  await expect(menu).toBeVisible();
  await menu.getByRole("button", { name: /Bypass wire/ }).click();
  await expect(page.locator(".react-flow__edge.wire-bypassed")).toHaveCount(1);
  // Dry master send is off while routed, so bypassing the only wire
  // silences the loop once the delay tail drains.
  await page.waitForTimeout(1500);
  await expect.poll(rms, { timeout: 10_000 }).toBeLessThan(0.003);
  await page.screenshot({ path: "../../your_files/soundthing-wire-bypass.png" });

  await wire.click({ button: "right", force: true });
  await page.getByRole("menu", { name: "Wire menu" })
    .getByRole("button", { name: /Enable wire/ }).click();
  await expect(page.locator(".react-flow__edge.wire-bypassed")).toHaveCount(0);
  await expect.poll(rms, { timeout: 20_000 }).toBeGreaterThan(0.01);
});
