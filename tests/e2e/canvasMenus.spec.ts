import { expect, test } from "@playwright/test";
import { dropAudio } from "../fixtures/canvasActions";
import { makeToneWav } from "../fixtures/audio";

test("large canvas keeps closed menus light and restores recording and note choices", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await dropAudio(page, Array.from({ length: 20 }, (_, i) => ({
    name: "tone-" + i + ".wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220 + i, seconds: .25 }] })),
  })));
  await expect(page.locator(".react-flow__minimap-node")).toHaveCount(20, { timeout: 25000 });
  const overview = page.locator(".card-overview .overview-name").first();
  if (await overview.isVisible()) await overview.click();
  const card = page.locator(".sound-thing").filter({ has: page.locator('select[aria-label="Record from"]') }).first();
  const input = card.getByRole("combobox", { name: "Record from", exact: true });
  await expect(input).toBeVisible({ timeout: 15000 });
  await expect(input.locator("optgroup option")).toHaveCount(0);
  await input.focus();
  await expect(input.locator("optgroup option")).toHaveCount(19);
  const value = await input.locator("optgroup option").last().getAttribute("value");
  await input.selectOption(value!);
  await input.blur();
  await expect(input.locator("optgroup option")).toHaveCount(1);
  await expect(input).toHaveValue(value!);
  const notes = card.locator('summary[aria-label="Note output"]');
  const choices = card.locator(".output-options input");
  await expect(choices).toHaveCount(0);
  await notes.press("Enter");
  await expect(choices).toHaveCount(19);
  await choices.first().press("Space");
  await notes.press("Enter");
  await expect(choices).toHaveCount(0);
  await notes.press("Enter");
  await expect(choices.first()).toBeChecked();
  await expect(input).toHaveValue(value!);
});
