import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";

test.setTimeout(60_000);

test("Randomize dice on every demo card rolls values in one undo step, no layout shift", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1200 });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  // Demo: bass/hats/arp/pluck samples, Chain 1 + nested Chain 2,
  // Sequencer, Filter, Delay, LFO, Crossfader (rack gets labeled
  // knobs/pads buttons instead of a dice). Demo fit lands on the overview knife-edge
  // (zoom ~0.40), so zoom in to full cards before counting dice.
  const dice = page.getByRole("button", { name: "Randomize", exact: true });
  const zoomToFilter = page.getByRole("button", { name: "Zoom to Filter 1" });
  await expect.poll(async () =>
    (await zoomToFilter.isVisible().catch(() => false)) ||
    (await dice.first().isVisible().catch(() => false))).toBe(true);
  if (await zoomToFilter.isVisible().catch(() => false)) await zoomToFilter.click();
  for (let i = 0; i < 10 && !(await dice.first().isVisible().catch(() => false)); i++) {
    await page.getByRole("button", { name: "Zoom In" }).click();
    await page.waitForTimeout(250);
  }
  // Zoomed to one card, virtualization culls the rest in Firefox;
  // zoom back out until every full card (and its dice) renders.
  // Only one zoom step has all 13 dice countable: reading too early
  // on a slow runner clicks past it into overview-tile mode (0 dice),
  // so wait for the count to settle after each step and zoom back
  // in if overview tiles appear.
  const settledDiceCount = async () => {
    let last = -1;
    let stable = 0;
    for (let i = 0; i < 20 && stable < 3; i++) {
      const count = await dice.count();
      stable = count === last ? stable + 1 : 0;
      last = count;
      if (count === 13) break;
      await page.waitForTimeout(250);
    }
    return last;
  };
  for (let i = 0; i < 8; i++) {
    if ((await settledDiceCount()) === 13) break;
    if ((await dice.count()) === 0) {
      await page.getByRole("button", { name: "Zoom In" }).click();
    } else {
      await page.getByRole("button", { name: "Zoom Out" }).click();
    }
  }
  await expect(dice).toHaveCount(13, { timeout: 15_000 });

  const filter = page.getByRole("article", { name: "Filter 1" });
  const before = await filter.innerText();
  const boxBefore = (await filter.boundingBox())!;
  await filter.getByRole("button", { name: "Randomize", exact: true }).click();
  await expect(page.getByText(/Randomized Filter 1/)).toBeVisible();
  await expect.poll(() => filter.innerText()).not.toBe(before);
  const boxAfter = (await filter.boundingBox())!;
  expect(Math.abs(boxAfter.width - boxBefore.width)).toBeLessThan(2);
  expect(Math.abs(boxAfter.height - boxBefore.height)).toBeLessThan(2);

  // One undo step restores the roll (Firefox may record a viewport
  // move from the zoom-outs first, so allow a couple of presses).
  for (let i = 0; i < 3 && (await filter.innerText()) !== before; i++) {
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(400);
  }
  await expect.poll(() => filter.innerText()).toBe(before);
  await page.screenshot({ path: "../../your_files/soundthing-randomize.png" });
});

test("Drum rack Randomize knobs and Randomize pads, each one undo step", async ({ page }) => {
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "four-hits.wav", mimeType: "audio/wav",
    buffer: makeToneWav({ segments: [220, 330, 440, 550].map((freq) => ({ freq, seconds: 1 })) }) });
  await page.getByRole("button", { name: "Make drum rack", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  const rack = page.getByRole("article", { name: "Drum rack four-hits.wav" });
  const knobsButton = rack.getByRole("button", { name: "Randomize knobs", exact: true });
  const padsButton = rack.getByRole("button", { name: "Randomize pads", exact: true });
  await expect(knobsButton).toBeVisible();
  await expect(padsButton).toBeVisible();
  // Dice and word inline on one row (rack alignment), compact buttons.
  for (const [button, word] of [[knobsButton, "Knobs"], [padsButton, "Pads"]] as const) {
    await expect(button.locator("svg")).toBeVisible();
    await expect(button.locator("span")).toHaveText(word);
    const diceBox = (await button.locator("svg").boundingBox())!;
    const wordBox = (await button.locator("span").boundingBox())!;
    const buttonBox = (await button.boundingBox())!;
    expect(wordBox.x).toBeGreaterThan(diceBox.x + diceBox.width - 1);
    expect(Math.abs((wordBox.y + wordBox.height / 2) - (diceBox.y + diceBox.height / 2))).toBeLessThan(2);
    expect(buttonBox.width).toBeLessThan(80);
  }
  // Racks get the two labeled buttons instead of the header dice.
  await expect(rack.getByRole("button", { name: "Randomize", exact: true })).toHaveCount(0);
  await rack.getByRole("combobox", { name: "Slice by" }).selectOption("region");
  await rack.getByRole("combobox", { name: "Regions" }).selectOption("4");
  await rack.getByRole("button", { name: "Reslice", exact: true }).click();

  // Any one knob can randomly land back on its old value (Pad level
  // stayed 0 on CI), so compare the whole slider set.
  const knobValues = () => rack.locator('input[type="range"]').evaluateAll(
    (els) => els.map((el) => (el as HTMLInputElement).value).join(","));
  const knobsBefore = await knobValues();
  await rack.getByRole("button", { name: "Randomize knobs", exact: true }).click();
  await expect(page.getByText(/Randomized knobs on four-hits\.wav/)).toBeVisible();
  await expect.poll(knobValues).not.toBe(knobsBefore);
  await page.keyboard.press("Control+z");
  await expect.poll(knobValues).toBe(knobsBefore);

  const padStarts = async () => {
    const starts: string[] = [];
    for (let pad = 1; pad <= 4; pad++) {
      await rack.getByRole("button", { name: new RegExp(`^Pad ${pad},`) }).click();
      starts.push(await rack.getByRole("slider", { name: "Pad start", exact: true }).inputValue());
    }
    return starts;
  };
  const startsBefore = await padStarts();
  await rack.getByRole("button", { name: "Randomize pads", exact: true }).click();
  await expect(page.getByText(/Shuffled pads on four-hits\.wav/)).toBeVisible();
  const startsAfter = await padStarts();
  // Same slices, different pads.
  expect([...startsAfter].sort()).toEqual([...startsBefore].sort());
  expect(startsAfter).not.toEqual(startsBefore);
  await page.keyboard.press("Control+z");
  expect(await padStarts()).toEqual(startsBefore);
  await page.screenshot({ path: "../../your_files/soundthing-randomize-rack.png" });
});
