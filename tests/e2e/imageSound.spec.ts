import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

test("dropping a picture makes a sound card; modes regenerate distinct audio", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await page.locator(".canvas-wrap").evaluate(async (canvas) => {
    const picture = document.createElement("canvas");
    picture.width = 128; picture.height = 96;
    const context = picture.getContext("2d")!;
    const gradient = context.createLinearGradient(0, 0, 128, 96);
    gradient.addColorStop(0, "#101040"); gradient.addColorStop(0.5, "#ff8040"); gradient.addColorStop(1, "#ffffff");
    context.fillStyle = gradient; context.fillRect(0, 0, 128, 96);
    context.fillStyle = "#ffe060"; context.beginPath(); context.arc(92, 28, 18, 0, Math.PI * 2); context.fill();
    const blob = await new Promise<Blob>((resolve) => picture.toBlob((value) => resolve(value!), "image/png"));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([blob], "sunset.png", { type: "image/png" }));
    canvas.dispatchEvent(new DragEvent("drop", {
      bubbles: true, cancelable: true, dataTransfer,
      clientX: window.innerWidth / 2, clientY: window.innerHeight / 2,
    }));
  });

  const card = page.getByRole("article", { name: "sunset.png", exact: true });
  await expect(card).toBeVisible();
  await expect(card.locator(".image-sound-thumb")).toBeVisible();
  const picker = card.getByRole("combobox", { name: "Image sound mode" });
  await expect(picker).toHaveValue("spectrogram");

  const measure = () => page.evaluate(async () => {
    const { getDecodedAudio } = await import("/src/audio/engine.ts");
    const sourceId = window.__soundthingTest!.inspectEngine().sources.at(-1)!;
    const audio = getDecodedAudio(sourceId)!;
    const pcm = audio.getChannelData(0);
    const rms = Math.sqrt(pcm.reduce((sum, value) => sum + value * value, 0) / pcm.length);
    return { rms, duration: audio.duration, sourceId };
  });

  const spectrogram = await measure();
  expect(spectrogram.rms).toBeGreaterThan(0.03);
  expect(spectrogram.duration).toBeCloseTo(4, 0);

  await picker.selectOption("scan");
  await expect(page.locator(".status-toast")).toContainText("Brightness scan");
  const scan = await measure();
  expect(scan.sourceId).not.toBe(spectrogram.sourceId);
  expect(scan.rms).toBeGreaterThan(0.03);
  expect(Math.abs(scan.rms - spectrogram.rms)).toBeGreaterThan(0.01);

  await picker.selectOption("raw");
  await expect(page.locator(".status-toast")).toContainText("Raw bytes");
  const raw = await measure();
  expect(raw.sourceId).not.toBe(scan.sourceId);
  expect(raw.rms).toBeGreaterThan(0.03);

  // Mode + thumbnail survive reload (autosave, ~600ms debounce).
  await page.waitForTimeout(1200);
  await page.reload();
  await readyCanvas(page);
  const restored = page.getByRole("article", { name: "sunset.png", exact: true });
  await expect(restored.getByRole("combobox", { name: "Image sound mode" })).toHaveValue("raw");
  await expect(restored.locator(".image-sound-thumb")).toBeVisible();
});
