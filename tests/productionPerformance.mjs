// Run against a freshly built production bundle. No test hooks or user profile.
import { chromium } from "@playwright/test";
import { preview } from "vite";
const server = await preview({ preview: { host: "127.0.0.1", port: 4189, strictPort: true, open: false } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("http://127.0.0.1:4189/?demo=1");
  await page.locator('[data-id="demo-arp"]').waitFor();
  await page.getByRole("button", { name: "Play all", exact: true }).click();
  await page.locator(".card-overview").getByText("Stop", { exact: true }).first().waitFor();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
  for (const mode of ["fit", "detail"]) {
    if (mode === "detail") {
      for (let i = 0; i < 3; i++) await page.locator(".react-flow__controls-zoomin").click();
    }
    await page.waitForTimeout(1500);
    const before = await metrics();
    const result = await page.evaluate(async () => {
      const frames = [];
      const start = performance.now();
      let previous = start;
      while (previous - start < 6000) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const now = performance.now();
        frames.push(now - previous);
        previous = now;
      }
      frames.sort((a,b) => a-b);
      return { fps: +(frames.length*1000/(previous-start)).toFixed(1),
        p95ms: Math.round(frames[Math.floor(frames.length*.95)]), worstMs: Math.round(frames.at(-1)),
        cards: document.querySelectorAll(".react-flow__node").length,
        overview: document.querySelectorAll(".card-overview").length, tier: document.documentElement.dataset.perfTier };
    });
    const after = await metrics();
    if (!result.cards || (mode === "detail" ? result.overview !== 0 : !result.overview)) {
      throw new Error("Unexpected canvas mode during " + mode);
    }
    console.log(mode, result, { scriptMs: Math.round(1000*(after.ScriptDuration-before.ScriptDuration)),
      styleMs: Math.round(1000*(after.RecalcStyleDuration-before.RecalcStyleDuration)) });
  }
  await page.getByRole("button", { name: "Stop all", exact: true }).click();
  if (errors.length) console.warn([...new Set(errors)]);
  if (errors.some(msg => !msg.startsWith("ResizeObserver"))) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
