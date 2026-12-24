import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

async function expectRms(page: Page, above: boolean) {
  await expect.poll(async () => {
    const rms = await page.evaluate(() => window.__soundthingTest!.rms());
    return above ? rms > 0.01 : rms < 0.001;
  }, { timeout: 5000, intervals: [50, 75, 100] }).toBe(true);
}

test("rack groove loops, pads play live over it, sequencer row triggers and mutes, state persists", async ({ page }) => {
  test.setTimeout(60_000); // long multi-flow test; 30s default flakes under parallel load
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
  await dropAudio(page, {
    name: "two-hits.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [440, 880].map((freq) => ({ freq, seconds: 2 })) })),
  });
  await page.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const rack = page.getByRole("article", { name: "Drum rack two-hits.wav" });
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("region");
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("2");
  await rack.getByRole("button", { name: "Slice", exact: true }).click();

  // Pad 1 on every beat of its own 16-step groove.
  for (const step of [1, 5, 9, 13]) {
    await rack.getByRole("button", { name: `Pad 1 step ${step}`, exact: true }).click();
    await expect(rack.getByRole("button", { name: `Pad 1 step ${step}`, exact: true }))
      .toHaveAttribute("aria-pressed", "true");
  }
  await rack.getByRole("button", { name: "Play rack sequence", exact: true }).click();
  await expect(rack.getByRole("button", { name: "Stop rack sequence", exact: true })).toBeVisible();
  await expectRms(page, true);
  await expect(rack.locator(".step-current")).toHaveCount(1);

  // Pads stay playable live over the looping groove.
  await rack.getByRole("button", { name: /^Pad 2,/ }).click();
  await expect.poll(async () => page.evaluate(() => window.__soundthingTest!.rms()))
    .toBeGreaterThan(0.01);
  await expect(rack.getByRole("button", { name: "Stop rack sequence", exact: true })).toBeVisible();

  await rack.getByRole("button", { name: "Stop rack sequence", exact: true }).click();
  await expectRms(page, false);

  // Sequencer card: channel-rack row triggers the rack groove.
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await expect(sequencer).toContainText("Sequencer 1");
  await sequencer.getByLabel("Add row").selectOption({ label: "Drum rack · two-hits.wav" });
  await expect(sequencer.locator(".sequencer-row")).toHaveCount(1);
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await expectRms(page, true);
  await expect(sequencer.locator(".step-current").first()).toBeVisible();

  // Row mute silences the groove it started.
  await sequencer.getByRole("button", { name: "Mute two-hits.wav row", exact: true }).click();
  await expectRms(page, false);
  await sequencer.getByRole("button", { name: "Mute two-hits.wav row", exact: true }).click();
  await expectRms(page, true);

  // Mute stops sequencers too.
  await page.getByRole("button", { name: "Emergency mute", exact: true }).click();
  await expect(sequencer.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expectRms(page, false);

  // Autosave persistence: groove steps and the row survive a reload.
  await page.waitForTimeout(900);
  await page.reload();
  await readyCanvas(page);
  const restoredRack = page.getByRole("article", { name: "Drum rack two-hits.wav" });
  await expect(restoredRack.getByRole("button", { name: "Pad 1 step 1", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".sequencer-card .sequencer-row")).toHaveCount(1);
});

test("64 steps, drag-paint steps, pad start/end knobs, sensitivity row", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, {
    name: "paint.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })),
  });
  await page.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const rack = page.getByRole("article", { name: "Drum rack paint.wav" });
  await expect(rack.getByRole("slider", { name: "Sensitivity", exact: true })).toBeVisible();
  await expect(rack.locator(".sensitivity-knob")).toBeVisible();
  await expect(rack.getByRole("slider", { name: "Pad start", exact: true })).toBeVisible();
  await expect(rack.getByRole("slider", { name: "Pad end", exact: true })).toBeVisible();
  await rack.getByRole("combobox", { name: "Rack sequence steps" }).selectOption("64");
  await expect(rack.locator(".rack-sequence .step-button")).toHaveCount(64);
  // Drag-paint rack steps 2-5 on, then drag back over 3-4 to paint off.
  const rackStep = (n: number) => rack.getByRole("button", { name: `Pad 1 step ${n}`, exact: true });
  const dragSteps = async (from: any, to: any) => {
    const a = (await from.boundingBox())!; const b = (await to.boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
    await page.mouse.up();
  };
  await dragSteps(rackStep(2), rackStep(5));
  for (const n of [2, 3, 4, 5]) await expect(rackStep(n)).toHaveAttribute("aria-pressed", "true");
  await dragSteps(rackStep(3), rackStep(4));
  for (const n of [3, 4]) await expect(rackStep(n)).toHaveAttribute("aria-pressed", "false");
  await expect(rackStep(2)).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Drum rack · paint.wav" });
  await sequencer.getByRole("combobox", { name: "Steps for paint.wav row" }).selectOption("64");
  await expect(sequencer.locator(".step-button")).toHaveCount(64);
  const seqStep = (n: number) => sequencer.getByRole("button", { name: `paint.wav step ${n}`, exact: true });
  await dragSteps(seqStep(2), seqStep(6));
  for (const n of [2, 3, 4, 5, 6]) await expect(seqStep(n)).toHaveAttribute("aria-pressed", "true");
  await dragSteps(seqStep(6), seqStep(4));
  for (const n of [4, 5, 6]) await expect(seqStep(n)).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: /fit view/i }).click();
  if (process.env.SCREENSHOT === "1") {
    await page.screenshot({ path: "../../your_files/soundthing-rack-sequencer-footer.png" });
  }
});

