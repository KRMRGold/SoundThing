import { expect, test } from "@playwright/test";
import { dropAudio, readyCanvas } from "../fixtures/canvasActions";
import { makeToneWav } from "../fixtures/audio";

test.use({ viewport: { width: 1366, height: 768 } });

test("first drop keeps the rack action reachable above the footer", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "sample.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 1 }] })) });
  const action = page.getByRole("button", { name: "Create drum rack" });
  await expect(action).toBeInViewport({ ratio: 1 });
  await action.click();
  await page.getByRole("button", { name: /fit view/i }).click();
  await expect(page.getByRole("article", { name: "Drum rack sample.wav" })).toBeVisible();
});

test("overview plays the demo, zooms into Pattern without restarting, and stops", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);
  const pattern = page.locator(".card-overview").filter({ hasText: "Pattern 1" });
  await expect(pattern).toBeVisible();
  const geometry = () => page.locator(".react-flow__node").evaluateAll(nodes =>
    nodes.map(node => [node.getAttribute("data-id"), (node as HTMLElement).style.transform,
      node.clientWidth, node.clientHeight]).sort());
  const before = await geometry();
  await pattern.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeGreaterThan(0.001);
  await expect(pattern.getByText("Stop")).toBeVisible();
  await pattern.getByRole("button", { name: "Zoom to Pattern 1" }).click();
  const full = page.getByRole("article", { name: "Pattern 1" });
  await full.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByRole("button", { name: /fit view/i }).click();
  await expect(pattern.getByText("Play")).toBeVisible();
  await expect.poll(geometry).toEqual(before);
});
