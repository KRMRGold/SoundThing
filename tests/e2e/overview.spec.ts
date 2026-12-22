import { expect, test } from "@playwright/test";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";
import { makeToneWav } from "../fixtures/audio";

test.use({ viewport: { width: 1366, height: 768 } });

test("first drop keeps the rack action reachable above the footer", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "sample.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 1 }] })) });
  const action = page.getByRole("button", { name: "Create drum rack" });
  // Ratio 1 is unattainable at fractional fit zoom: IntersectionObserver
  // reports 0.9999995 for a fully visible button (subpixel rounding).
  await expect(action).toBeInViewport({ ratio: 0.99 });
  await action.click();
  await page.getByRole("button", { name: /fit view/i }).click();
  await expect(page.getByRole("article", { name: "Drum rack sample.wav" })).toBeVisible();
});

test("overview plays the demo, zooms into Pattern without restarting, and stops", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const pattern = page.locator(".card-overview").filter({ hasText: "Chain 1" });
  await expect(pattern).toBeVisible();
  const geometry = () => page.locator(".react-flow__node").evaluateAll(nodes =>
    nodes.map(node => [node.getAttribute("data-id"), (node as HTMLElement).style.transform,
      node.clientWidth, node.clientHeight]).sort());
  const before = await geometry();
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.001);
  await expect(pattern.getByText("Stop")).toBeVisible();
  await pattern.getByRole("button", { name: "Zoom to Chain 1" }).click();
  const full = page.getByRole("article", { name: "Chain 1" });
  await full.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  await expect(pattern.getByText("Play")).toBeVisible();
  await expect.poll(geometry).toEqual(before);
});

test("clicking an overview tile keeps the full card hidden under it", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const tile = page.locator(".card-overview").filter({ hasText: "Demo bass.wav" });
  await expect(tile).toBeVisible();
  // Click the tile body (not a button) to select the card while zoomed
  // out. Selection rewrites the React Flow node wrapper's class, which
  // used to wipe the manually added has-overview class and leave the
  // full card showing through under the tile buttons.
  await tile.click({ position: { x: 12, y: 12 } });
  const node = page.locator(".react-flow__node.selected");
  await expect(node).toHaveCount(1);
  await expect(tile).toBeVisible();
  const detail = node.locator(".sound-thing > :not(.react-flow__handle)").first();
  await expect(detail).toBeHidden();
  if (process.env.SCREENSHOT_OVERVIEW_CLICK) {
    await page.screenshot({ path: process.env.SCREENSHOT_OVERVIEW_CLICK });
  }
});

test("overview rack tile arms red and hysteresis holds tiles in the zoom band", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "sample.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 1 }] })) });
  await page.getByRole("button", { name: "Create drum rack" }).click();
  await expect(page.getByRole("article", { name: "Drum rack sample.wav" })).toBeVisible();
  const zoom = () => page.locator(".react-flow__viewport").evaluate(el => {
    const match = (el as HTMLElement).style.transform.match(/scale\(([\d.]+)\)/);
    return match ? Number(match[1]) : 1;
  });
  const wheel = (deltaY: number) => page.locator(".react-flow__pane").evaluate((el, dy) => {
    const rect = el.getBoundingClientRect();
    el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: dy,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }));
  }, deltaY);
  const tile = page.locator(".card-overview").filter({ hasText: "Drum rack" });
  for (let i = 0; i < 40 && await zoom() >= 0.38; i++) { await wheel(60); await page.waitForTimeout(30); }
  await expect(tile).toBeVisible();
  const arm = tile.getByRole("button", { name: "Arm", exact: true });
  await expect(tile.getByRole("button", { name: "Play groove" })).toBeVisible();
  // Rack Arm/Play groove match other tiles' buttons (sample Play) at the
  // same zoom: same height, font and padding, Play groove on one line.
  const buttonMetrics = (locator: ReturnType<typeof page.locator>) => locator.evaluate(el => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return { height: rect.height, fontSize: style.fontSize,
      padding: `${style.paddingTop} ${style.paddingRight}` };
  });
  const samplePlay = page.locator(".card-overview").filter({ hasText: "Sample" })
    .getByRole("button", { name: "Play", exact: true });
  const [sampleMetrics, armMetrics, grooveMetrics] = await Promise.all([
    buttonMetrics(samplePlay), buttonMetrics(arm),
    buttonMetrics(tile.getByRole("button", { name: "Play groove" }))]);
  for (const metrics of [armMetrics, grooveMetrics]) {
    expect(Math.abs(metrics.height - sampleMetrics.height)).toBeLessThanOrEqual(1);
    expect(metrics.fontSize).toBe(sampleMetrics.fontSize);
    expect(metrics.padding).toBe(sampleMetrics.padding);
  }
  await arm.click();
  await expect(arm).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => arm.evaluate(el => getComputedStyle(el).backgroundColor)).toBe("rgb(192, 57, 43)");
  if (process.env.SCREENSHOT_OVERVIEW) {
    await page.screenshot({ path: process.env.SCREENSHOT_OVERVIEW });
  }
  // Zoom back into the 0.38-0.42 band: hysteresis keeps the tile (and Arm).
  for (let i = 0; i < 40 && await zoom() <= 0.395; i++) { await wheel(-20); await page.waitForTimeout(30); }
  expect(await zoom()).toBeLessThanOrEqual(0.42);
  await expect(tile).toBeVisible();
  await expect(arm).toHaveAttribute("aria-pressed", "true");
  // Past 0.42 the full card returns, still armed.
  for (let i = 0; i < 40 && await zoom() <= 0.43; i++) { await wheel(-20); await page.waitForTimeout(30); }
  await expect(tile).toHaveCount(0);
  await expect(page.getByRole("article", { name: "Drum rack sample.wav" })
    .getByRole("button", { name: "Arm", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("Fit View from just above the hysteresis band restores overview tiles", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const pattern = page.locator(".card-overview").filter({ hasText: "Chain 1" });
  await expect(pattern).toBeVisible();
  const zoom = () => page.locator(".react-flow__viewport").evaluate(el => {
    const match = (el as HTMLElement).style.transform.match(/scale\(([\d.]+)\)/);
    return match ? Number(match[1]) : 1;
  });
  const wheel = (deltaY: number) => page.locator(".react-flow__pane").evaluate((el, dy) => {
    const rect = el.getBoundingClientRect();
    el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: dy,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }));
  }, deltaY);
  // Wheel up to just above the band: full cards, no tiles. The demo fit
  // zoom (~0.388) is then less than 0.06 away, so jump size alone cannot
  // tell this Fit View from a wheel step (CI #314).
  for (let i = 0; i < 40 && await zoom() <= 0.435; i++) { await wheel(-20); await page.waitForTimeout(30); }
  await expect(page.locator(".card-overview")).toHaveCount(0);
  await page.getByRole("button", { name: /fit view/i }).click();
  await expect.poll(zoom).toBeLessThan(0.40);
  await expect(pattern.getByText("Play")).toBeVisible();
});

