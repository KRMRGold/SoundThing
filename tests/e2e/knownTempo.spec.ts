import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

// 120 BPM clicks in a file named 174 BPM: the stated tempo must win
// over audio detection, show without Loop mode, and match master.
const clicks120 = () => Buffer.from(makeToneWav({
  segments: Array.from({ length: 16 }, () => [{ freq: 880, seconds: 0.08 }, { freq: 0, seconds: 0.42 }]).flat(),
}));

test("filename BPM wins over detection, Match master, duplicate keeps tempo", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "174BPM_loop.wav", mimeType: "audio/wav", buffer: clicks120() });
  const card = page.getByRole("article", { name: "174BPM_loop.wav", exact: true }).first();
  await expect(card).toBeVisible();
  await expect(page.getByText(/174 BPM from filename/)).toBeVisible();
  // Known tempo shows (and is correctable) before Loop mode.
  await expect(card.getByLabel("Original BPM")).toHaveValue("174");
  await expect(card.getByLabel("Loop tempo")).toHaveCount(0);
  await expect(card.locator(".bpm-tools")).toHaveCount(1);
  await card.getByRole("button", { name: "Match master", exact: true }).click();
  await expect(card.getByRole("slider", { name: "BPM", exact: true })).toHaveValue("120");
  // One BPM area: knob is playback (120 after Match master), the
  // number below it is the sample's actual BPM (174), editable there.
  await expect(card.getByLabel("Original BPM")).toHaveValue("174");
  const bpmValue = card.locator(".card-playback-tempo .bpm-value");
  await expect(bpmValue).toHaveText("BPM");
  await expect(card.getByLabel("Original BPM")).toHaveCount(1);
  const dialBox = await card.locator(".card-playback-tempo .card-knob-body").boundingBox();
  const valueBox = await bpmValue.boundingBox();
  expect(dialBox && valueBox && valueBox.y).toBeGreaterThan(dialBox!.y + dialBox!.height - 1);

  // Loop + Stretch: SYNC rate follows master/original.
  await card.getByLabel("Mode").selectOption("loop");
  await card.getByRole("button", { name: "Stretch", exact: true }).click();
  await expect(card.getByRole("button", { name: "Stretch", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => page.evaluate(() => {
    const active = window.__soundthingTest!.inspectEngine();
    return active.playing[0]?.settings.playbackRate ?? 0;
  })).toBeCloseTo(120 / 174, 3);
  await page.screenshot({ path: "../../your_files/soundthing-bpm-actual.png" });

  // Duplicate import of identical audio keeps the known tempo.
  await dropAudio(page, { name: "174BPM_loop.wav", mimeType: "audio/wav", buffer: clicks120() });
  const cards = page.getByRole("article", { name: "174BPM_loop.wav", exact: true });
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(1).getByLabel("Original BPM")).toHaveValue("174");
});

test("staged file on a New Sound card keeps its filename BPM", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await blank.getByRole("button", { name: "File", exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await blank.getByRole("button", { name: "Open file", exact: true }).click();
  await (await chooser).setFiles({ name: "97BPM_groove.wav", mimeType: "audio/wav", buffer: clicks120() });
  await expect(blank.getByText("97BPM_groove.wav", { exact: true })).toBeVisible();
  await blank.getByRole("button", { name: "Make sample card →", exact: true }).click();
  const card = page.getByRole("article", { name: "97BPM_groove.wav", exact: true });
  await expect(card.getByLabel("Original BPM")).toHaveValue("97");
});
