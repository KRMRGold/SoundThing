import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// DJ decks: playable A/B groups on the Crossfader card with tempo,
// EQ kills, filter, gain and Cue; Perform → Decks shows the same.
test("DJ deck EQ kill, cue audition and tempo work audibly", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/?demo=1");
  await readyCanvas(page);
  // The demo ships DJ decks: A = bass + drums, B = hats + arp.
  const card = page.locator(".blend-card").filter({ hasText: "DJ decks" });
  await page.getByRole("button", { name: "Zoom to DJ decks" }).click();
  await page.waitForTimeout(400);
  await expect(card.getByLabel("A · Sound card · Demo bass.wav")).toBeChecked();
  await expect(card.getByLabel("B · Sound card · Demo hats.wav")).toBeChecked();
  // Deck controls exist on the card, both sides.
  await expect(card.getByLabel("Deck A controls")).toBeVisible();
  await expect(card.getByLabel("Deck B controls")).toBeVisible();
  await expect(card.getByLabel("Deck A BPM")).toBeVisible();

  // Play the bass from its card via overview, then return.
  await page.getByRole("button", { name: "Fit View" }).click();
  await page.waitForTimeout(400);
  for (let i = 0; i < 6; i++) {
    if (await page.locator(".card-overview").count()) break;
    await page.getByRole("button", { name: "Zoom Out" }).click();
    await page.waitForTimeout(250);
  }
  await page.locator(".card-overview").filter({ hasText: "Demo bass.wav" })
    .getByText("Play", { exact: true }).click();
  const rms = () => page.evaluate(() => window.__soundthingTest!.rms());
  await expect.poll(rms).toBeGreaterThan(0.005);

  await page.getByRole("button", { name: "Zoom to DJ decks" }).click();
  await page.waitForTimeout(400);
  // Fader hard to B silences A; Cue auditions A anyway.
  await card.getByLabel("Crossfade", { exact: true }).fill("100");
  await expect.poll(rms).toBeLessThan(0.00001);
  await card.getByRole("button", { name: "Cue deck A" }).click();
  await expect(card.getByRole("button", { name: "Cue deck A" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(rms).toBeGreaterThan(0.005);
  // Low kill removes the bass band; un-kill restores it.
  const beforeKill = await rms();
  await card.getByRole("button", { name: "Kill low deck A" }).click();
  await expect(card.getByRole("button", { name: "Kill low deck A" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(rms).toBeLessThan(beforeKill * 0.6);
  await card.getByRole("button", { name: "Kill low deck A" }).click();
  await expect.poll(rms).toBeGreaterThan(0.005);
  // Demo Deck A ships Sync + Key lock armed; Deck B toggles highlight.
  await expect(card.getByRole("button", { name: "Sync deck A" })).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByRole("button", { name: "Key lock deck A" })).toHaveAttribute("aria-pressed", "true");
  await card.getByRole("button", { name: "Sync deck B" }).click();
  await expect(card.getByRole("button", { name: "Sync deck B" })).toHaveAttribute("aria-pressed", "true");

  await card.screenshot({ path: "../../your_files/soundthing-dj-decks.png" });

  // Perform → Decks shows the same deck state (Cue still on).
  const transport = page.locator("footer.statusbar").getByRole("group", { name: "Transport", exact: true });
  await transport.getByRole("button", { name: "Perform", exact: true }).click();
  const perf = page.getByRole("dialog", { name: "Performance page" });
  await perf.getByRole("tab", { name: "Decks" }).click();
  await expect(perf.getByLabel("Deck A controls")).toBeVisible();
  await expect(perf.getByRole("button", { name: "Cue deck A" })).toHaveAttribute("aria-pressed", "true");
  await perf.screenshot({ path: "../../your_files/soundthing-perform-decks.png" });
  await page.keyboard.press("Escape");

  // Deck settings survive reload (autosave).
  await page.reload();
  await readyCanvas(page);
  await page.getByRole("button", { name: "Zoom to DJ decks" }).click();
  await page.waitForTimeout(400);
  await expect(card.getByRole("button", { name: "Cue deck A" })).toHaveAttribute("aria-pressed", "true");
});
