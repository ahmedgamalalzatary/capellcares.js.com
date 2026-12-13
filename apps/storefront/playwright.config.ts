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
      // Dev mode did not hydrate client components in this workspace (Next 16 webpack dev), so the pilot
      // builds and serves the real production output. Build time is part of the startup budget.
      command: `pnpm exec next build --webpack && pnpm exec next start -p ${APP_PORT}`,
      url: `http://127.0.0.1:${APP_PORT}/en/about`,
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
      env: {
        NODE_ENV: "production",
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${STUB_API_PORT}`,
        NEXT_TELEMETRY_DISABLED: "1"
      }
    }
  ]
});
