import { expect, test, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { makeToneWav } from "../fixtures/audio";

const tone = makeToneWav({ segments: [440, 880, 1320].map((freq) => ({ freq, seconds: 0.4 })) });

async function openFiles(page: Page) {
  await page.getByRole("button", { name: "Files", exact: true }).click();
  return page.getByRole("complementary", { name: "Files", exact: true });
}

test("browses subfolders, exports a faded WAV safely and reloads an editable card preset", async ({ page }) => {
  test.setTimeout(60_000); // long multi-step flow; 30s default flakes under parallel load
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", { value: async (options: { mode: string; startIn?: FileSystemDirectoryHandle }) => {
      sessionStorage.setItem("folder-mode", options.mode);
      sessionStorage.setItem("folder-start", options.startIn?.name ?? "");
      return (await navigator.storage.getDirectory()).getDirectoryHandle("Samples");
    } });
    Object.defineProperty(FileSystemDirectoryHandle.prototype, "queryPermission", { value: async () =>
      sessionStorage.getItem("allow-writes") ? "granted" : "prompt",
    });
    Object.defineProperty(FileSystemDirectoryHandle.prototype, "requestPermission", { value: async () => {
      sessionStorage.setItem("allow-writes", "1");
      return "granted";
    } });
  });
  await page.goto("/");
  await page.evaluate(async (bytes) => {
    const root = await navigator.storage.getDirectory();
    const samples = await root.getDirectoryHandle("Samples", { create: true });
    const hits = await samples.getDirectoryHandle("Hits", { create: true });
    for (const [name, data] of [["tones.wav", Uint8Array.from(bytes)], ["TONES-selection.wav", "Existing file"], ["notes.txt", "Notes"]] as const) {
      const handle = await hits.getFileHandle(name, { create: true });
      const writer = await handle.createWritable();
      await writer.write(data);
      await writer.close();
    }
  }, [...tone]);
  const canvas = page.locator(".canvas-wrap");
  const initialWidth = (await canvas.boundingBox())!.width;
  const files = await openFiles(page);
  // Panels overlay the canvas since 0.129 instead of shrinking it.
  expect((await canvas.boundingBox())!.width).toBe(initialWidth);
  await expect(files).toBeVisible();
  await files.getByRole("button", { name: "Choose folder…" }).click();
  await files.getByRole("button", { name: "Parent folder" }).click();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("folder-start"))).toBe("Samples");
  expect(await page.evaluate(() => sessionStorage.getItem("folder-mode"))).toBe("read");
  await files.getByRole("button", { name: "Hits", exact: true }).click();
  await expect(files.getByLabel("Current folder")).toHaveText("Samples / Hits");
  await expect(files.getByText("notes.txt")).toHaveCount(0);
  await files.getByRole("searchbox", { name: "Filter files" }).fill("tones.wav");
  const row = files.getByRole("button", { name: "tones.wav", exact: true });
  await expect(files.getByRole("list", { name: "Folder contents" }).getByRole("button", { name: "tones.wav", exact: true })).toHaveCount(1);
  const previewVolume = files.getByRole("slider", { name: "Preview volume" });
  await expect(previewVolume).toHaveValue("35");
  await previewVolume.fill("60");
  await files.getByRole("button", { name: "Preview tones.wav" }).click();
  await expect(files.getByRole("button", { name: "Stop preview tones.wav" })).toBeVisible();
  await expect(previewVolume).toHaveValue("60");
  await expect(page.locator(".sound-thing")).toHaveCount(0);
  await files.getByRole("button", { name: "Stop preview tones.wav" }).click();
  await row.dragTo(canvas, { targetPosition: { x: 270, y: 140 } });
  const card = page.getByRole("article", { name: "tones.wav", exact: true });
  await expect(card).toBeVisible();

  await page.getByRole("button", { name: "Fit View" }).click();
  await card.getByRole("slider", { name: "Start", exact: true }).fill("0.4");
  await card.getByRole("slider", { name: "End", exact: true }).fill("0.8");
  await card.getByRole("slider", { name: "Fade In", exact: true }).fill("0.16");
  await card.getByRole("slider", { name: "Pitch", exact: true }).fill("7");
  const downloads: string[] = [];
  page.on("download", (download) => downloads.push(download.suggestedFilename()));
  await files.getByRole("searchbox", { name: "Filter files" }).fill("");
  await card.getByLabel("Drag selected audio", { exact: true }).dragTo(files.getByRole("searchbox", { name: "Filter files" }));
  await expect(files.getByText("tones-selection.wav", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("allow-writes"))).toBeNull();
  await files.getByRole("button", { name: "Save in folder" }).click();
  await expect(files.getByRole("status")).toHaveText("Saved tones-selection-2.wav");
  await expect(files.getByRole("button", { name: "tones-selection-2.wav", exact: true })).toBeVisible();
  const audio = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await (await root.getDirectoryHandle("Samples")).getDirectoryHandle("Hits");
    const original = await (await folder.getFileHandle("TONES-selection.wav")).getFile();
    const wav = await (await folder.getFileHandle("tones-selection-2.wav")).getFile();
    const header = new DataView(await wav.arrayBuffer());
    const rate = header.getUint32(24, true);
    const peak = (from: number, to: number) => {
      let value = 0;
      for (let frame = Math.round(from * rate); frame < Math.round(to * rate); frame++) {
        value = Math.max(value, Math.abs(header.getFloat32(44 + frame * 4, true)));
      }
      return value;
    };
    return { original: await original.text(), length: header.getUint32(40, true) / (rate * header.getUint16(32, true)),
      faded: peak(0.02, 0.03), middle: peak(0.2, 0.3) };
  });
  expect(audio.original).toBe("Existing file");
  expect(audio.length).toBeCloseTo(0.4, 4);
  expect(audio.faded).toBeLessThan(0.04);
  expect(audio.middle).toBeGreaterThan(0.24);

  await card.locator(".sound-thing-heading strong").click();
  await files.getByRole("button", { name: "Save card…" }).click();
  await files.getByRole("button", { name: "Save in folder" }).click();
  await expect(files.getByRole("status")).toHaveText("Saved tones.soundthing-card");
  await files.getByRole("button", { name: "tones.soundthing-card", exact: true }).press("Enter");
  const copies = page.getByRole("article", { name: "tones.wav", exact: true });
  await expect(copies).toHaveCount(2);
  await expect(copies.last().getByRole("slider", { name: "Pitch", exact: true })).toHaveValue("7");
  await expect(copies.last().getByRole("slider", { name: "Fade In", exact: true })).toHaveValue("0.16");
  await expect(copies.last().getByRole("slider", { name: "Start", exact: true })).toHaveValue("0.4");
  await copies.last().getByRole("slider", { name: "Pitch", exact: true }).fill("-3");
  await expect(copies.first().getByRole("slider", { name: "Pitch", exact: true })).toHaveValue("7");
  expect(await page.evaluate(() => window.__soundthingTest!.inspectEngine().sources.length)).toBe(1);

  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Reverb");
  // Fit View can park cards under the overlaying Files panel (the wider
  // sound cards widen the fit bounds), so drag and select with the
  // panel closed, then reopen it to save.
  await files.getByRole("button", { name: "Close files" }).click();
  await page.getByRole("button", { name: "Fit View" }).click();
  const reverb = page.getByRole("article", { name: "Reverb 1", exact: true });
  await copies.first().getByLabel("Drag selected audio", { exact: true })
    .dragTo(reverb.getByRole("group", { name: "Impulse response drop target" }));
  await expect(reverb.getByRole("combobox", { name: "Impulse response" }).locator("option:checked")).toHaveText("tones.wav");
  await reverb.locator(".sound-thing-heading strong").click();
  await openFiles(page);
  await files.getByRole("button", { name: "Save card…" }).click();
  await files.getByRole("button", { name: "Save in folder" }).click();
  await expect(files.getByRole("status")).toHaveText("Saved Reverb 1.soundthing-card");
  await files.getByRole("button", { name: "Reverb 1.soundthing-card", exact: true }).press("Enter");
  await expect(reverb).toHaveCount(2);
  await expect(reverb.last().getByRole("combobox", { name: "Impulse response" }).locator("option:checked")).toHaveText("tones.wav");
  expect(downloads).toEqual([]);
  await files.getByRole("button", { name: "Close files" }).click();
  await expect(files).toBeHidden();
  expect((await canvas.boundingBox())!.width).toBe(initialWidth);
  await openFiles(page);
  await expect(previewVolume).toHaveValue("60");
  await expect(files.getByLabel("Current folder")).toHaveText("Samples / Hits");
  await files.getByRole("button", { name: "Parent folder" }).click();
  await expect(files.getByLabel("Current folder")).toHaveText("Samples");
});

