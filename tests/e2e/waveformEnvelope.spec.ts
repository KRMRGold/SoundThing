import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio } from "../fixtures/canvasActions";

test("waveform matches fade and gate live on an instrument", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  await page.getByRole("button", { name: "Create instrument" }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const card = page.getByRole("article", { name: "Instrument tone.wav" });
  const wave = card.locator(".waveform-editor");
  const envelope = async () => JSON.parse(await wave.getAttribute("data-waveform-envelope") ?? "[]");

  // Dragging the fade handle updates the effective waveform before commit.
  const handle = wave.getByRole("button", { name: "Fade in handle" });
  const box = (await handle.boundingBox())!;
  const waveBox = (await wave.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + waveBox.width / 4, box.y + box.height / 2, { steps: 6 });
  await expect.poll(async () => (await envelope())[0]?.fades?.fadeIn ?? 0).toBeGreaterThan(0.2);
  await page.mouse.up();
  await expect(wave.locator(".waveform-fade")).toHaveCount(0); // no green fade shade

  // Gate knob chops the waveform at 50% with a visible gate line.
  const gate = card.getByRole("slider", { name: "Gate", exact: true });
  await gate.focus();
  for (let i = 0; i < 5; i += 1) await gate.press("PageDown");
  for (let i = 0; i < 5; i += 1) await gate.press("ArrowLeft");
  await expect(gate).toHaveValue("50");
  await expect(wave.locator(".waveform-gate-line")).toBeVisible();
  await expect(wave.locator(".waveform-gate-line")).toHaveAttribute("data-gate-percent", "50");
  await expect.poll(async () => (await envelope())[0]?.gateLength).toBe(50);
  // Slice flags/fade handles still present and usable.
  await expect(wave.getByRole("button", { name: "Fade out handle" })).toBeVisible();
});
