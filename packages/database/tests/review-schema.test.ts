import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getTableConfig } from "drizzle-orm/mysql-core";

import { reviews } from "../drizzle/schema.js";
import { withPreviousSchema } from "./helpers/migration-schema.js";

test("review schema declares database checks for rating and trimmed comment length", () => {
  const checkNames = getTableConfig(reviews).checks.map((constraint) => constraint.name).sort();

  assert.deepEqual(checkNames, ["reviews_comment_length_check", "reviews_rating_check"]);
});

test("review prompt migration keeps the earliest duplicate and enforces one prompt per customer and order", async () => {
  await withPreviousSchema("0025_review_prompt_orders", async (schema) => {
    await schema.query("SET FOREIGN_KEY_CHECKS = 0");
    await schema.query(`INSERT INTO customers (id, name, email, password_hash)
      VALUES (501, 'Seed', 'review-seed@example.test', 'x')`);
    await schema.query(`INSERT INTO orders (id, customer_type, customer_id, full_name, phone, email, governorate, city_area,
      address_line, building_apartment, payment_method, payment_status, total_amount, order_code)
      VALUES (601, 'registered', 501, 'Seed', '+201000000000', 'review-seed@example.test', 'Cairo', 'Nasr',
      'Street', '1', 'cod', 'pending', 100.00, 'SEED-601')`);
    await schema.query(`INSERT INTO order_items (id, order_id, item_type, qty, unit_price, line_total) VALUES
      (701, 601, 'product_variant', 1, 100.00, 100.00), (702, 601, 'product_variant', 1, 100.00, 100.00)`);
    await schema.query(`INSERT INTO review_prompt_states (id, customer_id, order_item_id, entity_type, entity_id) VALUES
      (801, 501, 701, 'product', 1), (802, 501, 702, 'product', 2)`);
    await schema.query("SET FOREIGN_KEY_CHECKS = 1");

    await schema.migrateTarget();

    const survivors = await schema.query("SELECT id, order_id FROM review_prompt_states ORDER BY id");
    assert.deepEqual(survivors.map((row) => ({ id: row.id, order_id: row.order_id })), [{ id: 801, order_id: 601 }],
      "the earlier prompt survives and the later duplicate is removed");

    await assert.rejects(schema.query(`INSERT INTO review_prompt_states (customer_id, order_item_id, entity_type, entity_id, order_id)
      VALUES (501, 702, 'product', 3, 601)`),
      (error: any) => error.code === "ER_DUP_ENTRY" && /review_prompt_states_customer_order_unique/.test(error.message),
      "the unique pair must reject another prompt for the same customer and order");
  });
});

test("review prompt order migration resolves duplicate customer orders before adding uniqueness", async () => {
  const migration = await readFile(new URL("../drizzle/migrations/0025_review_prompt_orders.sql", import.meta.url), "utf8");
  const duplicateResolution = migration.indexOf("DELETE duplicate_prompt");
  const uniqueConstraint = migration.indexOf("review_prompt_states_customer_order_unique");

  assert.ok(duplicateResolution >= 0, "migration must resolve duplicate customer/order prompt rows");
  assert.ok(duplicateResolution < uniqueConstraint, "duplicate resolution must run before the unique constraint");
});
