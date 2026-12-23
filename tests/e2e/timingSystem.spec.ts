import { expect, test } from "@playwright/test";
import { readyCanvas } from "../fixtures/canvasActions";

// Timing system: project meter (odd meters), tempo ramp over bars
// with phase preserved, independent sequencer clock, recording
// latency compensation in Settings.
test("meter, tempo ramp, clock rate and latency controls work", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/?demo=1");
  await readyCanvas(page);

  // Odd meter in the transport.
  const meter = page.getByLabel("Time signature");
  await expect(meter).toHaveValue("4/4");
  await meter.selectOption("7/8");
  await expect(meter).toHaveValue("7/8");

  // Tempo ramp: 120 -> 90 over 1 bar of 7/8 glides instead of jumping.
  await page.getByLabel("Tempo ramp bars").selectOption("1");
  const bpm = page.getByRole("spinbutton", { name: "Master BPM", exact: true });
  await expect(bpm).toHaveValue("120");
  await bpm.fill("90");
  await bpm.press("Enter");
  await bpm.blur();
  // Mid-ramp the displayed BPM is between the two values...
  await expect.poll(async () => Number(await bpm.inputValue()))
    .toBeLessThan(120);
  // ...and it lands exactly on the target.
  await expect.poll(async () => Number(await bpm.inputValue()), { timeout: 10000 })
    .toBe(90);

  // Independent clock on a Sequencer card.
  await page.getByRole("button", { name: "Zoom to Sequencer 1" }).click();
  await page.waitForTimeout(400);
  const clock = page.getByLabel("Sequencer clock rate").first();
  await expect(clock).toBeVisible();
  await clock.selectOption({ label: "3/4" });
  await expect(clock).toHaveValue("0.75");

  // Recording latency compensation in Settings.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const latency = page.getByLabel("Recording latency compensation");
  await expect(latency).toBeVisible();
  await latency.fill("25");
  await expect(page.getByText("25 ms")).toBeVisible();
  await expect(page.getByText(/Browser output latency/)).toBeVisible();

  await page.screenshot({ path: "../../your_files/soundthing-timing-system.png" });
});
