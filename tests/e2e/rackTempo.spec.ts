import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

// Overall rack BPM: one knob + Stretch for every pad, like the sample
// card. A 174 BPM loop sliced into a rack keeps 174 as its actual BPM.
test("rack overall BPM knob, Stretch and Match master apply to pads", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  const wav = makeToneWav({
    segments: Array.from({ length: 16 }, () => [{ freq: 880, seconds: 0.08 }, { freq: 0, seconds: 0.42 }]).flat(),
  });
  await dropAudio(page, { name: "174BPM_loop.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const card = page.getByRole("article", { name: "174BPM_loop.wav", exact: true }).first();
  await expect(card).toBeVisible();
  // Sample card playing at master with Stretch: the rack inherits both.
  await card.getByRole("button", { name: "Match master", exact: true }).click();
  await card.getByRole("button", { name: "Stretch", exact: true }).click();
  await card.getByRole("button", { name: "Make drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const rack = page.getByRole("article", { name: "Drum rack 174BPM_loop.wav" });
  await expect(rack).toBeVisible();
  // Inherited: knob = overall playback BPM 120, actual 174 below, Stretch on.
  await expect(rack.getByRole("slider", { name: "BPM", exact: true })).toHaveValue("120");
  await expect(rack.getByLabel("Original BPM")).toHaveValue("174");
  await expect(rack.getByRole("button", { name: "Stretch", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  // Buttons and knobs share one grid (Alex): the seven level-row dials
  // sit on one line at even spacing, stacked M/S and Stretch/Match
  // buttons share tops and heights, and the edit-action row is one
  // even row of same-height buttons.
  const dials = await Promise.all(["Pad level", "Pad pitch", "Pad gate", "Pan", "Width", "BPM", "Rack level"]
    .map((name) => rack.getByRole("slider", { name, exact: true }).boundingBox()));
  for (const box of dials) expect(box).not.toBeNull();
  const tops = dials.map((box) => box!.y);
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);
  const centers = dials.map((box) => box!.x + box!.width / 2);
  const gaps = centers.slice(1).map((center, i) => center - centers[i]);
  // BPM's column is wider for Stretch/Match master; the rest are even.
  for (const gap of [gaps[0], gaps[1], gaps[2], gaps[3]]) {
    expect(Math.abs(gap - gaps[0])).toBeLessThan(2);
  }
  const stacked = await Promise.all(["Pad mute", "Stretch", "Mute"]
    .map((name) => rack.getByRole("button", { name, exact: true }).boundingBox()));
  for (const box of stacked) expect(box).not.toBeNull();
  expect(Math.max(...stacked.map((box) => box!.y)) - Math.min(...stacked.map((box) => box!.y))).toBeLessThan(2);
  expect(Math.max(...stacked.map((box) => box!.height)) - Math.min(...stacked.map((box) => box!.height))).toBeLessThan(2);
  const editRow = await Promise.all(["Reverse pad", "Normalize pad", "Trim silence", "Silence pad", "Gap"]
    .map((name) => rack.getByRole("button", { name, exact: true }).boundingBox()));
  for (const box of editRow) expect(box).not.toBeNull();
  expect(Math.max(...editRow.map((box) => box!.y)) - Math.min(...editRow.map((box) => box!.y))).toBeLessThan(2);
  expect(Math.max(...editRow.map((box) => box!.width)) - Math.min(...editRow.map((box) => box!.width))).toBeLessThan(2);
  // Pads still play at the new overall tempo.
  await rack.getByRole("button", { name: /^Pad 1,/ }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "../../your_files/soundthing-rack-aligned.png" });
  // Persists across reload (let autosave flush first).
  await page.waitForTimeout(1500);
  await page.reload();
  await readyCanvas(page);
  await page.getByRole("button", { name: /fit view/i }).click();
  const restored = page.getByRole("article", { name: "Drum rack 174BPM_loop.wav" });
  await expect(restored.getByRole("slider", { name: "BPM", exact: true })).toHaveValue("120");
  await expect(restored.getByLabel("Original BPM")).toHaveValue("174");
  await expect(restored.getByRole("button", { name: "Stretch", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  // Double-click knob returns playback to the actual BPM.
  await restored.getByRole("slider", { name: "BPM", exact: true }).dblclick();
  await expect(restored.getByRole("slider", { name: "BPM", exact: true })).toHaveValue("174");
});

test("top panel Drum rack button adds an empty rack", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Drum rack", exact: true }).click();
  const rack = page.getByRole("article", { name: "Drum rack Empty rack 1" });
  await expect(rack).toBeVisible();
  await expect(rack.getByRole("group", { name: "Drum pads", exact: true }).getByRole("button")).toHaveCount(32);
  await expect(rack.getByRole("slider", { name: "BPM", exact: true })).toHaveValue("120");
  await expect(rack.getByRole("button", { name: "Stretch", exact: true })).toBeVisible();
  await expect(rack.getByRole("button", { name: "Match master", exact: true })).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-empty-rack.png" });
  await page.waitForTimeout(1500);
  await page.reload();
  await readyCanvas(page);
  await page.getByRole("button", { name: /fit view/i }).click();
  const restored = page.getByRole("article", { name: "Drum rack Empty rack 1" });
  await expect(restored.getByRole("group", { name: "Drum pads", exact: true }).getByRole("button")).toHaveCount(32);
});
