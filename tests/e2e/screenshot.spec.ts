import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// README/demo screenshots from the actual app. Skipped in normal runs so
// CI never overwrites assets; run with SCREENSHOT=1 to refresh them.
test.skip(process.env.SCREENSHOT !== "1", "set SCREENSHOT=1 to capture");

test("capture demo canvas and shortcuts overlay", async ({ page }) => {
  await page.setViewportSize({ width: 1908, height: 977 });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await expect(page.getByRole("article", { name: "Demo bass.wav" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Chain 1" })).toBeVisible();
  await page.waitForTimeout(800); // fit-view settle
  await page.screenshot({ path: "../../your_files/soundthing-demo-readme.png" });
  await page.getByRole("button", { name: "Scenes", exact: true }).click();
  await expect(page.getByText("Intro · 1")).toBeVisible();
  await expect(page.getByText("Full · 2")).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-demo-chain-scenes.png" });
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await page.screenshot({ path: "../../your_files/soundthing-shortcuts.png" });
});

test("capture Files browser with canvas sounds and folder", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", { value: async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("Samples") });
  });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await page.evaluate(async () => {
    const samples = await (await navigator.storage.getDirectory())
      .getDirectoryHandle("Samples", { create: true });
    for (const name of ["kick.wav", "snare.wav", "break-loop.wav"]) {
      const handle = await samples.getFileHandle(name, { create: true });
      const writer = await handle.createWritable();
      await writer.write(new Uint8Array([82, 73, 70, 70]));
      await writer.close();
    }
    const recent = indexedDB.open("soundthing-recent-projects", 1);
    await new Promise<void>((resolve, reject) => {
      recent.onupgradeneeded = () => recent.result.createObjectStore("recent", { keyPath: "key" });
      recent.onsuccess = () => {
        const tx = recent.result.transaction("recent", "readwrite");
        tx.objectStore("recent").put({ key: "jungle-session.soundthing", name: "jungle-session.soundthing", at: Date.now() });
        tx.objectStore("recent").put({ key: "ambient-sketch.soundthing", name: "ambient-sketch.soundthing", at: Date.now() - 60000 });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      recent.onerror = () => reject(recent.error);
    });
  });
  await page.getByRole("button", { name: "Files", exact: true }).click();
  const files = page.getByRole("complementary", { name: "Files", exact: true });
  await files.getByRole("button", { name: "Choose folder…" }).click();
  await expect(files.getByRole("button", { name: "kick.wav", exact: true })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "../../your_files/soundthing-files-browser.png" });
});

test("capture appearance playground recent chrome", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/?playground=1");
  await expect(page.locator(".playground-topbar")).toBeVisible();
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await expect(page.locator(".playground-canvas .card-overview").first()).toBeVisible();
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Files preview" })).toBeVisible();
  await page.locator(".playground-statusbar").getByRole("button", { name: "Emergency mute", exact: true }).click();
  await expect(page.locator(".playground-toast")).toBeVisible();
  await page.locator(".playground-statusbar").getByRole("button", { name: "EQ", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Master EQ" })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "../../your_files/soundthing-playground.png" });
});
