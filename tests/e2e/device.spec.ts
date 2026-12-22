import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction, readyCanvas } from "../fixtures/canvasActions";

const rms = (page: Page) => page.evaluate(() => window.__soundthingTest!.rms());

async function routeTo(card: Locator, effectName: string) {
  const summary = card.locator("details.card-output summary[aria-label='Audio output']");
  await summary.press("Enter");
  const checkbox = card.getByRole("checkbox", { name: effectName, exact: true });
  if (!(await checkbox.isChecked())) await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await summary.press("Enter");
}

test("create device from patch, macro is audible, inside edit, duplicate, Files Devices, nesting", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "tone.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.getByRole("article", { name: "tone.wav", exact: true });
  await expect(card).toBeVisible();
  await page.getByRole("combobox", { name: "Add effects or modulation" }).selectOption("Filter");
  await expect(page.getByRole("article", { name: "Filter 1", exact: true })).toBeVisible();
  await routeTo(card, "Filter 1");
  // Loop + play so the macro change is audible/measurable.
  await card.getByLabel("Mode", { exact: true }).selectOption("loop");
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => rms(page), { timeout: 20_000 }).toBeGreaterThan(0.005);
  const openRms = await rms(page);

  // Select both cards and create the device.
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: "Create Device", exact: true }).click();
  const device = page.locator(".device-card");
  await expect(device).toBeVisible();
  await expect(device.getByText("2 cards inside")).toBeVisible();
  await expect(page.getByRole("article", { name: "tone.wav", exact: true })).toHaveCount(0);
  const brightness = device.getByRole("slider", { name: "Brightness", exact: true });
  await expect(brightness).toBeVisible();
  if (process.env.SCREENSHOT === "1") {
    await device.screenshot({ path: "../../your_files/soundthing-dream-synth-device.png" });
  }
  // Close the filter via the macro: RMS must drop audibly.
  await brightness.press("Home");
  await expect.poll(() => rms(page), { timeout: 10_000 }).toBeLessThan(openRms * 0.6);
  await brightness.press("End");
  await expect.poll(() => rms(page), { timeout: 10_000 }).toBeGreaterThan(openRms * 0.6);

  // Open inside: internal cards + macro panel, breadcrumb back.
  await device.getByRole("button", { name: /Edit inside Dream/ }).click();
  await expect(page.getByRole("article", { name: "tone.wav", exact: true })).toBeVisible();
  await expect(page.getByLabel(/macros$/)).toBeVisible();
  await expect(page.getByLabel("Add target to Brightness")).toBeVisible();
  // A target edit and its audible result are one history entry.
  const invert = page.getByRole("button", { name: "Invert Brightness target 1" });
  await invert.click();
  await expect.poll(() => rms(page)).toBeLessThan(openRms * .6);
  await page.keyboard.press("Control+z");
  await expect(invert).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => rms(page)).toBeGreaterThan(openRms * .6);
  await page.getByRole("navigation", { name: "Device path" })
    .getByRole("button", { name: "Canvas", exact: true }).click();
  await expect(device).toBeVisible();

  // Duplicate the device: independent copy with its own insides.
  await device.locator(".sound-thing-top").click();
  await page.keyboard.press("Control+d");
  await expect(page.locator(".device-card")).toHaveCount(2);
  // The copy carries its own insides, not an empty shell.
  await expect(page.locator(".device-card").getByText("2 cards inside")).toHaveCount(2);

  // Save one to Files → Devices and insert a copy.
  await page.locator(".device-card").first().locator(".sound-thing-top").click();
  await page.getByRole("button", { name: "Files", exact: true }).click();
  const files = page.getByRole("complementary", { name: "Files", exact: true });
  await expect(files.getByRole("region", { name: "Devices", exact: true })).toBeVisible();
  await files.getByRole("button", { name: "Save device", exact: true }).click();
  await expect(files.getByRole("list", { name: "Saved devices" })).toBeVisible();
  await files.locator(".files-devices-list .files-entry").first().click();
  await files.getByRole("button", { name: "Close files", exact: true }).click();
  await page.getByRole("button", { name: "Fit View", exact: true }).click();
  await expect(page.locator(".device-card")).toHaveCount(3);

  // Nest: select all three devices, create a device containing them.
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: "Create Device", exact: true }).click();
  await expect(page.locator(".device-card")).toHaveCount(1);
  await expect(page.locator(".device-card").getByText("3 cards inside")).toBeVisible();
  await page.locator(".device-card").getByRole("button", { name: /Edit inside Dream/ }).click();
  await expect(page.locator(".device-card")).toHaveCount(3);
});

test("group inside a device, print live audio and reopen the custom panel", async ({ page }) => {
  test.setTimeout(100_000);
  await page.goto("/");
  await readyCanvas(page);
  await dropAudio(page, { name: "bell.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 1 }] })) });
  const sound = page.getByRole("article", { name: "bell.wav", exact: true });
  await sound.getByLabel("Mode", { exact: true }).selectOption("loop");
  await sound.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => rms(page), { timeout: 15_000 }).toBeGreaterThan(.001);
  const device = page.locator(".device-card");
  const group = async () => {
    // Blur first: Ctrl+A is (correctly) ignored while focus sits in a
    // select/input, which is where the macro-panel edits leave it;
    // under CI load the preceding header click may not move focus.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Control+a");
    await page.getByRole("button", { name: "Create Device", exact: true }).click();
    await expect(device).toHaveCount(1, { timeout: 15_000 });
  };
  const inside = () => device.getByRole("button", { name: /Edit inside Dream/ }).click();
  await group();
  await inside();
  const controls = page.locator(".device-macro-panel select[aria-label^='Control for']");
  await controls.nth(0).selectOption("Switch");
  await controls.nth(1).selectOption("Pad");
  await controls.nth(2).selectOption("Display");
  await page.locator(".device-macro-panel select[aria-label^='Position of']").first().selectOption("3");
  // No header click here: inside a device the sound header can sit
  // under the macro panel / off-viewport on a loaded CI runner, and
  // the click hung the whole test (CI #467). group() blurs focus and
  // Ctrl+A selects everything regardless of the prior selection.
  await group();
  await page.getByRole("navigation", { name: "Device path" }).getByRole("button", { name: "Canvas", exact: true }).click();
  await expect(device.getByRole("switch")).toBeVisible({ timeout: 15_000 });
  await device.click({ button: "right", position: { x: 70, y: 18 } });
  await page.getByRole("button", { name: "Print to Sound", exact: true }).click();
  await expect(page.getByRole("article", { name: /Dream bell print.wav/ })).toBeVisible({ timeout: 30000 });
  const saved = page.waitForEvent("download", { timeout: 30000 });
  await projectAction(page, "Save");
  const path = await (await saved).path();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await expect(device).toHaveCount(0, { timeout: 15_000 });
  const picker = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  page.once("dialog", dialog => dialog.accept());
  await (await picker).setFiles(path!);
  await expect(device.locator(".device-macro").last().getByRole("switch")).toBeVisible({ timeout: 20_000 });
  await expect(device.locator(".device-pad")).toBeVisible({ timeout: 15_000 });
  await expect(device.locator(".device-macro > output")).toHaveCount(1);
  const toggle = device.getByRole("switch");
  const initial = await toggle.getAttribute("aria-checked");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", initial === "true" ? "false" : "true");
  await inside();
  await expect(device).toHaveCount(1);
  await inside();
  await expect(sound).toBeVisible();
});
