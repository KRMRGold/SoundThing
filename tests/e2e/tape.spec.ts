import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("tape card glides to a stop, reverses, holds a grain, and restarts", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 4 }] })) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Tape");
  const tape = page.locator(".tape-card");
  await expect(tape).toBeVisible();
  await expect(tape.getByLabel("Tape state")).toHaveText("Forward");
  const knobNames = await tape.locator(".effect-knobs input[type=range]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(knobNames).toEqual(["Speed", "Glide", "Wow", "Warmth", "Mix", "Gain"]);
  // Speed is bipolar like Pan: arc fills from top center, right for
  // positive, left for negative, nothing at 0 — despite resetting to 100%.
  const speedKnob = tape.locator(".card-knob:has(input[aria-label='Speed'])");
  await expect(speedKnob.locator(".card-knob-arc-center")).toHaveCount(1);
  const speedArc = speedKnob.locator(".card-knob-arc-value");
  const forwardArc = await speedArc.getAttribute("d");
  expect(forwardArc).toMatch(/^M 18 2 A 16 16 0 0 1 /);
  const speed = tape.getByRole("slider", { name: "Speed", exact: true });
  await speed.fill("-100");
  const reverseArc = await speedArc.getAttribute("d");
  expect(reverseArc).toMatch(/^M 18 2 A 16 16 0 0 0 /);
  expect(reverseArc).not.toBe(forwardArc);
  await speed.fill("0");
  await expect(speedArc).toHaveCount(0);
  await speed.press("0"); // reset is still 100%
  await expect(speed).toHaveValue("100");
  await expect(speedArc).toHaveAttribute("d", forwardArc!);
  await tape.screenshot({ path: "../../your_files/soundthing-tape-card.png" });

  // Route the tone only through the tape (first effect route replaces Master).
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: "Tape 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");

  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  const freq = () => page.evaluate(() => window.__soundthingTest!.dominantFrequency());
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.02);
  await expect.poll(async () => Math.abs(await freq() - 440), { timeout: 15_000 }).toBeLessThan(25);

  // Reverse at double speed: pitch doubles (direction itself is
  // inaudible on a pure tone, the speed magnitude is the proof).
  await tape.getByRole("button", { name: "Reverse", exact: true }).click();
  await expect(tape.getByLabel("Tape state")).toHaveText("Reverse");
  await tape.getByRole("slider", { name: "Speed", exact: true }).press("Home");
  await expect.poll(async () => Math.abs(await freq() - 880), { timeout: 15_000 }).toBeLessThan(60);

  // Back to forward unity, then tape-stop: pitch/RMS glide to silence.
  await tape.getByRole("button", { name: "Reverse", exact: true }).click();
  await tape.getByRole("slider", { name: "Speed", exact: true }).press("0");
  await expect.poll(async () => Math.abs(await freq() - 440), { timeout: 15_000 }).toBeLessThan(40);
  await tape.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(tape.getByLabel("Tape state")).toHaveText("Stopped");
  await expect.poll(rms, { timeout: 15_000 }).toBeLessThan(0.004);

  // Start spins back up; Hold freezes a grain that keeps sounding.
  await tape.getByRole("button", { name: "Start", exact: true }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.02);
  await tape.getByRole("button", { name: "Hold", exact: true }).click();
  await expect(tape.getByLabel("Tape state")).toHaveText("Holding grain");
  await page.waitForTimeout(600);
  await expect.poll(rms, { timeout: 10_000 }).toBeGreaterThan(0.01);
  await tape.getByRole("button", { name: "Hold", exact: true }).click();
  await expect(tape.getByLabel("Tape state")).toHaveText("Forward");
});

test("rational timing link runs the follower at 3/2 and 2/3 of the reference", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, [
    { name: "lead.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 4 }] })) },
    { name: "follow.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 4.8 }] })) },
  ]);
  const lead = page.getByRole("article", { name: "lead.wav", exact: true });
  const follower = page.getByRole("article", { name: "follow.wav", exact: true });
  await expect(follower).toBeVisible();
  await page.getByRole("button", { name: /fit view/i }).click();
  for (const [card, bpm] of [[lead, "120"], [follower, "100"]] as const) {
    await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
    if (bpm !== "120") {
      const master = page.getByRole("spinbutton", { name: "Master BPM", exact: true });
      await master.fill(bpm);
      await master.press("Enter");
    }
    await card.getByRole("button", { name: "SYNC", exact: true }).press("Enter");
    await card.getByRole("button", { name: "SYNC", exact: true }).press("Enter");
    if (bpm !== "120") {
      const master = page.getByRole("spinbutton", { name: "Master BPM", exact: true });
      await master.fill("120");
      await master.press("Enter");
    }
    await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  }
  const out = (await lead.getByLabel("Sync output for lead.wav", { exact: true }).boundingBox())!;
  const input = (await follower.getByLabel("Sync input for follow.wav", { exact: true }).boundingBox())!;
  await page.mouse.move(out.x + out.width / 2, out.y + out.height / 2);
  await page.mouse.down();
  await page.mouse.move(input.x + input.width / 2, input.y + input.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(follower.getByLabel("Linked playback BPM")).toHaveText("120 BPM");

  const ratio = follower.getByLabel("Timing link ratio", { exact: true });
  await ratio.selectOption(String(3 / 2));
  await expect(follower.getByLabel("Linked playback BPM")).toHaveText("180 BPM");
  await expect(follower.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await ratio.selectOption(String(2 / 3));
  await expect(follower.getByLabel("Linked playback BPM")).toHaveText("80 BPM");
  await ratio.selectOption("1");
  await expect(follower.getByLabel("Linked playback BPM")).toHaveText("120 BPM");
});
