import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });

async function linkNotes(page: Page, from: Locator, targetName: string) {
  await from.locator(".sound-thing-heading strong").click();
  await page.getByRole("button", { name: "Zoom selection", exact: true }).click();
  await from.getByText(/Notes ·/).first().click();
  await from.getByLabel(targetName, { exact: true }).check();
  await from.getByText(new RegExp(`Notes · .*${targetName.replace(".", "\\.")}`)).first().click();
  await page.getByRole("button", { name: /fit view/i }).click();
}

test("loop takes stack a lane per pass until stopped", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const context = new AudioContext();
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => [{ kind: "audioinput", deviceId: "iface-1", label: "USB Interface", groupId: "usb" }],
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        await context.resume();
        const feed = context.createMediaStreamDestination();
        const oscillator = context.createOscillator();
        oscillator.frequency.value = 440;
        const level = context.createGain();
        level.gain.value = 0.5;
        oscillator.connect(level).connect(feed);
        oscillator.start();
        return feed.stream;
      },
    });
  });
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await blank.getByRole("button", { name: "Live", exact: true }).click();
  const strip = blank.getByRole("group", { name: "Live input", exact: true });
  await strip.getByRole("button", { name: "Start input", exact: true }).click();
  await expect(strip.getByRole("button", { name: "Stop input", exact: true })).toBeVisible();
  await strip.getByRole("button", { name: "Loop takes", exact: true }).click();
  await expect(strip.getByRole("button", { name: "Loop takes", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await strip.getByRole("button", { name: "Record loop", exact: true }).click();
  // Passes keep stacking without another press.
  await expect(page.getByText(/Recorded Take 2/)).toBeVisible({ timeout: 30_000 });
  const card = page.getByRole("article", { name: "Sound card Blank sound print.wav", exact: true });
  const stopTakes = card.getByRole("button", { name: /Stop takes/ });
  await stopTakes.focus();
  await page.keyboard.press("Enter");
  await expect(card.getByRole("button", { name: /Takes [23]/ })).toBeVisible({ timeout: 30_000 });
  const lanes = card.getByRole("group", { name: "Takes and comp", exact: true });
  await expect(lanes.getByText("Take 1", { exact: true })).toBeVisible();
  await expect(lanes.getByText("Take 2", { exact: true })).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-loop-takes.png" });
});

test("respond mode answers a played phrase after the gap", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, [
    { name: "tone.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) },
    { name: "tone2.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) },
  ]);
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("NotePlayer");
  const fx = page.locator(".noteFx-card");
  await expect(fx).toBeVisible();
  await fx.getByRole("button", { name: "Respond", exact: true }).click();
  await expect(fx.getByLabel("Note FX state")).toHaveText(/call & response/);
  await fx.getByLabel("Response gap in beats").selectOption("0.5");
  const source = page.getByRole("article", { name: "tone.wav", exact: true });
  const target = page.getByRole("article", { name: "tone2.wav", exact: true });
  await page.getByRole("button", { name: /fit view/i }).click();
  await linkNotes(page, source, "Note FX 1");
  await linkNotes(page, fx, "tone2.wav");
  await source.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await target.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await source.getByRole("button", { name: "Mute", exact: true }).click();
  await source.getByRole("button", { name: "Arm", exact: true }).press("Enter");
  const voices = () => page.evaluate(() => window.__soundthingTest!.inspectEngine().noteVoices);
  // Call: two short notes.
  await page.keyboard.down("k");
  await page.waitForTimeout(250);
  await page.keyboard.up("k");
  await page.waitForTimeout(150);
  await page.keyboard.down("k");
  await page.waitForTimeout(250);
  await page.keyboard.up("k");
  // Silence, then the answer sounds on its own.
  await expect.poll(voices, { timeout: 10_000 }).toBe(0);
  await expect.poll(voices, { timeout: 10_000 }).toBeGreaterThan(0);
  await fx.screenshot({ path: "../../your_files/soundthing-respond.png" });
});

test("fast render renders a frozen granulator offline", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "fasttone.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  const sound = page.getByRole("article", { name: "fasttone.wav", exact: true });
  await expect(sound).toBeVisible();
  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  await add.selectOption("Granulator");
  const granulator = page.locator(".granulator-card");
  await expect(granulator).toBeVisible();
  await sound.locator("details.card-output summary[aria-label='Audio output']").click();
  await sound.getByLabel("Granulator 1", { exact: true }).check();
  // Feed the granulator, then freeze the held moment for the render.
  await sound.getByLabel("Mode", { exact: true }).selectOption("loop");
  await sound.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(1500);
  await granulator.getByRole("button", { name: "Freeze", exact: true }).click();
  await expect(granulator.getByLabel("Granulator state")).toHaveText("holding one moment");
  await page.getByRole("button", { name: "Sequencer", exact: true }).click();
  const sequencer = page.locator(".sequencer-card");
  await sequencer.getByLabel("Add row").selectOption({ label: "Sound · fasttone.wav" });
  await sequencer.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByLabel("Export bars").selectOption("1");
  await page.getByLabel("Fast render").check();
  const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
  await page.getByRole("button", { name: "Export mix", exact: true }).click();
  await downloadPromise;
  await expect(page.getByText(/Exported mix.*fast render/)).toBeVisible();
  await expect(page.getByText(/Fast render can't do/)).toHaveCount(0);
});