test("effect row gates and parameter-locks a filter per step, stop restores it", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, {
    name: "gate-tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 4 }] })),
  });
  const sound = page.getByRole("article", { name: "gate-tone.wav", exact: true });
  await sound.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await page.getByRole("button", { name: /fit view/i }).click();
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  await filter.getByRole("slider", { name: "Cutoff" }).press("Home"); // 20 Hz: silent when active
  const summary = sound.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  await sound.getByRole("checkbox", { name: "Filter 1", exact: true }).press("Space");
  await summary.press("Enter");
  await sound.getByRole("button", { name: "Play", exact: true }).click();
  await expectRms(page, false);

  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Effect · Filter 1" });
  await expect(sequencer.locator(".sequencer-row-effect")).toHaveCount(1);
  await expect(sequencer.getByLabel("Filter 1 effect mode")).toHaveValue("gate");
  // Drag-paint steps 2-4 on (beat steps 1/5/9/13 start on).
  const step = (n: number) => sequencer.getByRole("button", { name: `Filter 1 step ${n}`, exact: true });
  const a = (await step(2).boundingBox())!; const b = (await step(4).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  for (const n of [2, 3, 4]) await expect(step(n)).toHaveAttribute("aria-pressed", "true");

  const rmsRange = async () => {
    let min = Infinity, max = 0;
    const until = Date.now() + 2600;
    while (Date.now() < until) {
      const rms = await page.evaluate(() => window.__soundthingTest!.rms());
      min = Math.min(min, rms); max = Math.max(max, rms);
      await page.waitForTimeout(30);
    }
    return { min, max };
  };

  // Gate: on-steps run the 20 Hz filter (silent), off-steps bypass it (tone).
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  const gated = await rmsRange();
  expect(gated.max).toBeGreaterThan(0.03);
  expect(gated.min).toBeLessThan(0.01);

  // Lock: Cutoff locked open on on-steps, base 20 Hz elsewhere.
  await sequencer.getByLabel("Filter 1 effect mode").selectOption("lock");
  await expect(sequencer.getByLabel("Filter 1 lock parameter")).toHaveValue("cutoff");
  await sequencer.getByLabel("Filter 1 lock value").press("End");
  await expect(sequencer.getByLabel("Filter 1 lock value")).toHaveValue("100");
  const locked = await rmsRange();
  expect(locked.max).toBeGreaterThan(0.03);
  expect(locked.min).toBeLessThan(0.01);

  await page.getByRole("button", { name: /fit view/i }).click();
  if (process.env.SCREENSHOT === "1") {
    await page.screenshot({ path: "../../your_files/soundthing-sequencer-effect-row.png" });
  }

  // Stop hands the filter back exactly as saved: active, 20 Hz, silent.
  await sequencer.getByRole("button", { name: "Stop", exact: true }).click();
  await expectRms(page, false);
  await expect(filter.getByRole("button", { name: "Bypass" })).toHaveAttribute("aria-pressed", "false");
  await expect(filter.getByRole("slider", { name: "Cutoff" })).toHaveAttribute("aria-valuetext", "20 Hz");
});

