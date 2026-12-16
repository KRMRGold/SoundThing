import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: Boolean(process.env.CI),
  // Audio-timing tests flake under parallel load on small CI runners;
  // a retry distinguishes a flake from a real failure.
  retries: process.env.CI ? 2 : 0,
  globalSetup: "./tests/e2e/server.ts",
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1440, height: 1000 },
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
      // Use the portable file-input/download path. Native picker scenarios install a test picker with real file handles.
      args: ["--disable-blink-features=FileSystemAccessLocal"],
    },
    trace: "retain-on-failure",
  },
});
