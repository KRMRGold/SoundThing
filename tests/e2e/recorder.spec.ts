import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("Recorder tapes input, plays it back alone, scrubs, lifts and feedback-erases", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "recorder-tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 4 }] })) });
  const tone = page.getByRole("article", { name: "recorder-tone.wav", exact: true });
  await expect(tone).toBeVisible();

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Recorder");
  const card = page.locator(".recorder-card");
  await expect(card.getByRole("group", { name: "Recorder transport" })).toBeVisible();
  await expect(card.getByLabel("Recorder state")).toHaveText("Stopped");
  // Recorder Speed is bipolar like Pan/Tape Speed: center dot + arc from top.
  const recorderSpeed = card.locator(".card-knob:has(input[aria-label='Speed'])");
  await expect(recorderSpeed.locator(".card-knob-arc-center")).toHaveCount(1);
  await expect(recorderSpeed.locator(".card-knob-arc-value")).toHaveAttribute("d", /^M 18 2 A 16 16 0 0 1 /);

  // Route the tone only into the deck (first effect route replaces Master).
  const summary = tone.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = tone.getByRole("checkbox", { name: "Recorder 1", exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");

  await card.getByLabel("Loop end").fill("2");
  await card.getByLabel("Loop end").blur();
  await tone.getByLabel("Mode", { exact: true }).selectOption("loop");
  await tone.getByRole("button", { name: "Play", exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  const freq = () => page.evaluate(() => window.__soundthingTest!.dominantFrequency());
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.02);

  await card.getByRole("button", { name: "● Rec" }).click();
  await expect(card.getByLabel("Recorder state")).toHaveText("Recording track 1");
  await page.waitForTimeout(1_300);
  await card.getByRole("button", { name: "● Rec" }).click();
  await expect(card.getByLabel("Recorder state")).toHaveText("Playing");
  await expect(card.getByRole("button", { name: "Lift track 1" })).toBeEnabled();
  await card.screenshot({ path: "../../your_files/soundthing-recorder-card.png" });

  // Source stopped: whatever sounds now is the tape alone.
  await tone.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.02);
  await expect.poll(async () => Math.abs(await freq() - 440), { timeout: 15_000 }).toBeLessThan(40);

  // Scrubbing moves the playhead and keeps sounding.
  await card.getByLabel("Tape position").fill("0.2");
  await expect(card.getByLabel("Tape time")).toHaveText(/^[0-1]\./);
  await expect.poll(rms, { timeout: 10_000 }).toBeGreaterThan(0.02);

  // Lift the loop region into its own sound card and play that alone.
  await card.getByRole("button", { name: "Lift track 1" }).click();
  const lift = page.getByRole("article", { name: /track 1/ }).last();
  await expect(lift).toBeVisible();
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(card.getByLabel("Recorder state")).toHaveText("Stopped");
  await page.getByRole("button", { name: "Fit View" }).click();
  await lift.scrollIntoViewIfNeeded();
  await lift.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeGreaterThan(0.02);
  await lift.getByRole("button", { name: "Stop", exact: true }).click();

  // Feedback 0 overdub with silent input erases the track in one pass.
  await card.getByRole("slider", { name: "Feedback", exact: true }).press("Home");
  await card.scrollIntoViewIfNeeded();
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await card.getByRole("button", { name: "● Rec" }).click();
  await page.waitForTimeout(2_400);
  await card.getByRole("button", { name: "● Rec" }).click();
  await expect.poll(rms, { timeout: 15_000 }).toBeLessThan(0.01);
});
