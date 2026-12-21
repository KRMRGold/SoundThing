import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// Cross-browser UI normalization: run in Chromium (Brave's engine) and
// Firefox (`npx playwright test tests/e2e/browserUi.spec.ts --browser=firefox`).
test("Files divider is a line, number fields hide native arrows, scrollbars match", async ({ page }) => {
  await page.goto("/?demo=1");
  await readyCanvas(page);

  await page.getByRole("button", { name: "Files", exact: true }).click();
  const files = page.getByRole("complementary", { name: "Files", exact: true });
  const separator = files.getByRole("separator", { name: "Folder sounds" });
  await expect(separator).toBeVisible();
  await expect(separator).toHaveText("");
  await expect(separator).toHaveCSS("height", "1px");
  await expect(files).not.toContainText("---");

  // Every number field (master BPM here; Chain/Euclid already did this)
  // hides the native increment arrows that crowd values in Firefox, while
  // keyboard stepping still works.
  const master = page.getByRole("spinbutton", { name: "Master BPM", exact: true });
  await expect(master).toHaveCSS("appearance", "textfield");
  const before = Number(await master.inputValue());
  await master.focus();
  await master.press("ArrowUp");
  await master.press("Enter");
  await expect(master).toHaveValue(String(Math.round((before + 0.01) * 100) / 100));

  // Thin muted scrollbar in both engines (standard props in Firefox,
  // ::-webkit-scrollbar in Chromium/Safari).
  const bar = await files.evaluate((el) => {
    const computed = getComputedStyle(el);
    return { width: computed.scrollbarWidth, color: computed.scrollbarColor };
  });
  // Headless Firefox uses overlay scrollbars and computes "none";
  // desktop Firefox/Chromium compute "thin".
  expect(["thin", "none"]).toContain(bar.width);
  expect(bar.color).not.toBe("");
});
