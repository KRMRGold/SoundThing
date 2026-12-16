import { expect, test } from "@playwright/test";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

test("the production build contains no audio test hooks", async () => {
  const files = await readdir("dist", { recursive: true });
  const scripts = files.filter((file) => file.endsWith(".js"));
  expect(scripts.length, "Build the app before running the browser suite").toBeGreaterThan(0);
  for (const script of scripts) {
    expect(await readFile(join("dist", script), "utf8")).not.toContain("__soundthingTest");
  }
});