test("opens a dropped folder without requesting direct folder access or upload", async ({ page, browserName }, testInfo) => {
  // Synthesizing a folder drop needs CDP Input.dispatchDragEvent (Chromium only).
  test.skip(browserName === "firefox", "CDP drag events are Chromium-only");
  const directory = testInfo.outputPath("Samples");
  const hits = join(directory, "Hits");
  await mkdir(hits, { recursive: true });
  await writeFile(join(hits, "kick.wav"), tone);
  await writeFile(join(hits, "notes.txt"), "Ignore this file");
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", { value: undefined });
  });
  await page.goto("/");
  const files = await openFiles(page);
  let pickerOpened = false;
  page.on("filechooser", () => { pickerOpened = true; });
  await expect(files.getByText("Drop a folder here")).toBeVisible();
  const box = (await files.getByText("Drop a folder here").boundingBox())!;
  const session = await page.context().newCDPSession(page);
  const data = { items: [], files: [directory], dragOperationsMask: 1 };
  try {
    for (const type of ["dragEnter", "dragOver", "drop"] as const) {
      await session.send("Input.dispatchDragEvent", { type, x: box.x + box.width / 2, y: box.y + box.height / 2, data });
    }
  } finally {
    await session.detach();
  }
  await files.getByRole("button", { name: "Hits", exact: true }).click();
  await expect(files.getByLabel("Current folder")).toHaveText("Samples / Hits");
  await expect(files.getByText("notes.txt")).toHaveCount(0);
  await expect(page.locator(".sound-thing")).toHaveCount(0);
  await files.getByRole("button", { name: "Preview kick.wav" }).click();
  await expect(files.getByRole("button", { name: "Stop preview kick.wav" })).toBeVisible();
  await files.getByRole("button", { name: "kick.wav", exact: true }).click();
  await expect(page.getByRole("article", { name: "kick.wav", exact: true })).toBeVisible();
  expect(pickerOpened).toBe(false);
  await files.getByRole("searchbox", { name: "Filter files" }).press("Escape");
  await expect(files).toBeHidden();
});

