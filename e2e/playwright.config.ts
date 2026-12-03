import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";

/** Written by the test from the participant's QR before the field page opens the camera. */
export const QR_CAMERA_FILE = resolve(import.meta.dirname, ".cache", "qr-camera.y4m");

/**
 * J5 (#593). One flow against a real server: backend on the `local` profile (dev login + seed),
 * the production frontend bundle served by `vite preview` (which proxies /api to the backend).
 * Trace is off on the first run. A failed test runs once more with trace on, so CI keeps a trace
 * and screenshots only when something broke.
 */
export default defineConfig({
  testDir: "./tests",
  timeout: 5 * 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }], ["github"]] : [["list"]],
  use: {
    baseURL: process.env.SCENE_E2E_BASE_URL ?? "http://localhost:4173",
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    // The participant pages register a service worker in the production bundle. Each phone is a
    // fresh context, and blocking it keeps every request on the network the test is watching.
    serviceWorkers: "block",
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        `--use-file-for-fake-video-capture=${QR_CAMERA_FILE}`,
      ],
    },
  },
});
