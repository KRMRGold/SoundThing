import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test("chain clip launch, draw filter morph, auto BPM on drop", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);

  // Drop a 120 BPM click loop: detected tempo seeds the card.
  const segments = Array.from({ length: 16 }, () => [{ freq: 880, seconds: 0.08 }, { freq: 0, seconds: 0.42 }]).flat();
  await dropAudio(page, { name: "clicks120.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments })) });
  const card = page.getByRole("article", { name: "clicks120.wav", exact: true });
  await expect(card).toBeVisible();
  await card.getByLabel("Mode").selectOption("loop");
  const original = card.getByLabel("Original BPM");
  await expect(original).toBeVisible();
  const bpm = Number(await original.inputValue());
  expect(Math.abs(bpm - 120)).toBeLessThan(4);
  await expect(card.getByRole("button", { name: "Detect", exact: true })).toBeVisible();

  // Chain: per-lane Clip range + duplicate lane + launch one lane.
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const chain = page.locator(".pattern-card");
  await expect(chain).toBeVisible();
  await chain.getByLabel("Add column").selectOption({ label: "Sound · clicks120.wav" });
  await chain.getByLabel("Add cell to column 1").selectOption({ label: "Sound · clicks120.wav" });
  await expect(chain.getByLabel("Clip start for lane 1")).toBeVisible();
  await chain.getByLabel("Clip end for lane 1").fill("1");
  await chain.getByLabel("Clip end for lane 1").press("Enter");
  await expect(chain.getByLabel("Clip end for lane 1")).toHaveValue("1");
  await chain.getByRole("button", { name: "Duplicate lane 1" }).click();
  await expect(chain.getByLabel("Clip start for lane 2")).toBeVisible();
  await page.getByRole("button", { name: "Fit View" }).click();
  await chain.getByRole("button", { name: "Launch lane 1" }).click();
  await expect(chain.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await chain.getByRole("button", { name: "Stop", exact: true }).click();

  // Draw freeform filter: curves A/B segmented + Morph knob.
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  const filter = page.locator("article").filter({ has: page.getByLabel("Filter type") }).last();
  await filter.getByLabel("Filter type").selectOption("draw");
  await expect(filter.getByRole("button", { name: "Curve A" })).toHaveAttribute("aria-pressed", "true");
  await filter.getByRole("button", { name: "Curve B" }).click();
  await expect(filter.getByRole("button", { name: "Curve B" })).toHaveAttribute("aria-pressed", "true");
  await expect(filter.getByRole("slider", { name: "Morph", exact: true })).toBeVisible();
  await filter.getByRole("slider", { name: "Morph", exact: true }).press("End");
  await expect(filter.getByLabel(/Draw filter curve B/)).toBeVisible();

  await page.screenshot({ path: "../../your_files/soundthing-clip-draw-tempo.png" });
});
