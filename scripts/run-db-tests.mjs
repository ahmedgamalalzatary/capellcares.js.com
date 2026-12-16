import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

import {
  adminDatabaseUrl,
  assertDisposableTestDatabaseUrl,
  databaseNameFromUrl,
  uniqueTestDatabaseName,
  withDatabaseName
} from "../packages/database/src/database-url.mjs";

const root = resolve(import.meta.dirname, "..");
process.env.NODE_ENV = "test";

const envTestPath = resolve(root, ".env.test");
if (existsSync(envTestPath) && typeof process.loadEnvFile === "function") {
  const preexisting = { ...process.env };
  process.loadEnvFile(envTestPath);
  for (const [key, value] of Object.entries(preexisting)) {
    process.env[key] = value;
  }
}

const baseTestUrl = process.env.TEST_DATABASE_URL;
if (!baseTestUrl) {
  console.error(
    "DB tests cannot start: TEST_DATABASE_URL must be defined (for example in .env.test). " +
      "DATABASE_URL is never used as a test fallback."
  );
  process.exit(1);
}

try {
  assertDisposableTestDatabaseUrl(baseTestUrl);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const requireFromDatabase = createRequire(resolve(root, "packages/database/package.json"));
const mysql = requireFromDatabase("mysql2/promise");

const runId = `${Date.now().toString(36)}_${process.pid}_${randomBytes(4).toString("hex")}`;
const runDatabaseName = uniqueTestDatabaseName(databaseNameFromUrl(baseTestUrl), runId);
const runUrl = withDatabaseName(baseTestUrl, runDatabaseName);

let databaseCreated = false;
let dropping = false;

async function dropRunDatabase() {
  if (!databaseCreated || dropping) return;
  dropping = true;
  try {
    const connection = await mysql.createConnection(adminDatabaseUrl(baseTestUrl));
    try {
      await connection.query(`DROP DATABASE IF EXISTS \`${runDatabaseName}\``);
    } finally {
      await connection.end();
    }
    console.log(`[db-tests] dropped disposable schema ${runDatabaseName}`);
  } catch (error) {
    console.error(`[db-tests] failed to drop disposable schema ${runDatabaseName}: ${error.message}`);
  } finally {
    databaseCreated = false;
  }
}

async function createRunDatabase() {
  let connection;
  try {
    connection = await mysql.createConnection(adminDatabaseUrl(baseTestUrl));
  } catch (error) {
    console.error(
      `DB tests cannot start: could not reach the disposable MySQL server (${error.code ?? error.name}: ${error.message}). ` +
        "Check that MySQL is running and TEST_DATABASE_URL points at the test server."
    );
    process.exit(1);
  }

  try {
    await connection.query(
      `CREATE DATABASE \`${runDatabaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await connection.end();
  }
  databaseCreated = true;
  console.log(`[db-tests] disposable schema ${runDatabaseName}`);
}

function runProcess(command, args, env) {
  return new Promise((resolveExit, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: "inherit",
      env
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      resolveExit(code ?? (signal ? 1 : 0));
      return code;
    });
  });
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    await dropRunDatabase();
    process.exit(1);
  });
}

let exitCode = 0;
try {
  await createRunDatabase();

  const testEnv = {
    ...process.env,
    NODE_ENV: "test",
    TEST_DATABASE_URL: runUrl,
    DATABASE_URL: runUrl
  };

  const migrateExit = await runProcess(
    process.execPath,
    [resolve(root, "packages/database/scripts/run-test-migrations.mjs")],
    testEnv
  );
  if (migrateExit !== 0) {
    throw new Error(`Test migrations failed for disposable schema ${runDatabaseName} (exit ${migrateExit}).`);
  }

  const turboBin = resolve(root, "node_modules/turbo/bin/turbo");
  console.log("[db-tests] running @capella/database and @capella/api test:db serially (concurrency=1, caching disabled)");
  exitCode = await runProcess(
    process.execPath,
    [
      turboBin,
      "run",
      "test:db",
      "--filter=@capella/database",
      "--filter=@capella/api",
      "--concurrency=1"
    ],
    testEnv
  );
} catch (error) {
  console.error(`[db-tests] ${error.message}`);
  exitCode = 1;
} finally {
  await dropRunDatabase();
}

process.exit(exitCode);
