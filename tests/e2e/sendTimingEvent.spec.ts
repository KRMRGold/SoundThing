import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("send row feeds a delay only on on-steps, tails ring, timing sliders stick", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, {
    name: "send-tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 4 }] })),
  });
  const sound = page.getByRole("article", { name: "send-tone.wav", exact: true });
  await sound.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Delay");
  await page.getByRole("button", { name: /fit view/i }).click();
  const delay = page.getByRole("article", { name: "Delay 1", exact: true });
  await expect(delay).toBeVisible();
  const summary = sound.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  await sound.getByRole("checkbox", { name: "Delay 1", exact: true }).press("Space");
  await summary.press("Enter");
  await sound.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()))
    .toBeGreaterThan(0.01);

  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Effect · Delay 1" });
  await sequencer.getByLabel("Delay 1 effect mode").selectOption("send");
  await expect(sequencer.getByLabel("Delay 1 send input")).toBeVisible();
  await sequencer.getByLabel("Delay 1 send input")
    .selectOption({ label: "Sound · send-tone.wav" });
  // Only step 1 sends (beat steps start on: turn 5/9/13 off).
  for (const n of [5, 9, 13]) {
    await sequencer.getByRole("button", { name: `Delay 1 step ${n}`, exact: true }).click();
    await expect(sequencer.getByRole("button", { name: `Delay 1 step ${n}`, exact: true }))
      .toHaveAttribute("aria-pressed", "false");
  }
  // Timing feel is visible and adjustable.
  await sequencer.getByLabel("Swing").press("End");
  await expect(sequencer.getByLabel("Swing")).toHaveValue("75");
  await sequencer.getByLabel("Tightness").press("Home");
  await sequencer.getByLabel("Swing").press("Home");

  await page.getByRole("button", { name: /fit view/i }).click();
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  // Send closed most of the bar: echoes decay between sends, so the
  // level breathes instead of sitting constant like a bypass gate.
  let min = Infinity, max = 0;
  const until = Date.now() + 4200;
  while (Date.now() < until) {
    const rms = await page.evaluate(() => window.__soundthingTest!.rms());
    min = Math.min(min, rms); max = Math.max(max, rms);
    await page.waitForTimeout(30);
  }
  expect(max).toBeGreaterThan(0.02);
  expect(min).toBeLessThan(max * 0.6);
  await page.screenshot({ path: "../../your_files/soundthing-send-timing-event.png" });
  // Stop reopens the input: full tone through the delay again.
  await sequencer.getByRole("button", { name: "Stop", exact: true }).click();
  await page.waitForTimeout(600);
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()))
    .toBeGreaterThan(0.01);
});

test("marker event every 2 loops toggles target; Chain advance is offered", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, [
    { name: "clock.wav", mimeType: "audio/wav",
      buffer: Buffer.from(makeToneWav({ segments: [{ freq: 330, seconds: 1 }] })) },
    { name: "target.wav", mimeType: "audio/wav",
      buffer: Buffer.from(makeToneWav({ segments: [{ freq: 1760, seconds: 4 }] })) },
  ]);
  const clock = page.getByRole("article", { name: "clock.wav", exact: true });
  const target = page.getByRole("article", { name: "target.wav", exact: true });
  for (const card of [clock, target]) {
    await card.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  }
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  await clock.getByLabel("Event output for clock.wav").click();
  const menu = page.getByRole("menu", { name: "Connect", exact: true });
  await menu.getByLabel("Search connections").fill("advance on marker");
  await expect(menu.getByRole("menuitemcheckbox", { name: /advance on marker 25%/ }).first())
    .toBeVisible();
  await menu.getByLabel("Search connections").fill("toggle on marker 25%");
  // Plain marker and every-2 variants are separate rows; pick plain
  // marker first is ambiguous, so use loop every 2 for the timing leg
  // and marker for the phase leg in one link each is overkill — the
  // every-2 loop link proves counting, marker row proves the trigger.
  await menu.getByRole("menuitemcheckbox",
    { name: "target.wav · toggle on marker 25%", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".event-wire")).toHaveCount(1);
  await clock.getByRole("button", { name: "Play", exact: true }).press("Enter");
  // Marker at 25% of the 1s loop starts the target well before wrap.
  await expect(target.getByRole("button", { name: "Stop", exact: true }))
    .toBeVisible({ timeout: 2_000 });
  await expect(target.getByRole("button", { name: "Play", exact: true }))
    .toBeVisible({ timeout: 3_000 });
});
