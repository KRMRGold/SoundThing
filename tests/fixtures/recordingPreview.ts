import { expect, type Locator, type Page } from "@playwright/test";

export async function expectRecordingSignal(owner: Locator | Page, minimumSeconds = 0.1) {
  const preview = owner.getByRole("group", { name: "Recording preview", exact: true });
  await expect(preview).toBeVisible();
  await expect.poll(async () => {
    const text = await preview.getByRole("timer", { name: "Recording time" }).textContent();
    const [minutes, seconds] = (text ?? "0:00.0").split(":").map(Number);
    return minutes * 60 + seconds;
  }).toBeGreaterThanOrEqual(minimumSeconds);
  await expect.poll(() => preview.getByRole("img", { name: "Live recording waveform" }).evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext("2d")!.getImageData(0, canvas.height / 2 - 3, canvas.width, 1).data;
    return pixels.some((value, index) => index % 4 === 3 && value > 100);
  })).toBe(true);
}
