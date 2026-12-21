import { expect, test, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio } from "../fixtures/canvasActions";

const wav = makeToneWav({ segments: [{ freq: 440, seconds: 4 }] });
const masterRms = (page: Page) => page.evaluate(() => window.__soundthingTest!.rms());

test("port click opens connect menu: connect, search, create-and-wire, disconnect", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, { name: "menu-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const sound = page.getByRole("article", { name: "menu-tone.wav", exact: true });
  await expect(sound).toBeVisible();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await page.getByRole("button", { name: "Fit View" }).click();
  const wires = page.locator(".react-flow__edge.audio-wire");

  // A: click the output port, pick the compatible input.
  await sound.locator('[data-handleid="audio-out"]').click();
  let menu = page.getByRole("menu", { name: /Connect menu-tone\.wav/ });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitemcheckbox", { name: /Filter 1/ })).toBeVisible();
  await page.screenshot({ path: "test-results/connect-menu.png" });
  // C: search narrows, Enter connects the top match.
  await menu.getByLabel("Search connections").fill("filt");
  await page.keyboard.press("Enter");
  await expect(wires).toHaveCount(1);
  await expect(menu.getByRole("menuitemcheckbox", { name: /Filter 1/ })).toHaveAttribute("aria-checked", "true");

  // Create-and-wire a Delay from the same menu.
  await menu.getByRole("button", { name: "New Delay, connected" }).click();
  await expect(page.getByRole("article", { name: "Delay 1", exact: true })).toBeVisible();
  await expect(wires).toHaveCount(2);

  // B: click the Filter input, checked entry disconnects.
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  await filter.locator('[data-handleid="audio-in"]').click();
  menu = page.getByRole("menu", { name: /Feed Filter 1 from/ });
  await menu.getByRole("menuitemcheckbox", { name: /menu-tone\.wav/ }).click();
  await expect(wires).toHaveCount(1);
});

test("Panic flushes multitap heads so sound does not restart", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, { name: "panic-tone.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const sound = page.getByRole("article", { name: "panic-tone.wav", exact: true });
  await expect(sound).toBeVisible();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Multitap");
  await page.getByRole("button", { name: "Fit View" }).click();
  const tap = page.getByRole("article", { name: "Multitap 1", exact: true });
  // Wire via the new connect menu.
  await sound.locator('[data-handleid="audio-out"]').click();
  await page.getByRole("menu", { name: /Connect panic-tone\.wav/ })
    .getByRole("menuitemcheckbox", { name: /Multitap 1/ }).click();
  await page.keyboard.press("Escape");
  await tap.getByRole("slider", { name: "Spacing", exact: true }).fill("2");
  await tap.getByRole("slider", { name: "Feedback", exact: true }).fill("80");
  await sound.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => masterRms(page)).toBeGreaterThan(0.01);
  await page.waitForTimeout(1200); // heads store seconds of tone

  await page.getByRole("button", { name: "Panic", exact: true }).click();
  await expect.poll(() => masterRms(page), { timeout: 3000 }).toBeLessThan(0.005);
  // Stored head audio used to emerge after the wet mute lifted.
  await page.waitForTimeout(2500);
  expect(await masterRms(page)).toBeLessThan(0.005);
});
