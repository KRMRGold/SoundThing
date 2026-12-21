import { expect, test, type FileChooser, type Page } from "@playwright/test";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction, readyCanvas } from "../fixtures/canvasActions";

const goldenProject = fileURLToPath(new URL("../fixtures/baseline-0.3.0.soundthing", import.meta.url));

async function chooseProjectFile(page: Page, file: Parameters<FileChooser["setFiles"]>[0]) {
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await chooser).setFiles(file);
}

async function expectTone(page: Page, frequency: number, timeout = 5000) {
  await expect.poll(async () => {
    const reading = await page.evaluate(() => {
      const hooks = window.__soundthingTest!;
      return { frequency: hooks.dominantFrequency(), rms: hooks.rms() };
    });
    return reading.rms > 0.01 && Math.abs(reading.frequency - frequency) < 12;
  }, { timeout, intervals: [50, 75, 100], message: `Expected ${frequency} Hz on the master output` }).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => Boolean(window.__soundthingTest))).toBe(true);
});

test("Save project as names a downloadable copy when the browser has no file picker", async ({ page }) => {
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const project = page.getByRole("region", { name: "Project", exact: true });
  await project.getByRole("button", { name: "Save As", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Save As", exact: true });
  const name = dialog.getByRole("textbox", { name: "File name" });
  const download = dialog.getByRole("button", { name: "Download copy" });
  await expect(name).toBeFocused();
  await name.fill("   ");
  await expect(download).toBeDisabled();
  await name.fill("Loop study.soundthing");
  const pending = page.waitForEvent("download");
  await download.click();
  const copy = await pending;
  expect(copy.suggestedFilename()).toBe("Loop study.soundthing");
  const archive = unzipSync(await readFile(await copy.path()));
  expect(JSON.parse(strFromU8(archive["manifest.json"])).soundThings).toHaveLength(1);
  await expect(project).toContainText("Loop study.soundthing");
  await page.reload();
  await readyCanvas(page);
  await page.keyboard.press("Control+Shift+s");
  await expect(name).toHaveValue("Loop study-copy");
  await name.fill("Discard this name");
  await name.press("Escape");
  await expect(dialog).toBeHidden();
  const repeat = page.waitForEvent("download");
  await page.keyboard.press("Control+s");
  expect((await repeat).suggestedFilename()).toBe("Loop study.soundthing");
});

test("saves back to the current project, including after reload, and keeps copies separate", async ({ page }) => {
  // Substitute the native dialog and permission prompt. The file handles, writes and IndexedDB are real.
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: async () => {
      sessionStorage.setItem("project-save-picks", String(Number(sessionStorage.getItem("project-save-picks")) + 1));
      const name = sessionStorage.getItem("project-save-name");
      if (name === "cancel") throw new DOMException("Picker closed", "AbortError");
      return (await navigator.storage.getDirectory()).getFileHandle(name ?? "song.soundthing", { create: true });
    } });
    Object.defineProperty(window, "showOpenFilePicker", { value: async () => [
      await (await navigator.storage.getDirectory()).getFileHandle("song.soundthing"),
    ] });
    Object.defineProperty(FileSystemFileHandle.prototype, "requestPermission", { value: async () =>
      sessionStorage.getItem("project-deny-write") ? "denied" : "granted",
    });
  });
  await page.reload();
  const addCard = page.getByRole("button", { name: "Sound", exact: true });
  const status = page.locator(".status-toast");
  const settings = page.getByRole("button", { name: "Settings", exact: true });
  const saveAs = page.getByRole("button", { name: "Save As", exact: true });
  const fileCount = async (name: string) => {
    const bytes = await page.evaluate(async (name) => {
      const handle = await (await navigator.storage.getDirectory()).getFileHandle(name);
      return Array.from(new Uint8Array(await (await handle.getFile()).arrayBuffer()));
    }, name);
    const archive = unzipSync(Uint8Array.from(bytes));
    return JSON.parse(strFromU8(archive["manifest.json"])).soundThings.length;
  };

  await addCard.click();
  await projectAction(page, "Save");
  await expect(status).toHaveText("Saved song.soundthing.");
  expect(await fileCount("song.soundthing")).toBe(1);

  await addCard.click();
  await page.evaluate(() => sessionStorage.setItem("project-deny-write", "true"));
  await projectAction(page, "Save");
  await expect(status).toContainText("Allow write access to song.soundthing");
  expect(await fileCount("song.soundthing")).toBe(1);
  await page.evaluate(() => sessionStorage.removeItem("project-deny-write"));
  await page.keyboard.press("Control+s");
  await expect(status).toHaveText("Saved song.soundthing.");
  expect(await fileCount("song.soundthing")).toBe(2);

  await page.reload();
  await addCard.click();
  await projectAction(page, "Save");
  await expect(status).toHaveText("Saved song.soundthing.");
  expect(await fileCount("song.soundthing")).toBe(3);
  expect(await page.evaluate(() => sessionStorage.getItem("project-save-picks"))).toBe("1");

  await settings.click();
  await page.evaluate(() => sessionStorage.setItem("project-save-name", "cancel"));
  await saveAs.click();
  await expect(status).toHaveText("Save canceled.");
  await expect(page.getByRole("region", { name: "Project", exact: true })).toContainText("song.soundthing");

  await page.evaluate(() => sessionStorage.setItem("project-save-name", "copy.soundthing"));
  await saveAs.click();
  await expect(status).toHaveText("Saved copy.soundthing.");
  await page.getByRole("button", { name: "Close settings", exact: true }).click();
  await projectAction(page, "Open project");
  await expect(status).toContainText("Opened song.soundthing");
  await addCard.click();
  await projectAction(page, "Save");
  await expect(status).toHaveText("Saved song.soundthing.");
  expect(await fileCount("song.soundthing")).toBe(4);
  expect(await fileCount("copy.soundthing")).toBe(3);

  await projectAction(page, "Restore previous workspace");
  await expect(status).toHaveText("Restored the previous workspace.");
  await addCard.click();
  await projectAction(page, "Save");
  await expect(status).toHaveText("Saved copy.soundthing.");
  expect(await fileCount("copy.soundthing")).toBe(4);
});

