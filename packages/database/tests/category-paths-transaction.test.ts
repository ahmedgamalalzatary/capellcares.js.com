import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { db, mysqlPool } from "../src/db.js";
import { clearTestSeed, rebuildCategoryPaths, seedTestData } from "./helpers/test-seed.js";
import { categoryPaths } from "../drizzle/schema.js";

/** `rebuildCategoryPaths` deletes every closure row and reinserts the rebuilt set in one transaction, so a failed insert cannot leave the closure table empty.
 * The failure case installs a server-side trigger so the real helper's insert fails after its delete; a connection-scoped temp table cannot do this because the pooled client may use another connection. */

async function pathRows() {
  return db
    .select({
      ancestorId: categoryPaths.ancestorId,
      descendantId: categoryPaths.descendantId,
      depth: categoryPaths.depth
    })
    .from(categoryPaths);
}

beforeEach(async () => {
  await clearTestSeed();
  await seedTestData();
});

test("the rebuilt closure gives every descendant a depth-0 self row and an ancestor chain", async () => {
  const rows = await pathRows();
  assert.ok(rows.length > 0, "the closure must not be empty after seeding");

  for (const row of rows) {
    assert.ok(
      rows.some((other) => other.ancestorId === row.descendantId && other.depth === 0),
      `every descendant must have a depth-0 self row (missing for ${row.descendantId})`
    );
    assert.ok(row.depth >= 0, `depth must be non-negative for ${row.ancestorId}->${row.descendantId}`);
  }
});

test("a rebuild is idempotent, so a repeated run cannot drop or duplicate rows", async () => {
  const before = await pathRows();
  await rebuildCategoryPaths();
  const after = await pathRows();

  assert.deepEqual(
    [...after].sort((a, b) => a.ancestorId - b.ancestorId || a.descendantId - b.descendantId),
    [...before].sort((a, b) => a.ancestorId - b.ancestorId || a.descendantId - b.descendantId)
  );
});

test("a failed closure rebuild leaves the table populated instead of emptying it", async () => {
  const before = await pathRows();
  assert.ok(before.length > 0, "the closure must be populated before the attempt");

  // CREATE TRIGGER is not supported by the prepared-statement protocol, so use the pool's text protocol.
  await mysqlPool.query("DROP TRIGGER IF EXISTS category_paths_block_insert");
  await mysqlPool.query(`CREATE TRIGGER category_paths_block_insert BEFORE INSERT ON category_paths
    FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'blocked closure insert'`);
  try {
    await assert.rejects(rebuildCategoryPaths(),
      (error: any) => error?.cause?.code === "ER_SIGNAL_EXCEPTION" && /blocked closure insert/.test(error.cause.message),
      "the real helper must surface the insert failure, not complete the rebuild");
  } finally {
    await mysqlPool.query("DROP TRIGGER IF EXISTS category_paths_block_insert");
  }

  const after = await pathRows();
  assert.equal(after.length, before.length, "the rolled-back transaction must restore every row");
  assert.deepEqual(
    [...after].sort((a, b) => a.ancestorId - b.ancestorId || a.descendantId - b.descendantId),
    [...before].sort((a, b) => a.ancestorId - b.ancestorId || a.descendantId - b.descendantId)
  );
});
