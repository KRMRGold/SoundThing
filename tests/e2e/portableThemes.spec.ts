import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, readyCanvas, showSettings } from "../fixtures/canvasActions";

const sunset = JSON.stringify({
  format: "soundthing-theme", version: 1, name: "Sunset",
  colors: { canvas: "#123456", surface: "#234567", accent: "#ff8855", background: "grid" },
});
const canvasColor = (page: Page) => page.evaluate(() =>
  document.documentElement.style.getPropertyValue("--design-canvas").trim());

async function importTheme(page: Page, name: string, body: string) {
  await page.getByLabel("Import theme file").setInputFiles({
    name, mimeType: "application/json", buffer: Buffer.from(body),
  });
}

test("portable themes: JSON import/export, embedded snapshot offered on open, preserved on re-save", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await showSettings(page);
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  await expect(settings.getByRole("button", { name: "Export theme JSON" })).toBeVisible();
  await expect(settings.getByLabel("Include theme in saved projects")).toBeChecked();

  // Import applies the theme and adds it to My themes.
  await importTheme(page, "sunset.soundthing-theme.json", sunset);
  await expect(settings.getByText("Imported “Sunset” into My themes.")).toBeVisible();
  await expect.poll(() => canvasColor(page)).toBe("#123456");

  // A duplicate name lands as "Sunset 2", never overwriting.
  await importTheme(page, "sunset.soundthing-theme.json", sunset);
  await expect(settings.getByText(/Imported as “Sunset 2”/)).toBeVisible();

  // Malformed files are rejected and the library is retained.
  await importTheme(page, "broken.json", "{\"format\":\"nope\"}");
  await expect(settings.getByText("This is not a SoundThing theme file.")).toBeVisible();
  const themeOptions = await settings.getByLabel("Active theme").locator("option").allTextContents();
  expect(themeOptions).toContain("Sunset");
  expect(themeOptions).toContain("Sunset 2");

  // Export downloads the active theme as standalone JSON.
  const exported = page.waitForEvent("download");
  await settings.getByRole("button", { name: "Export theme JSON" }).click();
  const exportPath = await (await exported).path();
  const exportedTheme = JSON.parse(await readFile(exportPath!, "utf8"));
  expect(exportedTheme).toMatchObject({ format: "soundthing-theme", version: 1, name: "Sunset 2" });
  expect(exportedTheme.colors.canvas).toBe("#123456");

  if (process.env.SCREENSHOT === "1") {
    await settings.getByRole("region", { name: "Theme" }).screenshot({ path: "../../your_files/soundthing-portable-themes.png" });
  }

  // Save a project: the current theme snapshot is embedded.
  await settings.getByRole("button", { name: "Close settings" }).click();
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 1 }] })) });
  await expect(page.getByRole("article", { name: "tone.wav", exact: true })).toBeVisible();
  await showSettings(page);
  await settings.getByRole("region", { name: "Project" }).getByRole("button", { name: "Save As", exact: true }).click();
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download copy" }).click();
  const savedPath = await (await saved).path();
  const savedBytes = await readFile(savedPath!);
  const manifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(savedBytes))["manifest.json"]));
  expect(manifest.theme).toMatchObject({ format: "soundthing-theme", version: 1, name: "Sunset 2" });
  expect(manifest.theme.colors.canvas).toBe("#123456");

  // Back to Original, then open the project: its theme is offered, not forced.
  await settings.getByLabel("Active theme").selectOption("original");
  await expect.poll(() => canvasColor(page)).not.toBe("#123456");
  const chooser = page.waitForEvent("filechooser");
  await settings.getByRole("region", { name: "Project" }).getByRole("button", { name: "Open project", exact: true }).click();
  await (await chooser).setFiles({ name: "themed.soundthing", mimeType: "application/zip", buffer: savedBytes });
  const offer = page.getByRole("group", { name: "Project theme" });
  await expect(offer).toContainText("Sunset 2");
  if (process.env.SCREENSHOT === "1") {
    await page.screenshot({ path: "../../your_files/soundthing-project-theme-offer.png" });
  }
  await offer.getByRole("button", { name: "Keep mine" }).click();
  await expect(offer).toHaveCount(0);
  expect(await canvasColor(page)).not.toBe("#123456");

  // Re-saving after Keep mine preserves the embedded snapshot.
  await showSettings(page);
  const resaved = page.waitForEvent("download");
  await settings.getByRole("region", { name: "Project" }).getByRole("button", { name: "Save", exact: true }).click();
  const resavedPath = await (await resaved).path();
  const resavedManifest = JSON.parse(strFromU8(unzipSync(new Uint8Array(await readFile(resavedPath!)))["manifest.json"]));
  expect(resavedManifest.theme.name).toBe("Sunset 2");
  expect(resavedManifest.theme.colors.canvas).toBe("#123456");

  // Opening again and choosing Use applies the carried theme.
  const chooser2 = page.waitForEvent("filechooser");
  await settings.getByRole("region", { name: "Project" }).getByRole("button", { name: "Open project", exact: true }).click();
  await (await chooser2).setFiles({ name: "themed.soundthing", mimeType: "application/zip", buffer: savedBytes });
  await offer.getByRole("button", { name: "Use for this project" }).click();
  await expect.poll(() => canvasColor(page)).toBe("#123456");
});
