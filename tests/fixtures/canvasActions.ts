import type { Page } from "@playwright/test";

type AudioFile = { name: string; mimeType: string; buffer: Uint8Array };
type ProjectAction = "Open project" | "Save project" | "Restore previous workspace";

export function readyCanvas(page: Page) {
  return page.locator(".react-flow:not([inert])").waitFor();
}

export async function dropAudio(page: Page, files: AudioFile | AudioFile[]) {
  await readyCanvas(page);
  const payloads = (Array.isArray(files) ? files : [files]).map(({ name, mimeType, buffer }) => ({
    name, mimeType, data: Buffer.from(buffer).toString("base64"),
  }));
  await page.locator(".canvas-wrap").evaluate((canvas, items) => {
    const dataTransfer = new DataTransfer();
    for (const { name, mimeType, data } of items) {
      const bytes = Uint8Array.from(atob(data), (value) => value.charCodeAt(0));
      dataTransfer.items.add(new File([bytes], name, { type: mimeType }));
    }
    canvas.dispatchEvent(new DragEvent("drop", {
      bubbles: true, cancelable: true, dataTransfer,
      clientX: window.innerWidth / 2, clientY: window.innerHeight / 2,
    }));
  }, payloads);
}

export async function showSettings(page: Page) {
  const trigger = page.getByRole("button", { name: "Settings", exact: true });
  if (await trigger.getAttribute("aria-expanded") !== "true") await trigger.click();
}

export async function projectAction(page: Page, name: ProjectAction) {
  const settings = page.getByRole("complementary", { name: "Settings", exact: true });
  const wasOpen = await settings.isVisible();
  await showSettings(page);
  await settings.getByRole("region", { name: "Project", exact: true })
    .getByRole("button", { name, exact: true }).click();
  if (name === "Save project" && !wasOpen) {
    await settings.getByRole("button", { name: "Close settings", exact: true }).click();
  }
}
