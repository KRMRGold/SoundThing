import { expect, test } from "@playwright/test";

test("Make spawns a separate sample card, creation card stays, waveform drag draws without Draw button, Alt-drag edits a sample waveform", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await expect(blank).toBeVisible();
  // Start on Tone, then drag the waveform: drawing takes over, no Draw press.
  await blank.getByRole("button", { name: "Tone", exact: true }).click();
  await expect(blank.getByRole("button", { name: "Tone", exact: true })).toHaveAttribute("aria-pressed", "true");
  const box = (await blank.getByRole("img", { name: "Draw waveform" }).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.05, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.12, { steps: 6 });
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.88, { steps: 8 });
  await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.5, { steps: 5 });
  await page.mouse.up();
  await expect(blank.getByRole("button", { name: "Draw", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(blank.getByRole("button", { name: "Make sample card →", exact: true })).toBeEnabled();

  // Make creates a separate card; the creation card stays with its drawing.
  await blank.getByRole("button", { name: "Make sample card →", exact: true }).click();
  const drawn = page.getByRole("article", { name: "Drawn waveform.wav" });
  await expect(drawn).toHaveCount(1);
  await expect(blank).toBeVisible();
  await expect(blank.getByRole("button", { name: "Make sample card →", exact: true })).toBeEnabled();
  // And again: keep playing around, make another.
  await blank.getByRole("button", { name: "Make sample card →", exact: true }).click();
  await expect(drawn).toHaveCount(2);
  await expect(blank).toBeVisible();

  await page.getByRole("button", { name: /fit view/i }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "../../your_files/soundthing-make-separate-draw.png" });
  // Alt-drag directly on a sample waveform rewrites the audio under the
  // stroke: draw a flat zero line across most of it, then it plays quiet.
  await page.getByRole("button", { name: /fit view/i }).click();
  const card = drawn.first();
  const wave = card.getByRole("group", { name: /sample playback region/i });
  const waveBox = (await wave.boundingBox())!;
  await page.keyboard.down("Alt");
  await page.mouse.move(waveBox.x + waveBox.width * 0.02, waveBox.y + waveBox.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(waveBox.x + waveBox.width * 0.98, waveBox.y + waveBox.height * 0.5, { steps: 12 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(350);
  const rms = await page.evaluate(() => window.__soundthingTest!.rms());
  expect(rms).toBeLessThan(0.01);
});

test("scroll over waveform zooms waveform not canvas; canvas zooms elsewhere; zoom-first loop still plays", async ({ page }) => {
  test.setTimeout(60_000);
  const { makeToneWav } = await import("../fixtures/audio");
  const { dropAudio, readyCanvas } = await import("../fixtures/canvasActions");
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "loop.wav", mimeType: "audio/wav",
    buffer: makeToneWav({ segments: [{ freq: 440, seconds: 4 }] }) });
  const card = page.getByRole("article", { name: "loop.wav" });
  await expect(card).toBeVisible();
  const wave = card.getByRole("group", { name: /sample playback region/i });
  const transform = () => page.locator(".react-flow__viewport").evaluate(
    (el) => (el as HTMLElement).style.transform);
  const ruler = () => card.locator(".waveform-ruler").innerText();
  await expect(card.locator(".waveform-ruler")).toContainText("4.00s");
  const before = await transform();
  let box = (await wave.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -600); // scroll up: waveform zooms in
  await expect.poll(ruler).not.toContain("4.00s");
  expect(await transform()).toBe(before); // canvas did not zoom: no double fight
  await page.screenshot({ path: "../../your_files/soundthing-waveform-scroll-zoom.png" });
  await page.mouse.wheel(0, 600); // scroll down: waveform zooms back out
  await expect(card.locator(".waveform-ruler")).toContainText("4.00s");
  expect(await transform()).toBe(before);

  // Scroll elsewhere on the card still zooms the canvas.
  const cardBox = (await card.boundingBox())!;
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + 14);
  await page.mouse.wheel(0, -600);
  await expect.poll(transform).not.toBe(before);
  await page.getByRole("button", { name: /fit view/i }).click();
  await page.waitForTimeout(400);

  // Zoom waveform first (scroll), then select a loop region: still plays.
  box = (await wave.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -900);
  await expect.poll(ruler).not.toContain("4.00s");
  box = (await wave.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.25, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, y, { steps: 8 });
  await page.mouse.up();
  await card.getByLabel("Mode").selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms()),
    { timeout: 8000, intervals: [100, 200] }).toBeGreaterThan(0.005);
});