test("the master analyser detects each generated tone and the source stops", async ({ page }) => {
  const frequencies = [440, 880, 1320];
  const wav = makeToneWav({ segments: frequencies.map((freq) => ({ freq, seconds: 1.4 })) });
  await dropAudio(page, { name: "three-tones.wav", mimeType: "audio/wav", buffer: Buffer.from(wav) });
  const card = page.locator(".sound-thing");

  await card.getByRole("button", { name: "Play", exact: true }).click();
  for (const frequency of frequencies) await expectTone(page, frequency, 2500);
  await expect(card.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);
});

test("renders a signal offline through the test hook", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const rendered = await window.__soundthingTest!.renderOffline((context) => {
      const oscillator = context.createOscillator();
      oscillator.frequency.value = 440;
      oscillator.connect(context.rawContext.destination);
      oscillator.start(0.02);
      oscillator.stop(0.08);
    }, 0.1, 1, 24_000);
    const samples = rendered.getChannelData(0);
    const result = {
      length: samples.length,
      silentBeforeStart: samples.subarray(0, 480).every((sample) => sample === 0),
      hasSignal: samples.subarray(480, 1920).some((sample) => Math.abs(sample) > 0.5),
      silentAfterStop: samples.subarray(1920).every((sample) => sample === 0),
    };
    rendered.dispose();
    return result;
  });
  expect(result).toEqual({ length: 2400, silentBeforeStart: true, hasSignal: true, silentAfterStop: true });
});

