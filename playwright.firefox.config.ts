import { defineConfig } from "@playwright/test";

// Firefox run of the same e2e suite: npm run test:firefox
//
// Headless Firefox on Linux needs a real audio sink or AudioContext
// stays suspended forever (resume() never settles) and every audible
// test fails silent. With no sound card, give it PulseAudio's null
// sink first:
//   pulseaudio --start --exit-idle-time=-1
//   pactl load-module module-null-sink sink_name=null_out
//   pactl set-default-sink null_out
// (On a desktop with speakers/headphones this is not needed.)
export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  globalSetup: "./tests/e2e/server.ts",
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1440, height: 1000 },
    browserName: "firefox",
    launchOptions: {
      firefoxUserPrefs: {
        // Allow audio without a gesture and provide fake mic devices,
        // matching what the Chromium run gets from its headless sink.
        "media.autoplay.default": 0,
        "media.autoplay.blocking_policy": 0,
        "media.navigator.streams.fake": true,
        "media.navigator.permission.disabled": true,
      },
    },
    trace: "retain-on-failure",
  },
});
