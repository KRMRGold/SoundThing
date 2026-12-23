import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

// Every knob right-clicks to the same menu: automate (Add LFO /
// Automation / Record movement / MIDI Learn) when the knob is a
// modulation target — Chain knobs included — plus Bookmark/recall
// and Reset on all knobs, automatable or not.
test("Chain knob menu automates, bookmarks, recalls, and resets", async ({ page }) => {
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const chain = page.locator(".pattern-card");
  await expect(chain).toBeVisible();
  await page.getByRole("button", { name: "Fit View" }).click();

  const chance = chain.getByRole("slider", { name: "Chance", exact: true });
  await chance.fill("60");
  await chance.click({ button: "right" });
  const menu = page.getByRole("dialog", { name: "Chance knob menu" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("button", { name: "Add LFO", exact: true })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Add Automation", exact: true })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Record movement", exact: true })).toBeVisible();
  await expect(menu.getByRole("button", { name: "MIDI Learn CC", exact: true })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-knob-menu.png" });

  // Bookmark 60, move away, recall from the menu.
  await menu.getByRole("button", { name: /Bookmark/ }).click();
  await expect(menu).toBeHidden();
  await chance.fill("20");
  await chance.click({ button: "right" });
  await menu.getByRole("button", { name: /Recall bookmark 1/ }).click();
  await expect(chance).toHaveValue("60");

  // Reset returns to the knob default.
  await chance.click({ button: "right" });
  await menu.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(chance).toHaveValue("100");

  // Add LFO from the menu maps it to Chain chance.
  await chance.click({ button: "right" });
  await menu.getByRole("button", { name: "Add LFO", exact: true }).click();
  const lfo = page.getByRole("article", { name: "LFO 1", exact: true });
  await expect(lfo).toBeVisible();
  await expect(lfo.getByRole("list", { name: "Mapped parameters" })).toContainText("Chain chance");
  await expect(page.locator(".modulation-wire")).toHaveCount(1);

  // Reopening shows the automation source and removal.
  await chance.click({ button: "right" });
  await expect(menu).toContainText("Automated by LFO 1");
  await menu.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("non-automatable knobs still get bookmark and reset, no fake automation", async ({ page }) => {
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 3 }] })) });
  await page.getByRole("button", { name: "Chain", exact: true }).click();
  const chain = page.locator(".pattern-card");
  await chain.getByLabel("Add column").selectOption({ label: "Sound · tone.wav" });
  await page.getByRole("button", { name: "Fit View" }).click();

  const seed = chain.getByRole("slider", { name: "Seed", exact: true });
  await seed.fill("42");
  await seed.click({ button: "right" });
  const menu = page.getByRole("dialog", { name: "Seed knob menu" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("button", { name: "Add LFO", exact: true })).toHaveCount(0);
  await expect(menu.getByRole("button", { name: /Bookmark/ })).toBeVisible();
  await menu.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(seed).toHaveValue("0");
});
