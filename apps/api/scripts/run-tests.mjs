import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const packageRoot = resolve(import.meta.dirname, "..");
const workspaceRoot = resolve(packageRoot, "..", "..");

process.env.NODE_ENV = "test";

// Load the workspace .env.test into process.env before spawning the test child; the child inherits it, so even modules importing the DB client at import time get a real connection URL.
// Existing env vars win, so CI can override without editing the file.
const testEnvPath = resolve(workspaceRoot, ".env.test");
if (existsSync(testEnvPath) && typeof process.loadEnvFile === "function") {
  const preexisting = { ...process.env };
  process.loadEnvFile(testEnvPath);
  // process.loadEnvFile overwrites; restore vars that were already set so CI can override the checked-in defaults.
  for (const [key, value] of Object.entries(preexisting)) {
    process.env[key] = value;
  }
}

if (!process.env.DATABASE_URL && process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, "--max-old-space-size=4096"]
  .filter(Boolean)
  .join(" ");

const extraArgs = process.argv.slice(2);
const wantsCoverage = extraArgs.includes("--coverage");
const diagnosticExit = extraArgs.includes("--diagnostic-exit");
const filteredArgs = extraArgs.filter((arg) => arg !== "--coverage" && arg !== "--diagnostic-exit");
const testArgs = filteredArgs.length > 0 ? filteredArgs : ["tests/**/*.test.ts"];

// Node's built-in coverage counts only loaded files, so the reported figure is a lower bound on workspace coverage rather than a whole-workspace percentage.
const coverageArgs = wantsCoverage
  ? ["--experimental-test-coverage", "--test-coverage-include=src/**/*.ts", "--test-coverage-exclude=src/scripts/**"]
  : [];
const diagnosticArgs = diagnosticExit
  ? [
      "--import",
      pathToFileURL(resolve(workspaceRoot, "scripts", "test-exit-diagnostic.mjs")).href
    ]
  : [];
if (diagnosticExit && !process.env.TEST_EXIT_DIAGNOSTIC_MS) {
  process.env.TEST_EXIT_DIAGNOSTIC_MS = "30000";
}
const forceExitArgs = diagnosticExit ? [] : ["--test-force-exit"];
const command = process.execPath;
const args = [
  "--import",
  "tsx",
  "--test",
  ...forceExitArgs,
  "--test-concurrency=1",
  ...diagnosticArgs,
  ...coverageArgs,
  ...testArgs
];

const child = spawn(command, args, {
  cwd: packageRoot,
  stdio: "inherit",
  env: process.env
});

child.on("exit", (code) => {
  process.exit(code ?? 1);
});
