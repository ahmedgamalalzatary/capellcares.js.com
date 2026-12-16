/**
 * Database URL parsing for the test-database safety guard.
 *
 * Kept as plain ESM so the Node migration runner, the mobile e2e boot helper, TypeScript modules and the test
 * guard all interpret the URL the same way mysql2 does (URL pathname, percent-decoded, query ignored).
 */

const DISPOSABLE_DATABASE_NAME = /(^|[_-])(test|testing)([_-]|$)/i;
const MYSQL_PROTOCOL = /^mysql2?:$/;

export class DatabaseUrlError extends Error {
  constructor(message) {
    super(message);
    this.name = "DatabaseUrlError";
  }
}

export function parseDatabaseUrl(databaseUrl) {
  if (typeof databaseUrl !== "string" || databaseUrl.trim() === "") {
    throw new DatabaseUrlError("Invalid database URL: a non-empty mysql:// URL is required");
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new DatabaseUrlError(`Invalid database URL: "${databaseUrl}" is not a valid URL`);
  }

  if (!MYSQL_PROTOCOL.test(parsed.protocol)) {
    throw new DatabaseUrlError(`Invalid database URL: expected a mysql:// URL but got "${parsed.protocol}"`);
  }

  let databaseName;
  try {
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  } catch {
    throw new DatabaseUrlError("Invalid database URL: the database name is not valid percent-encoding");
  }

  if (!databaseName) {
    throw new DatabaseUrlError("Invalid database URL: the URL must include a database name");
  }

  if (databaseName.includes("/")) {
    throw new DatabaseUrlError(`Invalid database URL: the database name "${databaseName}" contains a slash`);
  }

  return { databaseName };
}

export function databaseNameFromUrl(databaseUrl) {
  return parseDatabaseUrl(databaseUrl).databaseName;
}

export function isDisposableTestDatabaseName(databaseName) {
  return DISPOSABLE_DATABASE_NAME.test(databaseName);
}

export function isDisposableTestDatabaseUrl(databaseUrl) {
  try {
    return isDisposableTestDatabaseName(databaseNameFromUrl(databaseUrl));
  } catch {
    return false;
  }
}

export function assertDisposableTestDatabaseUrl(databaseUrl) {
  let databaseName;
  try {
    databaseName = databaseNameFromUrl(databaseUrl);
  } catch (error) {
    throw new Error(
      `Refusing to run destructive test setup: ${error.message}. ` +
        "Point TEST_DATABASE_URL at an explicitly disposable schema such as capella_test.",
      { cause: error }
    );
  }

  if (isDisposableTestDatabaseName(databaseName)) {
    return;
  }

  throw new Error(
    `Refusing to run destructive test setup against "${databaseName}". ` +
      "Point TEST_DATABASE_URL at a disposable schema whose name contains 'test' " +
      "(for example capella_test)."
  );
}

export function uniqueTestDatabaseName(baseName, runId) {
  if (!isDisposableTestDatabaseName(baseName)) {
    throw new DatabaseUrlError(`Cannot derive a disposable test database name from "${baseName}"`);
  }

  const suffix = String(runId).replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40);
  if (!suffix) {
    throw new DatabaseUrlError("uniqueTestDatabaseName requires a non-empty run id");
  }

  const databaseName = `${baseName}_${suffix}`;
  if (!isDisposableTestDatabaseName(databaseName)) {
    throw new DatabaseUrlError(`Derived database name "${databaseName}" is not disposable`);
  }

  return databaseName;
}

export function withDatabaseName(databaseUrl, databaseName) {
  const parsed = new URL(databaseUrl);
  parsed.pathname = `/${encodeURIComponent(databaseName)}`;
  return parsed.toString();
}

export function adminDatabaseUrl(databaseUrl) {
  const parsed = new URL(databaseUrl);
  parsed.pathname = "/";
  return parsed.toString();
}