test("groove steps follow the pad trigger mode: Gate ties, Trigger retriggers", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
  // Pad 1's slice starts at 440 Hz and turns 880 Hz after 0.25s: a held
  // pad reaches the 880 part, a pad retriggered every 16th never does.
  await dropAudio(page, {
    name: "tie.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [
      { freq: 440, seconds: 0.25 }, { freq: 880, seconds: 1.75 }, { freq: 660, seconds: 2 }] })),
  });
  await page.getByRole("button", { name: "Create drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const rack = page.getByRole("article", { name: "Drum rack tie.wav" });
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("region");
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("2");
  await rack.getByRole("button", { name: "Slice", exact: true }).click();
  await rack.getByRole("combobox", { name: "Pad trigger mode" }).selectOption("gate");
  for (let step = 1; step <= 8; step++) {
    await rack.getByRole("button", { name: `Pad 1 step ${step}`, exact: true }).click();
  }
  // Continuation steps read as tied to the step that fired the pad.
  await expect(rack.getByRole("button", { name: "Pad 1 step 1", exact: true }))
    .not.toHaveClass(/step-tie/);
  await expect(rack.getByRole("button", { name: "Pad 1 step 2", exact: true }))
    .toHaveClass(/step-tie/);
  if (process.env.SCREENSHOT === "1") {
    await rack.screenshot({ path: "../../your_files/soundthing-pad-sequencer-tie.png" });
  }
  const freq = () => page.evaluate(() => window.__soundthingTest!.dominantFrequency());
  await rack.getByRole("button", { name: "Play rack sequence", exact: true }).click();
  // Held across the tied steps: playback reaches the 880 Hz part...
  await expect.poll(freq, { timeout: 5000 }).toBeGreaterThan(700);
  // ...and releases on the off-steps.
  await expectRms(page, false);
  await rack.getByRole("button", { name: "Stop rack sequence", exact: true }).click();
  await expectRms(page, false);

  // Trigger mode: every on-step refires, so it never leaves 440 Hz,
  // and the steps no longer read as tied.
  await rack.getByRole("combobox", { name: "Pad trigger mode" }).selectOption("trigger");
  await expect(rack.getByRole("button", { name: "Pad 1 step 2", exact: true }))
    .not.toHaveClass(/step-tie/);
  await rack.getByRole("button", { name: "Play rack sequence", exact: true }).click();
  await expectRms(page, true);
  await page.waitForTimeout(450);
  expect(await freq()).toBeLessThan(550);
  await rack.getByRole("button", { name: "Stop rack sequence", exact: true }).click();
});

test("row step lengths are separate: extending one row leaves the other", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "row.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · row.wav" });
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · row.wav" });
  const rows = sequencer.locator(".sequencer-row");
  await expect(rows).toHaveCount(2);
  await expect(sequencer.getByRole("combobox", { name: "Sequencer steps" })).toHaveCount(0);
  await rows.nth(0).getByRole("combobox", { name: /Steps for/ }).selectOption("24");
  await expect(rows.nth(0).locator(".step-button")).toHaveCount(24);
  await expect(rows.nth(1).locator(".step-button")).toHaveCount(16);
  // New steps start empty, not tiled from the first 16.
  await expect(rows.nth(0).getByRole("button", { name: "row.wav step 17", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  await rows.nth(1).getByRole("combobox", { name: /Steps for/ }).selectOption("24");
  await expect(rows.nth(1).locator(".step-button")).toHaveCount(24);
  await page.screenshot({ path: "../../your_files/soundthing-sequencer-row-lengths.png" });
});
