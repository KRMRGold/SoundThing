import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

const rms = (page: Page) => page.evaluate(() => window.__soundthingTest!.rms());
const bypassButton = (card: Locator) =>
  card.getByRole("button", { name: "Bypass", exact: true });

async function openCardMenu(card: Locator) {
  await card.click({ button: "right", position: { x: 70, y: 18 } });
}

test("bypass/enable selected bypass-capable cards as one undo step", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const sound = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(sound).toBeVisible();
  const add = page.getByRole("combobox", { name: "Add effects or modulation" });
  const filter = page.getByRole("article", { name: "Filter 1", exact: true });
  const delay = page.getByRole("article", { name: "Delay 1", exact: true });
  const lfo = page.getByRole("article", { name: "LFO 1", exact: true });
  await add.selectOption("Filter");
  await expect(filter).toBeVisible();
  await add.selectOption("Delay");
  await expect(delay).toBeVisible();
  await page.getByRole("button", { name: "Modulator", exact: true }).click();
  await expect(lfo).toBeVisible();
  await page.getByRole("button", { name: "Fit View", exact: true }).click();
  await expect(filter).toBeVisible();

  // Route the tone through a closed filter so bypass is audible.
  const summary = sound.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const route = sound.getByRole("checkbox", { name: "Filter 1", exact: true });
  if (!(await route.isChecked())) await route.press("Space");
  await summary.press("Enter");
  await filter.getByRole("slider", { name: "Cutoff", exact: true }).press("Home");
  await sound.getByLabel("Mode", { exact: true }).selectOption("loop");
  await sound.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => rms(page), { timeout: 20_000 }).toBeGreaterThan(0.0001) // closed filter; Firefox reads ~0.00018;
  const filteredRms = await rms(page);

  // Select everything (sound card included) and bypass the group.
  await sound.locator(".sound-thing-top").click();
  await page.keyboard.press("Control+a");
  await openCardMenu(filter);
  const menu = page.getByRole("menu", { name: /Card menu/ });
  await expect(menu.getByRole("button", { name: "Bypass selected (3)", exact: true })).toBeEnabled();
  await expect(menu.getByRole("button", { name: "Enable selected (3)", exact: true })).toBeDisabled();
  if (process.env.SCREENSHOT === "1") {
    await page.screenshot({ path: "../../your_files/soundthing-multi-bypass.png" });
  }
  await menu.getByRole("button", { name: "Bypass selected (3)", exact: true }).click();
  for (const card of [filter, delay, lfo]) {
    await expect(bypassButton(card)).toHaveAttribute("aria-pressed", "true");
  }
  // Sound card untouched: still playing, and the closed filter is bypassed.
  await expect(sound.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect.poll(() => rms(page), { timeout: 10_000 }).toBeGreaterThan(filteredRms * 3);

  // One undo restores the whole group; redo re-applies it.
  await page.keyboard.press("Control+z");
  for (const card of [filter, delay, lfo]) {
    await expect(bypassButton(card)).toHaveAttribute("aria-pressed", "false");
  }
  await page.keyboard.press("Control+Shift+z");
  for (const card of [filter, delay, lfo]) {
    await expect(bypassButton(card)).toHaveAttribute("aria-pressed", "true");
  }

  // Enable selected from the menu (all bypassed: Bypass now disabled).
  await openCardMenu(filter);
  await expect(menu.getByRole("button", { name: "Bypass selected (3)", exact: true })).toBeDisabled();
  await menu.getByRole("button", { name: "Enable selected (3)", exact: true }).click();
  for (const card of [filter, delay, lfo]) {
    await expect(bypassButton(card)).toHaveAttribute("aria-pressed", "false");
  }

  // Mixed state: bypass Delay alone, then group-bypass the rest.
  await bypassButton(delay).click();
  await expect(bypassButton(delay)).toHaveAttribute("aria-pressed", "true");
  await openCardMenu(filter);
  await expect(menu.getByRole("button", { name: "Bypass selected (3)", exact: true })).toBeEnabled();
  await expect(menu.getByRole("button", { name: "Enable selected (3)", exact: true })).toBeEnabled();
  await menu.getByRole("button", { name: "Bypass selected (3)", exact: true }).click();
  for (const card of [filter, delay, lfo]) {
    await expect(bypassButton(card)).toHaveAttribute("aria-pressed", "true");
  }
  // The mixed group edit is also one undo step (back to Delay-only).
  await page.keyboard.press("Control+z");
  await expect(bypassButton(filter)).toHaveAttribute("aria-pressed", "false");
  await expect(bypassButton(delay)).toHaveAttribute("aria-pressed", "true");
  await expect(bypassButton(lfo)).toHaveAttribute("aria-pressed", "false");

  // Unselected cards are unaffected: select only the LFO and bypass it.
  // Clicking a card in a multi-selection keeps the group (drag
  // behavior), so deselect on empty canvas first, then select only
  // the LFO; otherwise the menu label stays "Bypass selected (3)".
  const empty = await page.evaluate(() => {
    for (let y = 120; y < innerHeight - 80; y += 20)
      for (let x = 20; x < innerWidth - 20; x += 20)
        if (document.elementFromPoint(x, y)?.classList.contains("react-flow__pane")) return { x, y };
    throw new Error("no empty canvas point");
  });
  await page.mouse.click(empty.x, empty.y);
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);
  await lfo.locator(".sound-thing-heading strong").click({ force: true });
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  await openCardMenu(lfo);
  await menu.getByRole("button", { name: "Bypass selected", exact: true }).click();
  await expect(bypassButton(lfo)).toHaveAttribute("aria-pressed", "true");
  await expect(bypassButton(filter)).toHaveAttribute("aria-pressed", "false");
  await expect(bypassButton(delay)).toHaveAttribute("aria-pressed", "true");
});