test("folder input supports parent navigation and explicit WAV download without direct write access", async ({ page }, testInfo) => {
  const directory = testInfo.outputPath("Samples");
  const hits = join(directory, "Hits");
  await mkdir(hits, { recursive: true });
  await writeFile(join(hits, "kick.wav"), tone);
  await writeFile(join(hits, "notes.txt"), "Ignore this file");
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", { value: undefined });
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined });
  });
  await page.goto("/");
  const files = await openFiles(page);
  const chooser = page.waitForEvent("filechooser");
  await files.getByRole("button", { name: "Choose folder…" }).click();
  await (await chooser).setFiles(directory);
  await files.getByRole("button", { name: "Hits", exact: true }).click();
  await expect(files.getByLabel("Current folder")).toHaveText("Samples / Hits");
  await expect(files.getByText("notes.txt")).toHaveCount(0);
  await expect(page.locator(".sound-thing")).toHaveCount(0);
  await files.getByRole("button", { name: "kick.wav", exact: true }).dragTo(page.locator(".canvas-wrap"), {
    targetPosition: { x: 260, y: 140 },
  });
  const card = page.getByRole("article", { name: "kick.wav", exact: true });
  await expect(card).toBeVisible();
  await page.getByRole("button", { name: "Fit View" }).click();
  await card.getByLabel("Drag selected audio", { exact: true }).dragTo(files.getByRole("searchbox", { name: "Filter files" }));
  const download = page.waitForEvent("download");
  await files.getByRole("button", { name: "Download", exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("kick-selection.wav");
  expect((await readFile(await file.path())).toString("ascii", 0, 4)).toBe("RIFF");
  await files.getByRole("button", { name: "Parent folder" }).click();
  await expect(files.getByLabel("Current folder")).toHaveText("Samples");
  const rootChooser = page.waitForEvent("filechooser");
  await files.getByRole("button", { name: "Parent folder" }).click();
  await (await rootChooser).setFiles(hits);
  await expect(files.getByLabel("Current folder")).toHaveText("Hits");
  const parentChooser = page.waitForEvent("filechooser");
  await files.getByRole("button", { name: "Parent folder" }).click();
  await (await parentChooser).setFiles(directory);
  await expect(files.getByLabel("Current folder")).toHaveText("Samples");
});
