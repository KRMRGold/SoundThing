import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio } from "../fixtures/canvasActions";

const wav = makeToneWav({ segments: [{ freq: 440, seconds: 4 }] });

test("a loop's playhead phase sweeps its own Level each cycle", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, { name: "phase-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const sound = page.getByRole("article", { name: "phase-tone.wav", exact: true });
  await expect(sound).toBeVisible();
  await sound.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  await page.getByRole("button", { name: "Fit View" }).click();

  // Wire the card's playhead output to its own Level via the connect menu.
  await sound.getByLabel("Playhead modulation output for phase-tone.wav").click();
  const menu = page.getByRole("menu", { name: "Connect", exact: true });
  await expect(menu).toBeVisible();
  await menu.getByLabel("Search connections").fill("level");
  await menu.getByRole("menuitemcheckbox", { name: /phase-tone\.wav · Level/ }).click();
  await expect(page.locator(".modulation-wire")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.screenshot({ path: "../../your_files/soundthing-playhead-modulation.png" });

  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  // Phase 0 -> Level at range bottom (near silence); phase -> 1 sweeps
  // to +6 dB, so late in the 4s loop it is much louder than the start,
  // then wraps back down.
  const { min, max } = await page.evaluate(async () => {
    let min = Infinity, max = 0;
    const end = performance.now() + 9_000;
    while (performance.now() < end) {
      const rms = window.__soundthingTest!.rms();
      min = Math.min(min, rms); max = Math.max(max, rms);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return { min, max };
  });
  expect(max).toBeGreaterThan(0.08);
  expect(min).toBeLessThan(0.01);
  // Saved knob value is untouched by the modulation.
  await expect(sound.getByRole("slider", { name: "Level", exact: true })).toHaveValue("-6");
});
