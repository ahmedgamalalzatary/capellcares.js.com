import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const APP_PORT = 3005;
const STUB_API_PORT = 4100;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"]],
  // Keep traces/screenshots out of the repository; they are diagnostics, not deliverables.
  outputDir: join(tmpdir(), "capella-storefront-e2e"),
  use: {
    baseURL: `http://127.0.0.1:${APP_PORT}`,
    channel: "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure"
  },
  webServer: [
    {
      command: "node e2e/fixtures/api-server.mjs",
      url: `http://127.0.0.1:${STUB_API_PORT}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: { PORT: String(STUB_API_PORT) }
    },
    {
      command: `pnpm exec next dev --webpack -p ${APP_PORT}`,
      url: `http://127.0.0.1:${APP_PORT}/en/about`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        // Next refuses to run dev under a production NODE_ENV, and the shell may leak it.
        NODE_ENV: "development",
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${STUB_API_PORT}`,
        NEXT_TELEMETRY_DISABLED: "1"
      }
    }
  ]
});
