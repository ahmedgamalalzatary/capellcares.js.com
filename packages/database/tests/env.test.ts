import assert from "node:assert/strict";
import test from "node:test";

import mysql from "mysql2/promise";

import {
  assertDisposableTestDatabaseUrl,
  databaseNameFromUrl,
  isDisposableTestDatabaseUrl,
  resolveDatabaseUrl,
  resolveTestDatabaseUrl
} from "../src/env.js";
import { assertDisposableTestConnection, connectionDatabaseName } from "../src/guard.js";
import {
  adminDatabaseUrl,
  uniqueTestDatabaseName,
  withDatabaseName
} from "../src/database-url.mjs";

/** Test setup truncates and re-seeds every table, so pointing it at a real database would destroy it; these cases lock the rule that a destructive run only proceeds against an explicitly disposable schema. */

test("resolveDatabaseUrl prefers TEST_DATABASE_URL when NODE_ENV is test", () => {
  const databaseUrl = resolveDatabaseUrl({
    NODE_ENV: "test",
    DATABASE_URL: "mysql://root:pass@localhost:3306/capella",
    TEST_DATABASE_URL: "mysql://root:pass@localhost:3306/capella_test"
  });

  assert.equal(databaseUrl, "mysql://root:pass@localhost:3306/capella_test");
});

test("resolveDatabaseUrl falls back to DATABASE_URL outside tests", () => {
  const databaseUrl = resolveDatabaseUrl({
    NODE_ENV: "development",
    DATABASE_URL: "mysql://root:pass@localhost:3306/capella"
  });

  assert.equal(databaseUrl, "mysql://root:pass@localhost:3306/capella");
});

test("resolveDatabaseUrl throws when no database url is configured", () => {
  assert.throws(() => resolveDatabaseUrl({ NODE_ENV: "test" }), /DATABASE_URL|TEST_DATABASE_URL/i);
});

test("databaseNameFromUrl reads the schema name and ignores a query string", () => {
  assert.equal(databaseNameFromUrl("mysql://root:pass@localhost:3306/capella_test"), "capella_test");
  assert.equal(databaseNameFromUrl("mysql://root:pass@localhost:3306/capella?ssl=true"), "capella");
});

test("a test-mode schema name is accepted as a disposable target", () => {
  for (const name of ["capella_test", "capella-test", "capella_test_2", "test_capella", "testing"]) {
    assert.equal(
      isDisposableTestDatabaseUrl(`mysql://root:pass@localhost:3306/${name}`),
      true,
      `${name} must be recognized as disposable`
    );
  }
});

test("a production-looking schema name is refused as a destructive target", () => {
  for (const name of ["capella", "production", "latest", "contest"]) {
    assert.equal(
      isDisposableTestDatabaseUrl(`mysql://root:pass@localhost:3306/${name}`),
      false,
      `${name} must not be treated as disposable`
    );
    assert.throws(
      () => assertDisposableTestDatabaseUrl(`mysql://root:pass@localhost:3306/${name}`),
      /Refusing to run destructive test setup/,
      `${name} must abort a destructive run`
    );
  }
});

test("assertDisposableTestDatabaseUrl names the offending schema in its error", () => {
  assert.throws(
    () => assertDisposableTestDatabaseUrl("mysql://root:pass@localhost:3306/capella"),
    /"capella".*capella_test/s
  );
});

test("assertDisposableTestDatabaseUrl passes silently for a disposable target", () => {
  assert.doesNotThrow(() => assertDisposableTestDatabaseUrl("mysql://root:pass@localhost:3306/capella_test"));
});

// N0: the guard must read the schema name exactly as mysql2 does. These URLs carry query options containing slashes, which the old "after the last slash" parser mistook for the schema.
test("databaseNameFromUrl agrees with the driver for URLs with query options and slashes", () => {
  const cases = [
    { url: "mysql://root:pass@invalid-h0st.example:3306/shop_test", expected: "shop_test", disposable: true },
    { url: "mysql://root:pass@invalid-h0st.example:3306/shop?connectTimeout=200", expected: "shop", disposable: false },
    { url: "mysql://root:pass@invalid-h0st.example:3306/shop?socketPath=/tmp/audit_test", expected: "shop", disposable: false },
    { url: "mysql://root:pass@invalid-h0st.example:3306/shop_test?socketPath=/tmp/other", expected: "shop_test", disposable: true },
    { url: "mysql://root:pass@invalid-h0st.example:3306/shop%5Ftest", expected: "shop_test", disposable: true }
  ];

  for (const { url, expected, disposable } of cases) {
    const pool = mysql.createPool(url);
    const driverDatabaseName = (pool as unknown as { pool: { config: { connectionConfig: { database: string } } } })
      .pool.config.connectionConfig.database;
    void pool.end().catch(() => {});

    assert.equal(driverDatabaseName, expected, `driver parse for ${url}`);
    assert.equal(databaseNameFromUrl(url), driverDatabaseName, `guard and driver must agree for ${url}`);
    assert.equal(isDisposableTestDatabaseUrl(url), disposable, `disposable verdict for ${url}`);
    if (disposable) {
      assert.doesNotThrow(() => assertDisposableTestDatabaseUrl(url));
    } else {
      assert.throws(() => assertDisposableTestDatabaseUrl(url), /Refusing to run destructive test setup/);
    }
  }
});

