import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

/** Long sequences (up to 256 steps) and octave paging: Oct −/+ in
 * the roll (or beside the keys) jumps roll columns and the piano
 * keys below a whole page together, C3–C5 → C5–C7 in one press. */
test("256 steps and octave paging move keys and roll together", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "long.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.locator(".sample-card");
  const own = card.locator(".own-sequence");
  await page.getByRole("button", { name: "Fit View" }).click();

  // Starts on C3–C5, keys and roll range agreeing.
  await expect(card.getByRole("button", { name: "Play C3", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Play C5", exact: true })).toBeVisible();
  await expect(card.getByLabel("Keys range")).toHaveText("C3–C5");

  // Keys Oct − jumps a whole page down (C3–C5 → C1–C3), and the
  // roll opened afterwards starts on that same page.
  await card.getByRole("button", { name: "Keys octave down" }).click();
  await expect(card.getByLabel("Keys range")).toHaveText("C1–C3");
  await expect(card.getByRole("button", { name: "Play C1", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Play C5", exact: true })).toHaveCount(0);

  // Steps go to a pretty large amount: 256 (16 bars of 16ths).
  await own.getByLabel("Steps for long.wav sequence").selectOption("256");
  await expect(own.getByRole("button", { name: "long.wav sequence step 256", exact: true }))
    .toHaveCount(1);
  await own.getByRole("button", { name: "Piano roll for long.wav sequence" }).click();
  const roll = own.locator(".piano-roll");
  await expect(roll).toBeVisible();
  await expect(roll.getByLabel("Roll range")).toHaveText("C1–C3");

  // Roll Oct + jumps back a whole page, then one more press goes
  // straight C3–C5 → C5–C7 (no C4–C6 stop), keys following.
  await roll.getByRole("button", { name: "Roll octave up" }).click();
  await expect(roll.getByLabel("Roll range")).toHaveText("C3–C5");
  await expect(card.getByLabel("Keys range")).toHaveText("C3–C5");
  await roll.getByRole("button", { name: "Roll octave up" }).click();
  await expect(roll.getByLabel("Roll range")).toHaveText("C5–C7");
  await expect(card.getByLabel("Keys range")).toHaveText("C5–C7");
  await expect(card.getByRole("button", { name: "Play C5", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Play C7", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Play C3", exact: true })).toHaveCount(0);

  // Roll columns still line up over their keys on the new page.
  const cellBox = await roll.getByRole("button",
    { name: "long.wav roll step 1 C5", exact: true }).boundingBox();
  const keyBox = await card.getByRole("button", { name: "Play C5", exact: true }).boundingBox();
  expect(cellBox && keyBox).toBeTruthy();
  expect(Math.abs(cellBox!.x - keyBox!.x)).toBeLessThan(2);
  expect(Math.abs(cellBox!.width - keyBox!.width)).toBeLessThan(2);

  // A note at the far end of the 256-step cycle draws and lights
  // its step (steps and roll are one pattern).
  await roll.locator(".piano-roll-scroll").evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    element.dispatchEvent(new Event("scroll", { bubbles: true }));
  });
  const far = roll.getByRole("button", { name: "long.wav roll step 256 C5", exact: true });
  await far.scrollIntoViewIfNeeded();
  await far.click();
  await expect(far).toHaveAttribute("aria-pressed", "true");
  await expect(own.getByRole("button", { name: "long.wav sequence step 256", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Fit View" }).click();
  await page.screenshot({ path: "../../your_files/soundthing-steps-octave.png" });

  // Top page: keys Oct + reaches C7–C9 and disables there; the
  // roll follows, and Oct − jumps straight back down a page.
  await card.getByRole("button", { name: "Keys octave up" }).click();
  await expect(card.getByLabel("Keys range")).toHaveText("C7–C9");
  await expect(roll.getByLabel("Roll range")).toHaveText("C7–C9");
  await expect(card.getByRole("button", { name: "Keys octave up" })).toBeDisabled();
  await card.getByRole("button", { name: "Keys octave down" }).click();
  await expect(card.getByLabel("Keys range")).toHaveText("C5–C7");
  await roll.getByRole("button", { name: "Roll octave down" }).click();
  await expect(card.getByLabel("Keys range")).toHaveText("C3–C5");
  await expect(roll.getByLabel("Roll range")).toHaveText("C3–C5");
  await expect(card.getByRole("button", { name: "Play C3", exact: true })).toBeVisible();

  // Long cycle + far note survive reload.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restored = page.locator(".sample-card .own-sequence");
  await expect(restored.getByLabel("Steps for long.wav sequence")).toHaveValue("256");
  await expect(restored.getByRole("button", { name: "long.wav sequence step 256", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
});
