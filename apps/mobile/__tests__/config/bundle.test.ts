import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

jest.setTimeout(600_000);

const mobileRoot = resolve(__dirname, "../..");
const isWindows = process.platform === "win32";

function run(command: string, args: string[], extraEnv: Record<string, string> = {}) {
  return spawnSync(command, args, {
    cwd: mobileRoot,
    shell: isWindows,
    encoding: "utf8",
    timeout: 540_000,
    env: { ...process.env, ...extraEnv }
  });
}

function expectSuccess(result: ReturnType<typeof run>) {
  if (result.status !== 0) {
    throw new Error(`command failed with ${result.status}\n${result.stdout ?? ""}\n${result.stderr ?? ""}`);
  }
}

describe("Expo build integration", () => {
  test("compiles the app with its own Expo-aware tsconfig", () => {
    const result = run("npx", ["--no-install", "tsc", "-p", "tsconfig.json", "--noEmit"]);

    expectSuccess(result);
  });

  test("inlines the configured API base and the shared dictionary into the web bundle", () => {
    // A per-run host makes a stale Metro cache unable to satisfy the assertion.
    const configuredBase = `https://bundle-check-${process.pid}.example`;
    const outputDir = mkdtempSync(join(tmpdir(), "capella-mobile-bundle-"));
    try {
      // Metro caches the env inlining per source file, so clear it to prove this run's value is used.
      const result = run("npx", ["--no-install", "expo", "export", "--platform", "web", "--clear", "--output-dir", outputDir], {
        EXPO_PUBLIC_API_URL: configuredBase,
        EXPO_NO_TELEMETRY: "1",
        CI: "1"
      });
      expectSuccess(result);

      const bundleDir = resolve(outputDir, "_expo/static/js/web");
      const bundleFiles = readdirSync(bundleDir).filter((name) => name.endsWith(".js"));
      expect(bundleFiles.length).toBeGreaterThan(0);

      const bundle = bundleFiles.map((name) => readFileSync(resolve(bundleDir, name), "utf8")).join("\n");
      const decoded = bundle.replace(/\\u([0-9a-fA-F]{4})/g, (_match, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)));

      expect(bundle).toContain(configuredBase);
      expect(decoded).toContain("كابيلا كير");
      expect(bundle).not.toContain("process.env.EXPO_PUBLIC_API_URL");
    } finally {
      rmSync(outputDir, { recursive: true, force: true });
    }
  });
});
