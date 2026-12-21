import { expect, test } from "@playwright/test";
import { projectAction, readyCanvas } from "../fixtures/canvasActions";

// Idea 2: first take sets tempo. A fake mic pulses at 90 BPM; a free
// manual take on an empty transport offers the inferred tempo, audition
// clicks without changing master, and Set applies it.
test("first free take offers inferred tempo, audition and set master", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const context = new AudioContext();
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        await context.resume();
        const feed = context.createMediaStreamDestination();
        const oscillator = context.createOscillator();
        oscillator.frequency.value = 160;
        const level = context.createGain();
        level.gain.value = 0;
        oscillator.connect(level).connect(feed);
        oscillator.start();
        const pulse = () => {
          const now = context.currentTime;
          level.gain.cancelScheduledValues(now);
          level.gain.setValueAtTime(0.85, now);
          level.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        };
        pulse();
        window.setInterval(pulse, 667); // 90 BPM
        return feed.stream;
      },
    });
  });
  await page.goto("/");
  await readyCanvas(page);
  page.once("dialog", (dialog) => dialog.accept());
  await projectAction(page, "New");
  await expect(page.getByRole("article")).toHaveCount(0);

  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const blank = page.getByRole("article", { name: "Blank sound", exact: true });
  await blank.getByRole("button", { name: "Record", exact: true }).click();
  await blank.getByLabel("Loop input").selectOption("mic");
  await blank.getByRole("button", { name: "Start loop recording", exact: true }).click();
  await expect(blank.getByText("Recording loop…", { exact: true })).toBeVisible();
  await page.waitForTimeout(5_333); // eight beats at 90 BPM
  await blank.getByRole("button", { name: "Stop and loop", exact: true }).click();

  const loop = page.getByRole("article", { name: "Recorded loop.wav", exact: true });
  await expect(loop.getByRole("button", { name: "Pause", exact: true })).toBeVisible();

  const offer = page.getByRole("group", { name: "First take tempo" });
  await expect(offer).toBeVisible();
  const text = await offer.innerText();
  const inferred = Number(/≈\s*([\d.]+)\s*BPM/.exec(text)?.[1]);
  expect(inferred).toBeGreaterThan(78);
  expect(inferred).toBeLessThan(104);

  // Master is untouched until a reading is accepted.
  const master = page.getByRole("spinbutton", { name: "Master BPM" });
  await expect(master).toHaveValue("120");

  // Audition the 1x reading: clicks only, master still 120, take playing.
  await offer.getByRole("button", { name: `Audition ${inferred} BPM` }).click();
  await expect(offer.getByRole("button", { name: `Audition ${inferred} BPM` }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(master).toHaveValue("120");
  await expect(loop.getByRole("button", { name: "Pause", exact: true })).toBeVisible();

  await offer.getByRole("button", { name: `Set master ${inferred} BPM` }).click();
  await expect(offer).toHaveCount(0);
  await expect(master).toHaveValue(String(inferred));
  await expect(loop.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
});