test("opens a project saved by 0.3.0 with legacy settings and a full sample region", async ({ page }) => {
  await chooseProjectFile(page, goldenProject);
  await expect(page.getByText(/2 sound thing\(s\) and 1 audio source\(s\)/)).toBeVisible();
  const original = page.locator(".sound-thing").first();
  const duplicate = page.locator(".sound-thing").last();
  await expect(original.getByRole("slider", { name: "Start" })).toHaveValue("0");
  await expect(original.getByRole("slider", { name: "End" })).toHaveValue("2");
  await expect(original.getByRole("slider", { name: "BPM" })).toHaveValue("150");
  await expect(original.getByRole("slider", { name: "Level" })).toHaveValue("-9");
  await expect(original.getByRole("combobox", { name: "Mode" })).toHaveValue("loop");
  await expect(duplicate.getByRole("slider", { name: "BPM" })).toHaveValue("120");
  await expect(duplicate.getByRole("combobox", { name: "Mode" })).toHaveValue("one-shot");
  await duplicate.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expectTone(page, 440);
});

test("keeps imported sources playable after the original moves and reopens a portable workspace", async ({ page, browser }, testInfo) => {
  test.setTimeout(60_000); // long save/reopen flow; 30s default flakes under parallel load
  await mkdir(testInfo.outputDir, { recursive: true });
  const originalPath = testInfo.outputPath("managed.wav");
  const wav = makeToneWav({ segments: [{ freq: 440, seconds: 2 }] });
  await writeFile(originalPath, wav);
  await page.getByRole("button", { name: "Files", exact: true }).click();
  const files = page.getByRole("complementary", { name: "Files", exact: true });
  await page.evaluate(async (bytes) => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle("managed-samples", { create: true });
    const handle = await folder.getFileHandle("managed.wav", { create: true });
    const writer = await handle.createWritable();
    await writer.write(Uint8Array.from(bytes)); await writer.close();
    Object.defineProperty(window, "showDirectoryPicker", { value: async () => folder });
  }, [...wav]);
  await files.getByRole("button", { name: "Choose folder…" }).click();
  await files.getByRole("button", { name: "managed.wav", exact: true }).click();
  await files.getByRole("button", { name: "Close files", exact: true }).click();
  await expect(page.getByRole("article", { name: "managed.wav", exact: true })).toBeVisible();
  await rename(originalPath, testInfo.outputPath("moved.wav"));
  await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle("managed-samples");
    await folder.removeEntry("managed.wav");
  });

  const cards = page.locator(".sound-thing");
  const first = cards.nth(0);
  const second = cards.nth(1);
  const third = cards.nth(2);
  await first.getByTitle("Create another sound thing").click();
  const different = makeToneWav({ segments: [{ freq: 660, seconds: 2 }] });
  const transfer = await page.evaluateHandle((encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], "dropped.wav", { type: "audio/wav" }));
    return data;
  }, Buffer.from(different).toString("base64"));
  await page.locator(".canvas-wrap").dispatchEvent("drop", { dataTransfer: transfer, clientX: 200, clientY: 220 });
  await transfer.dispose();
  await expect(cards).toHaveCount(3);
  await expect(third.getByText("dropped.wav", { exact: true })).toBeVisible();

  for (const card of [first, second, third]) await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await second.getByRole("slider", { name: "BPM" }).press("End");
  await second.getByRole("slider", { name: "Level" }).press("Home");
  await expect(first.getByRole("slider", { name: "BPM" })).toHaveValue("120");
  await expect(first.getByRole("slider", { name: "Level" })).toHaveValue("-6");

  await first.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expectTone(page, 440);
  await first.getByRole("button", { name: "Pause" }).press("Enter");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().paused.length)).toBe(1);
  await first.getByRole("button", { name: "Resume" }).press("Enter");
  await expectTone(page, 440);
  for (const card of [second, third]) await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().playing.length)).toBe(3);
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().sources.length)).toBe(2);
  for (const card of [first, second, third]) await card.getByRole("button", { name: "Stop" }).press("Enter");
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.rms())).toBeLessThan(0.001);

  const downloadPromise = page.waitForEvent("download");
  await projectAction(page, "Save");
  const project = testInfo.outputPath("portable.soundthing");
  await (await downloadPromise).saveAs(project);
  const positions = await page.locator(".react-flow__node").evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).style.transform));
  await page.reload();
  await expect(page.locator(".sound-thing")).toHaveCount(3);
  await expect(second.getByRole("slider", { name: "BPM" })).toHaveValue("240");
  await expect(second.getByRole("slider", { name: "Level" })).toHaveValue("-30");
  await expect.poll(() => page.locator(".react-flow__node").evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).style.transform))).toEqual(positions);

  const separateContext = await browser.newContext();
  try {
    const otherPage = await separateContext.newPage();
    await otherPage.goto(page.url());
    await expect(otherPage.locator(".sound-thing")).toHaveCount(0);
    await chooseProjectFile(otherPage, project);
    await expect(otherPage.getByText(/3 sound thing\(s\) and 2 audio source\(s\)/)).toBeVisible();
    const restored = otherPage.locator(".sound-thing");
    await expect(restored.nth(1).getByRole("slider", { name: "BPM" })).toHaveValue("240");
    await restored.last().getByRole("button", { name: "Play", exact: true }).press("Enter");
    await expectTone(otherPage, 660);
  } finally {
    await separateContext.close();
  }
});