test("malformed or schemaless database URLs are refused before any connector", () => {
  for (const bad of [
    "not a url",
    "http://localhost/capella_test",
    "mysql://root:pass@localhost:3306/",
    "mysql://root:pass@localhost:3306/capella_test/"
  ]) {
    assert.throws(() => databaseNameFromUrl(bad), /Invalid database URL|must include a database name/, `${bad} must not parse`);
    assert.throws(() => assertDisposableTestDatabaseUrl(bad), /Refusing to run destructive test setup/, `${bad} must be refused`);
    assert.equal(isDisposableTestDatabaseUrl(bad), false, `${bad} must not be accepted`);
  }
});

test("resolveTestDatabaseUrl requires an explicit disposable TEST_DATABASE_URL", () => {
  assert.throws(
    () => resolveTestDatabaseUrl({ NODE_ENV: "test", DATABASE_URL: "mysql://root:pass@localhost:3306/capella_test" }),
    /TEST_DATABASE_URL/
  );
  assert.throws(
    () => resolveTestDatabaseUrl({ NODE_ENV: "production", TEST_DATABASE_URL: "mysql://root:pass@localhost:3306/capella_test" }),
    /NODE_ENV=test/
  );
  assert.throws(
    () => resolveTestDatabaseUrl({ NODE_ENV: "test", TEST_DATABASE_URL: "mysql://root:pass@localhost:3306/capella" }),
    /Refusing to run destructive test setup/
  );
  assert.throws(
    () => resolveTestDatabaseUrl({ NODE_ENV: "test", TEST_DATABASE_URL: "not a url" }),
    /Invalid database URL/
  );
  assert.equal(
    resolveTestDatabaseUrl({ NODE_ENV: "test", TEST_DATABASE_URL: "mysql://root:pass@localhost:3306/capella_test" }),
    "mysql://root:pass@localhost:3306/capella_test"
  );
});

test("per-run test database names stay disposable and replace only the schema", () => {
  const base = "mysql://root:pass@localhost:3306/capella_test";
  const first = uniqueTestDatabaseName("capella_test", "run-1");
  const second = uniqueTestDatabaseName("capella_test", "run-2");

  assert.equal(isDisposableTestDatabaseUrl(withDatabaseName(base, first)), true);
  assert.notEqual(first, "capella_test");
  assert.notEqual(first, second);

  const runUrl = withDatabaseName(base, first);
  assert.equal(databaseNameFromUrl(runUrl), first);
  assert.equal(adminDatabaseUrl(runUrl), "mysql://root:pass@localhost:3306/");

  assert.throws(() => uniqueTestDatabaseName("capella", "run-1"), /disposable/);
  assert.throws(() => uniqueTestDatabaseName("capella_test", ""), /run id/);
});

const syntheticPool = (database: string) => ({
  pool: { config: { connectionConfig: { database } } }
});

test("connectionDatabaseName reads the driver's resolved schema from the pool", () => {
  assert.equal(connectionDatabaseName(syntheticPool("capella_test")), "capella_test");
  assert.throws(() => connectionDatabaseName({} as never), /pool/i);
});

test("a changed URL cannot bless an existing pool", () => {
  const pool = syntheticPool("capella_test") as never;

  assert.doesNotThrow(() =>
    assertDisposableTestConnection(
      { NODE_ENV: "test", TEST_DATABASE_URL: "mysql://root:pass@localhost:3306/capella_test" },
      pool
    )
  );

  // Environment now names a production schema.
  assert.throws(
    () =>
      assertDisposableTestConnection(
        { NODE_ENV: "test", TEST_DATABASE_URL: "mysql://root:pass@localhost:3306/capella" },
        pool
      ),
    /Refusing to run destructive test setup/
  );

  // Environment now names a different disposable schema than the pool actually holds.
  assert.throws(
    () =>
      assertDisposableTestConnection(
        { NODE_ENV: "test", TEST_DATABASE_URL: "mysql://root:pass@localhost:3306/other_test" },
        pool
      ),
    /other_test[\s\S]*capella_test/
  );

  // Environment became malformed after import.
  assert.throws(
    () => assertDisposableTestConnection({ NODE_ENV: "test", TEST_DATABASE_URL: "not a url" }, pool),
    /Refusing to run destructive test setup/
  );

  // A pool connected to a production-looking schema is refused even when the environment looks disposable.
  assert.throws(
    () =>
      assertDisposableTestConnection(
        { NODE_ENV: "test", TEST_DATABASE_URL: "mysql://root:pass@localhost:3306/capella_test" },
        syntheticPool("capella") as never
      ),
    /Refusing to run destructive test setup/
  );
});
