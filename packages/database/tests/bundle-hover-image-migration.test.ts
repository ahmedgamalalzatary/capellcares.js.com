import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { withPreviousSchema } from "./helpers/migration-schema.js";

const migrationsDir = resolve(import.meta.dirname, "../drizzle/migrations");
const schemaPath = resolve(import.meta.dirname, "../drizzle/schema.ts");

const HOVER_IMAGE_TABLES = ["products", "offers", "collections"];

function readMigrationFiles() {
  return readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => ({
      name,
      sql: readFileSync(resolve(migrationsDir, name), "utf8")
    }));
}

test("a migration adds the product hover-image columns to offers and collections", () => {
  const added = new Set<string>();
  for (const migration of readMigrationFiles()) {
    for (const match of migration.sql.matchAll(/ALTER TABLE `(\w+)`\s+ADD `(\w+)` varchar\(1024\)/g)) {
      added.add(`${match[1]}:${match[2]}`);
    }
  }

  for (const table of HOVER_IMAGE_TABLES) {
    assert.ok(
      added.has(`${table}:hover_image_path`),
      `expected a migration adding hover_image_path to ${table}`
    );
    assert.ok(
      added.has(`${table}:ar_hover_image_path`),
      `expected a migration adding ar_hover_image_path to ${table}`
    );
  }
});

test("the hover-image migration upgrades a populated previous schema on every intended entity", async () => {
  await withPreviousSchema("0065_remarkable_sumo", async (schema) => {
    await schema.query("SET FOREIGN_KEY_CHECKS = 0");
    await schema.query(`INSERT INTO collections (id, slug, ar_name, en_name, fixed_price, category_id, image_path)
      VALUES (501, 'seed-collection', 'مجموعة', 'Seed collection', 10.00, 1, '/collection.jpg')`);
    await schema.query(`INSERT INTO offers (id, slug, ar_name, en_name, fixed_price, image_path)
      VALUES (601, 'seed-offer', 'عرض', 'Seed offer', 20.00, '/offer.jpg')`);
    await schema.query("SET FOREIGN_KEY_CHECKS = 1");

    await schema.migrateTarget();

    const columns = await schema.query(
      `SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND COLUMN_NAME IN ('hover_image_path', 'ar_hover_image_path')
         AND TABLE_NAME IN ('offers', 'collections')
       ORDER BY TABLE_NAME, COLUMN_NAME`
    );
    assert.deepEqual(
      columns.map((row) => `${row.TABLE_NAME}.${row.COLUMN_NAME}`),
      ["collections.ar_hover_image_path", "collections.hover_image_path",
        "offers.ar_hover_image_path", "offers.hover_image_path"],
      "both hover fields must land on offers and collections, not on one entity twice"
    );

    const [collectionBefore] = await schema.query(
      "SELECT image_path, hover_image_path, ar_hover_image_path FROM collections WHERE id = 501"
    );
    assert.deepEqual({ ...collectionBefore }, { image_path: "/collection.jpg", hover_image_path: null, ar_hover_image_path: null });
    const [offerBefore] = await schema.query(
      "SELECT image_path, hover_image_path, ar_hover_image_path FROM offers WHERE id = 601"
    );
    assert.deepEqual({ ...offerBefore }, { image_path: "/offer.jpg", hover_image_path: null, ar_hover_image_path: null });

    await schema.query("UPDATE collections SET hover_image_path = '/collection-en.jpg', ar_hover_image_path = '/collection-ar.jpg' WHERE id = 501");
    await schema.query("UPDATE offers SET hover_image_path = '/offer-en.jpg', ar_hover_image_path = '/offer-ar.jpg' WHERE id = 601");
    const [collection] = await schema.query("SELECT hover_image_path, ar_hover_image_path FROM collections WHERE id = 501");
    assert.deepEqual({ ...collection }, { hover_image_path: "/collection-en.jpg", ar_hover_image_path: "/collection-ar.jpg" });
    const [offer] = await schema.query("SELECT hover_image_path, ar_hover_image_path FROM offers WHERE id = 601");
    assert.deepEqual({ ...offer }, { hover_image_path: "/offer-en.jpg", ar_hover_image_path: "/offer-ar.jpg" });
  });
});

test("schema declares the hover-image columns once per purchasable entity", () => {
  const schemaSource = readFileSync(schemaPath, "utf8");
  assert.equal(
    [...schemaSource.matchAll(/hoverImagePath: varchar\("hover_image_path"/g)].length,
    3,
    "expected hover_image_path on products, offers and collections"
  );
  assert.equal(
    [...schemaSource.matchAll(/arHoverImagePath: varchar\("ar_hover_image_path"/g)].length,
    3,
    "expected ar_hover_image_path on products, offers and collections"
  );
});
