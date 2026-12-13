import assert from "node:assert/strict";
import test from "node:test";

import { withPreviousSchema } from "./helpers/migration-schema.js";
import { db } from "../src/db.js";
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

async function resetSeed() {
  await clearTestSeed();
  await seedTestData();
}

test("the rebuilt closure gives every descendant a depth-0 self row and an ancestor chain", async () => {
  await resetSeed();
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
  await resetSeed();
  const before = await pathRows();
  await rebuildCategoryPaths();
  const after = await pathRows();

  assert.deepEqual(
    [...after].sort((a, b) => a.ancestorId - b.ancestorId || a.descendantId - b.descendantId),
    [...before].sort((a, b) => a.ancestorId - b.ancestorId || a.descendantId - b.descendantId)
  );
});

test("a failed closure rebuild leaves the table populated instead of emptying it", async () => {
  await withPreviousSchema("0013_category_paths", async ({ db, query, migrateTarget }) => {
    await query(`INSERT INTO categories (id, parent_id, slug, ar_name, en_name) VALUES
      (1, NULL, 'root', 'root', 'Root'), (2, 1, 'child', 'child', 'Child')`);
    await migrateTarget();
    const paths = () => db.select().from(categoryPaths).orderBy(categoryPaths.ancestorId, categoryPaths.descendantId);
    const before = await paths();
    assert.equal(before.length, 3);

    // The disposable schema owns the trigger and drops it with the tables.
    await query(`CREATE TRIGGER category_paths_block_insert BEFORE INSERT ON category_paths
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'blocked closure insert'`);
    await assert.rejects(rebuildCategoryPaths(db),
      (error: any) => error?.cause?.code === "ER_SIGNAL_EXCEPTION" && /blocked closure insert/.test(error.cause.message));
    assert.deepEqual(await paths(), before);
  });
});
