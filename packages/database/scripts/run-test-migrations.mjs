import mysql from "mysql2/promise";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import {
  adminDatabaseUrl,
  assertDisposableTestDatabaseUrl,
  databaseNameFromUrl
} from "../src/database-url.mjs";

const workspaceRoot = resolve(import.meta.dirname, "..", "..", "..");
const envTestPath = resolve(workspaceRoot, ".env.test");

process.env.NODE_ENV = "test";

if (typeof process.loadEnvFile === "function" && existsSync(envTestPath)) {
  const preexisting = { ...process.env };
  process.loadEnvFile(envTestPath);
  for (const [key, value] of Object.entries(preexisting)) {
    process.env[key] = value;
  }
}

// Test migrations are destructive; require an explicitly disposable TEST_DATABASE_URL before opening any connection.
// DATABASE_URL is never used as a fallback here because it points at the live schema in production environments.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error(
    "TEST_DATABASE_URL must be defined before running test migrations; DATABASE_URL is not used as a test fallback"
  );
}
assertDisposableTestDatabaseUrl(testDatabaseUrl);
process.env.DATABASE_URL = testDatabaseUrl;

await ensureDatabaseExists(testDatabaseUrl);

const drizzleKitBin = resolve(
  workspaceRoot,
  "packages",
  "database",
  "node_modules",
  "drizzle-kit",
  "bin.cjs"
);
const child = spawn(
  process.execPath,
  [drizzleKitBin, "migrate", "--config=drizzle.config.ts"],
  {
    cwd: resolve(workspaceRoot, "packages", "database"),
    stdio: "inherit",
    env: process.env
  }
);

child.on("error", (error) => {
  console.error("Failed to start drizzle-kit:", error);
  process.exit(1);
});

child.on("exit", (code) => {
  process.exit(code ?? 1);
});

async function ensureDatabaseExists(databaseUrl) {
  const databaseName = databaseNameFromUrl(databaseUrl);
  const connection = await mysql.createConnection(adminDatabaseUrl(databaseUrl));
  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${databaseName.replace(/`/g, "``")}\``);
  } finally {
    await connection.end();
  }
}