test("overview Morph tile has a draggable XY pad and Mutate, not just a label", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const tile = page.locator(".card-overview").filter({ hasText: "Morph 1" });
  await expect(tile).toBeVisible();
  const pad = tile.getByRole("group", { name: "Overview morph XY pad" });
  await expect(pad).toBeVisible();
  await expect(tile.getByRole("button", { name: "Mutate", exact: true })).toBeVisible();
  // Pad fills most of the tile width, corners labelled.
  const tileBox = await tile.boundingBox();
  const padBox = await pad.boundingBox();
  // No full card sticks out behind its tile, for Morph or any demo
  // card: the card fills its node exactly and the tile insets inside
  // the card. Morph's old %-width sized its shell to the default
  // 530px card width while rendering 340px, so the tile spanned the
  // wider shell with the card frame poking out (Alex, 0.252.2).
  const stickingOut = await page.evaluate(() => [...document.querySelectorAll(".react-flow__node")]
    .flatMap(node => {
      const card = node.querySelector(".sound-thing")?.getBoundingClientRect();
      const tile = node.querySelector(".card-overview")?.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      if (!card || !tile) return [`${node.getAttribute("data-id")}: missing card/tile`];
      const bad: string[] = [];
      if (Math.abs(card.width - box.width) > 1 || Math.abs(card.height - box.height) > 1)
        bad.push(`${node.getAttribute("data-id")}: card ${Math.round(card.width)}x${Math.round(card.height)} != node ${Math.round(box.width)}x${Math.round(box.height)}`);
      if (tile.left < card.left - 1 || tile.right > card.right + 1
        || tile.top < card.top - 1 || tile.bottom > card.bottom + 1)
        bad.push(`${node.getAttribute("data-id")}: tile outside card`);
      return bad;
    }));
  expect(stickingOut).toEqual([]);
  expect(padBox!.width).toBeGreaterThan(tileBox!.width * 0.58);
  // Nothing in the tile hides behind the demo banner: pad and Mutate
  // sit fully above it (0.252.1 shipped with Mutate covered).
  const banner = page.locator(".demo-banner");
  await expect(banner).toBeVisible();
  const bannerBox = await banner.boundingBox();
  const mutateBox = await tile.getByRole("button", { name: "Mutate", exact: true }).boundingBox();
  expect(padBox!.y + padBox!.height).toBeLessThan(bannerBox!.y);
  expect(mutateBox!.y + mutateBox!.height).toBeLessThan(bannerBox!.y);
  expect(tileBox!.y + tileBox!.height).toBeLessThan(bannerBox!.y + 4);
  await expect(pad.getByText("A", { exact: true })).toBeVisible();
  const puck = pad.locator(".morph-puck");
  const before = await puck.evaluate(el => (el as HTMLElement).style.left);
  // Drag toward the top-right corner; the puck (and blend) follows.
  await page.mouse.move(padBox!.x + padBox!.width / 2, padBox!.y + padBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(padBox!.x + padBox!.width * 0.85, padBox!.y + padBox!.height * 0.15, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => puck.evaluate(el => (el as HTMLElement).style.left)).not.toBe(before);
  if (process.env.SCREENSHOT_MORPH_OVERVIEW) {
    await page.screenshot({ path: process.env.SCREENSHOT_MORPH_OVERVIEW });
  }
});
