import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("extra playhead loops its own region panned right, reverse toggles", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  // First half 440Hz, second half 880Hz: head 2's default region is
  // the second half at half speed (880 -> 440) panned right.
  await dropAudio(page, { name: "heads.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [
      { freq: 440, seconds: 2 }, { freq: 880, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "heads.wav", exact: true });
  await expect(card).toBeVisible();
  await expect(card.getByText("Heads 1/4")).toBeVisible();

  await card.getByRole("button", { name: "Add playhead" }).click();
  await expect(card.getByText("Heads 2/4")).toBeVisible();
  const fold = card.getByRole("button", { name: "Playhead controls" });
  await fold.click();
  await expect(card.getByRole("slider", { name: "H2 start" })).toBeHidden();
  await expect(card.locator("[data-playhead-band='2']")).toBeVisible();
  await fold.click();
  const head2 = card.getByRole("group", { name: "Playhead 2" });
  await expect(head2.getByRole("slider", { name: "H2 start" })).toHaveValue("50");
  await expect(head2.getByRole("slider", { name: "H2 end" })).toHaveValue("100");
  await expect(head2.getByRole("slider", { name: "H2 pan" })).toHaveValue("70");
  await expect(card.locator("[data-playhead-band='2']")).toBeVisible();
  // Wider sample card (770px): every head knob/button fits inside the
  // card on one row with no overlap.
  await expect(card).toHaveCSS("width", "770px");
  const headFit = await head2.evaluate((row) => {
    const cardBox = row.closest(".sound-thing")!.getBoundingClientRect();
    const boxes = [...row.children].map((el) => el.getBoundingClientRect());
    const overlaps = boxes.some((a, i) => boxes.some((b, j) =>
      j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
    return { overlaps,
      inside: boxes.every((b) => b.left >= cardBox.left && b.right <= cardBox.right),
      oneRow: Math.max(...boxes.map((b) => b.top)) - Math.min(...boxes.map((b) => b.top)) < 60 };
  });
  expect(headFit).toEqual({ overlaps: false, inside: true, oneRow: true });
  // Narrower design width (Alex: Hold/Rev/× went off the card): the head
  // row must stay contained — knobs shrink, buttons never stick out.
  const narrowFit = await head2.evaluate((row) => {
    const cardEl = row.closest(".sound-thing") as HTMLElement;
    cardEl.style.setProperty("--design-width", "420px");
    const cardBox = cardEl.getBoundingClientRect();
    const boxes = [...row.children].map((el) => el.getBoundingClientRect());
    const inside = boxes.every((b) => b.left >= cardBox.left - 1 && b.right <= cardBox.right + 1);
    cardEl.style.removeProperty("--design-width");
    return inside;
  });
  expect(narrowFit).toBe(true);

  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const channels = () => page.evaluate(() => window.__soundthingTest!.channelRms());
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.02);
  // Head 2 is panned right, so the right channel runs hotter than left.
  await expect.poll(async () => {
    const [left, right] = await channels();
    return right - left;
  }, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await expect(card.locator("[data-playhead-marker='2']")).toBeVisible();
  await card.screenshot({ path: "../../your_files/soundthing-multi-playhead.png" });

  // Reverse head 2 live; it keeps sounding, then remove it and the
  // stereo image centers again.
  await head2.getByRole("button", { name: "H2 reverse" }).click();
  await expect(head2.getByRole("button", { name: "H2 reverse" })).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(500);
  await expect.poll(rms, { timeout: 10_000 }).toBeGreaterThan(0.02);

  await card.getByRole("button", { name: "Add playhead" }).click();
  await expect(card.getByText("Heads 3/4")).toBeVisible();
  await card.getByRole("button", { name: "Remove playhead 3" }).click();
  await card.getByRole("button", { name: "Remove playhead 2" }).click();
  await expect(card.getByText("Heads 1/4")).toBeVisible();
  await expect.poll(async () => {
    const [left, right] = await channels();
    return Math.abs(right - left);
  }, { timeout: 15_000 }).toBeLessThan(0.01);
});

test("piano and computer keys trigger every head", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  // Main region starts 440Hz centered; head 2 (second half, half
  // speed, pan 70R) sounds 440Hz on the right from the first moment
  // only if the note retriggers it.
  await dropAudio(page, { name: "headkeys.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [
      { freq: 440, seconds: 2 }, { freq: 880, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "headkeys.wav", exact: true });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Add playhead" }).click();
  await expect(card.getByText("Heads 2/4")).toBeVisible();
  const channels = () => page.evaluate(() => window.__soundthingTest!.channelRms());
  const rightHotter = async () => {
    const [left, right] = await channels();
    return right - left;
  };

  // On-card piano key.
  await card.getByRole("button", { name: "Play C4", exact: true }).click();
  await expect.poll(rightHotter, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await card.screenshot({ path: "../../your_files/soundthing-heads-keys.png" });
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await expect.poll(async () => Math.max(...await channels()), { timeout: 10_000 }).toBeLessThan(0.01);
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click(); // unmute

  // Computer keyboard (card selected = receiver).
  await card.locator(".sound-thing-heading").click();
  await page.keyboard.down("k");
  await expect.poll(rightHotter, { timeout: 15_000 }).toBeGreaterThan(0.01);
  await page.keyboard.up("k");
});
