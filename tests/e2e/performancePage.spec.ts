import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// Performance page: Perform opens one overlay with Scenes / Decks /
// Footswitch views over the live engines (demo has scenes + Morph).
test("performance page scenes, decks and footswitch work", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  // Perform lives in the bottom transport group, not the top View group.
  const transport = page.locator("footer.statusbar").getByRole("group", { name: "Transport", exact: true });
  await expect(page.locator("header.topbar").getByRole("button", { name: "Perform", exact: true })).toHaveCount(0);
  await transport.getByRole("button", { name: "Perform", exact: true }).click();
  const perf = page.getByRole("dialog", { name: "Performance page" });
  await expect(perf).toBeVisible();

  // A: scene pads + Morph pad.
  await expect(perf.getByRole("button", { name: "Intro", exact: true })).toBeVisible();
  await expect(perf.getByLabel("Morph XY pad")).toBeVisible();
  await perf.getByRole("button", { name: "Groove", exact: true }).click();
  await expect(perf.getByRole("button", { name: "Groove", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  // B: decks list playable cards with toggles.
  await perf.getByRole("tab", { name: "Decks" }).click();
  await expect(perf.getByLabel("Deck A", { exact: true })).toBeVisible();
  await expect(perf.getByLabel("Deck B", { exact: true })).toBeVisible();
  await expect(perf.locator(".perf-toggle").first()).toBeVisible();

  // C: footswitch pads + keyboard 1 plays, 4 mutes (stops all).
  await perf.getByRole("tab", { name: "Footswitch" }).click();
  await expect(perf.getByRole("button", { name: /Next scene/ })).toBeEnabled();
  await page.keyboard.press("4"); // mute: stops everything
  await expect(perf.getByRole("button", { name: /Play/ }).first()).toBeVisible();
  await expect(perf.getByRole("button", { name: /Muted/ })).toBeVisible();
  await page.keyboard.press("4"); // unmute: output reopens
  await page.keyboard.press("1");
  await expect(perf.getByRole("button", { name: /Stop/ }).first()).toBeVisible();
  await page.keyboard.press("4"); // mute stops it again
  await expect(perf.getByRole("button", { name: /Play/ }).first()).toBeVisible();
  await page.keyboard.press("4"); // leave unmuted

  await page.keyboard.press("Escape");
  await expect(perf).toBeHidden();

  // The transport Perform button stays reachable while the page is open
  // (the overlay covers the canvas only, not the footer), so it toggles
  // the page closed too — modulation.spec.ts relies on this.
  await transport.getByRole("button", { name: "Perform", exact: true }).click();
  await expect(perf).toBeVisible();
  await transport.getByRole("button", { name: "Perform", exact: true }).click();
  await expect(perf).toBeHidden();
});
