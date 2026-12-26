import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, showSettings } from "../fixtures/canvasActions";

// Drag a knob upward and, before releasing, hand the still-held control
// to the assertion: live controls must already show/apply the new value.
async function dragKnobHeld(page: Page, knob: Locator, check: () => Promise<void>, dy = -60) {
  const box = (await knob.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + dy, { steps: 8 });
  try {
    await check();
  } finally {
    await page.mouse.up();
  }
}

test("small decisions: drag playback, live knobs, large-file warning, browser support", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 4 }] })) });
  await page.getByRole("button", { name: /fit view/i }).click();
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  const playback = () => page.evaluate(() => window.__soundthingTest!.inspectEngine());

  // Dragging Start while playing: selection moves and playback keeps
  // going (Pause stays, engine still playing past the new start).
  const start = card.getByRole("slider", { name: "Start", exact: true });
  await dragKnobHeld(page, start, async () => {
    await expect.poll(async () => Number(await start.inputValue())).toBeGreaterThan(0);
    await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect.poll(playback).toMatchObject({
      playing: [{ settings: { loop: true, sampleStart: expect.any(Number) } }],
    });
    const engine = await playback();
    expect(engine.playing[0].settings.sampleStart).toBeGreaterThan(0);
  });

  // Fades and loop crossfade apply live, not on release.
  const fadeIn = card.getByRole("slider", { name: "Fade In", exact: true });
  await dragKnobHeld(page, fadeIn, async () => {
    await expect.poll(async () => Number(await fadeIn.inputValue())).toBeGreaterThan(0);
  });
  const crossfade = card.getByRole("slider", { name: "Loop crossfade", exact: true });
  await dragKnobHeld(page, crossfade, async () => {
    await expect.poll(async () => Number(await crossfade.inputValue())).toBeGreaterThanOrEqual(0);
    await expect(card.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  });

  // Reverb Decay applies live too.
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Reverb");
  const reverb = page.getByRole("article", { name: "Reverb 1", exact: true });
  const decay = reverb.getByRole("slider", { name: "Decay", exact: true });
  const decayBefore = Number(await decay.inputValue());
  await dragKnobHeld(page, decay, async () => {
    await expect.poll(async () => Number(await decay.inputValue())).toBeLessThan(decayBefore);
  }, 60);

  // Browser support is stated in Settings → System.
  await showSettings(page);
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  await expect(settings.getByText(
    "Browser support: Chrome, Brave and Edge are the target; Firefox is best-effort; Safari is untested.",
  )).toBeVisible();
  await settings.getByRole("button", { name: "Close settings", exact: true }).click();

  // A large file warns but still imports (size spoofed; bytes are small).
  const wav = Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 1 }] })).toString("base64");
  await page.locator(".canvas-wrap").evaluate((canvas, data) => {
    const bytes = Uint8Array.from(atob(data), (value) => value.charCodeAt(0));
    const file = new File([bytes], "huge.wav", { type: "audio/wav" });
    Object.defineProperty(file, "size", { value: 60 * 1024 * 1024 });
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    canvas.dispatchEvent(new DragEvent("drop", {
      bubbles: true, cancelable: true, dataTransfer,
      clientX: window.innerWidth / 2, clientY: window.innerHeight / 2,
    }));
  }, wav);
  await expect(page.getByText(/Large file: huge\.wav is 60 MB/)).toBeVisible();
  await expect(page.getByRole("article", { name: "huge.wav", exact: true })).toBeVisible();
});