test("duplicate with settings keeps sound settings and starts stopped", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "copy.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "copy.wav", exact: true });
  await card.getByRole("slider", { name: "Level", exact: true }).fill("-12");
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await card.getByRole("button", { name: "Duplicate with settings", exact: true }).click();
  const cards = page.getByRole("article", { name: "copy.wav", exact: true });
  await expect(cards).toHaveCount(2);
  await expect(cards.last().getByRole("slider", { name: "Level", exact: true })).toHaveValue("-12");
  await expect(cards.last().getByRole("combobox", { name: "Mode" })).toHaveValue("loop");
  await expect(cards.last().getByRole("button", { name: "Play", exact: true })).toBeVisible();
});


test("knob bookmarks recall saved values and survive reset and duplication", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "bookmarked.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "bookmarked.wav", exact: true });
  const level = card.getByRole("slider", { name: "Level", exact: true });
  await level.fill("-12");
  await level.press("Alt+b");
  await level.fill("-3");
  await level.press("Alt+b");
  await level.press("0");
  await card.getByRole("button", { name: "Recall Level bookmark 1", exact: true }).click();
  await expect(level).toHaveValue("-12");
  await card.getByRole("button", { name: "Duplicate with settings", exact: true }).click();
  const cards = page.getByRole("article", { name: "bookmarked.wav", exact: true });
  await expect(cards).toHaveCount(2);
  await expect(cards.last().getByRole("slider", { name: "Level", exact: true })).toHaveValue("-12");
  await expect(cards.last().getByRole("button", { name: "Recall Level bookmark 2", exact: true })).toHaveCount(1);
});


test("SoundThing branding and Settings close button match the canvas controls", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("SoundThing");
  await expect(page.locator(".canvas-watermark strong")).toHaveText("SoundThing");
  await expect(page.locator(".brand strong")).toHaveCount(0);
  const { version } = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
  await expect(page.locator(".canvas-watermark small")).toHaveText(version);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const close = page.getByRole("button", { name: "Close settings", exact: true });
  await expect(close).toHaveClass("icon-button delete-card");
  await page.locator('.settings-segmented [data-background="grid"]').click();
  await expect(page.locator(".react-flow__background")).toHaveCount(1);
  await page.locator('.settings-segmented [data-background="none"]').click();
  await expect(page.locator(".react-flow__background")).toHaveCount(0);
  await close.click();
  await page.reload();
  await expect(page.locator(".react-flow__background")).toHaveCount(0);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator('.settings-segmented [data-background="dots"]').click();
  await expect(page.locator(".react-flow__background")).toHaveCount(1);
  await close.click();
  await expect(close).toHaveCount(0);
});
