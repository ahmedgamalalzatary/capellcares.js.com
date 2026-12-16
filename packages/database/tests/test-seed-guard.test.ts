import assert from "node:assert/strict";
import test, { after } from "node:test";
import { eq } from "drizzle-orm";

import { db } from "../src/db.js";
import { customers } from "../drizzle/schema.js";
import { clearTestSeed } from "./helpers/test-seed.js";

/** `clearTestSeed` truncates every seeded table, so a misconfigured connection would destroy real data.
 * The guard is asserted by pointing the resolved URL at a production-looking schema; the pool was created from the real test URL at import time, so nothing here touches a live connection. */

const originalTestDatabaseUrl = process.env.TEST_DATABASE_URL;

after(() => {
  if (originalTestDatabaseUrl === undefined) {
    Reflect.deleteProperty(process.env, "TEST_DATABASE_URL");
  } else {
    process.env.TEST_DATABASE_URL = originalTestDatabaseUrl;
  }
});

test("clearTestSeed refuses to run against a production-named schema", async () => {
  process.env.NODE_ENV = "test";
  process.env.TEST_DATABASE_URL = "mysql://root:pass@localhost:3306/capella";

  await assert.rejects(clearTestSeed(), /Refusing to run destructive test setup/);
});

test("clearTestSeed refuses when the environment stops matching the open pool", async () => {
  process.env.NODE_ENV = "test";
  process.env.TEST_DATABASE_URL = "mysql://root:pass@localhost:3306/other_test";

  await assert.rejects(clearTestSeed(), /Refusing to run destructive test setup/);
});

test("clearTestSeed proceeds against an explicitly disposable schema", async () => {
  process.env.NODE_ENV = "test";
  process.env.TEST_DATABASE_URL = originalTestDatabaseUrl ?? "mysql://root:pass@localhost:3306/capella_test";

  // A sentinel proves the reset did work rather than merely returning without throwing.
  await db.insert(customers).values({ name: "Guard sentinel", email: "sentinel-guard@capella.test", passwordHash: "unused" });
  assert.equal((await db.select().from(customers).where(eq(customers.email, "sentinel-guard@capella.test"))).length, 1);

  // No rejection: the guard permits this target, so the real reset runs against the live pool (which was connected to the actual test schema at import time).
  await clearTestSeed();
  assert.equal((await db.select().from(customers).where(eq(customers.email, "sentinel-guard@capella.test"))).length, 0,
    "an allowed reset must actually remove the sentinel row");
});
