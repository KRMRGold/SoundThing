import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test.setTimeout(60_000);

test("Arrange: sound groups grid left, modulators right, effects below modulators", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await expect(page.getByText(/modulators right · effects below modulators/)).toBeVisible();
  await page.waitForTimeout(600);
  const box = async (name: string) =>
    (await page.getByRole("article", { name }).boundingBox())!;
  const bass = await box("Demo bass.wav");
  const hats = await box("Demo hats.wav");
  const arp = await box("Demo arp.wav");
  const pattern = await box("Pattern 1");
  const lfo = await box("LFO 1");
  const filter = await box("Filter 1");
  const delay = await box("Delay 1");
  const soundRight = Math.max(bass.x + bass.width, hats.x + hats.width,
    arp.x + arp.width, pattern.x + pattern.width);
  // Right column sits right of every sound card.
  expect(lfo.x).toBeGreaterThan(soundRight - 2);
  expect(filter.x).toBeGreaterThan(soundRight - 2);
  // Effects stack below the modulators in that column.
  expect(filter.y).toBeGreaterThan(lfo.y + lfo.height - 2);
  expect(delay.y).toBeGreaterThan(filter.y + filter.height - 2);
  expect(Math.abs(filter.x - lfo.x)).toBeLessThan(2);
  await page.screenshot({ path: "../../your_files/soundthing-arrange-grid-actual.png" });
});

test("Arrange: a 4-card color group becomes a 2x2 grid", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  for (const [name, freq] of [["g1.wav", 440], ["g2.wav", 330], ["g3.wav", 262], ["g4.wav", 196]] as const) {
    await dropAudio(page, { name, mimeType: "audio/wav",
      buffer: makeToneWav({ segments: [{ freq, seconds: 1 }] }) });
    await expect(page.getByRole("article", { name })).toBeVisible();
  }
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await page.waitForTimeout(600);
  const boxes = await Promise.all(["g1.wav", "g2.wav", "g3.wav", "g4.wav"].map(async (name) =>
    (await page.getByRole("article", { name }).boundingBox())!));
  // Two columns: g1/g3 share a left edge, g2/g4 sit right of them.
  expect(Math.abs(boxes[0].x - boxes[2].x)).toBeLessThan(2);
  expect(Math.abs(boxes[1].x - boxes[3].x)).toBeLessThan(2);
  expect(boxes[1].x).toBeGreaterThan(boxes[0].x + boxes[0].width - 2);
  // Two rows: g1/g2 share a top edge, g3/g4 sit below them.
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  expect(Math.abs(boxes[2].y - boxes[3].y)).toBeLessThan(2);
  expect(boxes[2].y).toBeGreaterThan(boxes[0].y + boxes[0].height - 2);
  await page.screenshot({ path: "../../your_files/soundthing-arrange-grid-2x2.png" });
});
