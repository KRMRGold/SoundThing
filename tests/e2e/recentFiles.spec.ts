import { expect, test } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { readyCanvas } from "../fixtures/canvasActions";

const tone = makeToneWav({ segments: [{ freq: 440, seconds: 0.4 }] });

test("Files lists canvas sounds above the divider and folder sounds below; Add files imports", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", { value: async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("Samples") });
  });
  await page.goto("/?demo=1");
  await readyCanvas(page);
  await page.evaluate(async (bytes) => {
    const samples = await (await navigator.storage.getDirectory())
      .getDirectoryHandle("Samples", { create: true });
    const handle = await samples.getFileHandle("kick.wav", { create: true });
    const writer = await handle.createWritable();
    await writer.write(Uint8Array.from(bytes));
    await writer.close();
  }, [...tone]);

  await page.getByRole("button", { name: "Files", exact: true }).click();
  const files = page.getByRole("complementary", { name: "Files", exact: true });
  const canvasList = files.getByRole("list", { name: "Sounds in canvas" });
  await expect(canvasList.getByRole("button", { name: "Demo bass.wav" })).toBeVisible();
  await expect(canvasList.getByRole("button", { name: "Chain 1" })).toHaveCount(0);
  const separator = files.getByRole("separator", { name: "Folder sounds" });
  await expect(separator).toHaveText("");
  await expect(separator).toHaveCSS("height", "1px");
  const choose = files.getByRole("button", { name: "Choose folder…" });
  const [canvasBox, separatorBox, chooseBox] = await Promise.all([
    canvasList.boundingBox(), separator.boundingBox(), choose.boundingBox(),
  ]);
  expect(canvasBox!.y).toBeLessThan(separatorBox!.y);
  expect(separatorBox!.y).toBeLessThan(chooseBox!.y);

  await canvasList.getByRole("button", { name: "Demo hats.wav" }).click();
  await expect(canvasList.getByRole("button", { name: "Demo hats.wav" }))
    .toHaveAttribute("aria-current", "true");

  await choose.click();
  await expect(files.getByLabel("Current folder")).toHaveText("Samples");
  await files.getByRole("list", { name: "Folder contents" })
    .getByRole("button", { name: "kick.wav", exact: true }).click();
  await expect(page.getByRole("article", { name: "kick.wav", exact: true })).toBeVisible();
  await expect(canvasList.getByRole("button", { name: "kick.wav" })).toBeVisible();

  const chooser = page.waitForEvent("filechooser");
  await files.getByRole("button", { name: "Add files…" }).click();
  await (await chooser).setFiles({ name: "snare.wav", mimeType: "audio/wav", buffer: Buffer.from(tone) });
  await expect(page.getByRole("article", { name: "snare.wav", exact: true })).toBeVisible();
  await expect(canvasList.getByRole("button", { name: "snare.wav" })).toBeVisible();
});

test("recent projects persist, reopen from the stored handle, and clear", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: async () =>
      (await navigator.storage.getDirectory()).getFileHandle("song.soundthing", { create: true }) });
    Object.defineProperty(window, "showOpenFilePicker", { value: async () => [
      await (await navigator.storage.getDirectory()).getFileHandle("song.soundthing"),
    ] });
    Object.defineProperty(FileSystemFileHandle.prototype, "queryPermission", { value: async () => "granted" });
    Object.defineProperty(FileSystemFileHandle.prototype, "requestPermission", { value: async () => "granted" });
  });
  await page.goto("/");
  await readyCanvas(page);
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect(page.locator(".status-toast")).toHaveText("Saved song.soundthing.");

  await page.reload();
  await readyCanvas(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  await expect(settings.getByRole("list", { name: "Recent projects" })
    .getByRole("button", { name: "song.soundthing" })).toBeVisible();
  await settings.getByRole("button", { name: "Close settings", exact: true }).click();

  await page.getByRole("button", { name: "Files", exact: true }).click();
  const files = page.getByRole("complementary", { name: "Files", exact: true });
  const recent = files.getByRole("list", { name: "Recent project list" });
  await recent.getByRole("button", { name: "song.soundthing" }).click();
  await expect(page.locator(".status-toast")).toContainText("Opened song.soundthing");

  await files.getByRole("region", { name: "Recent projects" })
    .getByRole("button", { name: "Clear", exact: true }).click();
  await expect(recent.getByRole("button", { name: "song.soundthing" })).toHaveCount(0);
  await expect(files.getByText("No recent projects yet.")).toBeVisible();
  await page.reload();
  await readyCanvas(page);
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await expect(files.getByText("No recent projects yet.")).toBeVisible();
});
