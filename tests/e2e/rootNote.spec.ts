import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

async function expectPitch(page: Page, hz: number) {
  await expect.poll(() => page.evaluate((target) => {
    const hooks = window.__soundthingTest!;
    return hooks.rms() > 0.01 && Math.abs(hooks.dominantFrequency() - target) < 18;
  }, hz), { timeout: 10_000 }).toBe(true);
}

test("root chip, Alt-click root key, octave and transpose shift played notes", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "root.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "root.wav", exact: true });
  await expect(card).toBeVisible();
  await expect(card.getByLabel("Root note", { exact: true })).toHaveText("C4");
  await expect(card.getByLabel("Last note")).toHaveText("");

  // Alt-click A3 sets the root there (filled ROOT key), without playing it.
  const a3 = card.getByRole("button", { name: "Play A3", exact: true });
  await a3.click({ modifiers: ["Alt"] });
  await expect(card.getByLabel("Root note", { exact: true })).toHaveText("A3");
  await expect(card.locator('[data-note="57"]')).toHaveAttribute("data-root", "true");

  // Chip stepper moves the root a semitone each way.
  await card.getByRole("button", { name: "Root note up semitone" }).click();
  await expect(card.getByLabel("Root note", { exact: true })).toHaveText("A♯3");
  await card.getByRole("button", { name: "Root note down semitone" }).click();
  await expect(card.getByLabel("Root note", { exact: true })).toHaveText("A3");

  await card.getByRole("combobox", { name: "Hold" }).selectOption("loop");
  await card.screenshot({ path: "../../your_files/soundthing-root-note.png" });
  const box = (await a3.boundingBox())!;
  const holdA3 = async (hz: number) => {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expectPitch(page, hz);
    await page.mouse.up();
  };

  // Root key plays the sample at original pitch.
  await holdA3(440);

  // Octave up: same key sounds an octave higher (root moved to A2).
  await card.getByRole("button", { name: "Octave up", exact: true }).click();
  await expect(card.getByLabel("Root note", { exact: true })).toHaveText("A2");
  await holdA3(880);

  // Transpose up a semitone on top.
  await card.getByRole("button", { name: "Transpose up semitone" }).click();
  await expect(card.getByLabel("Root note", { exact: true })).toHaveText("G♯2");
  await holdA3(880 * 2 ** (1 / 12));

  // Right-click a key also sets the root.
  await card.getByRole("button", { name: "Play C4", exact: true }).click({ button: "right" });
  await expect(card.getByLabel("Root note", { exact: true })).toHaveText("C4");
});
