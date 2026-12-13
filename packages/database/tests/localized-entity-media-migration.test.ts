import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { withPreviousSchema } from "./helpers/migration-schema.js";

const migrationPath = resolve(
  import.meta.dirname,
  "../drizzle/migrations/0031_localized_entity_images.sql"
);
const schemaPath = resolve(import.meta.dirname, "../drizzle/schema.ts");

test("localized entity-media migration upgrades a populated previous schema and enforces the media rules", async () => {
  await withPreviousSchema("0031_localized_entity_images", async (schema) => {
    await schema.query("SET FOREIGN_KEY_CHECKS = 0");
    await schema.query(`INSERT INTO entity_media (id, product_id, media_type, url, sort_order)
      VALUES (801, 1, 'image', '/legacy-en.jpg', 0)`);
    await schema.query("SET FOREIGN_KEY_CHECKS = 1");

    await schema.migrateTarget();

    const [legacy] = await schema.query("SELECT url, ar_url FROM entity_media WHERE id = 801");
    assert.deepEqual({ ...legacy }, { url: "/legacy-en.jpg", ar_url: null }, "the legacy URL stays the English image");

    const arabic = await schema.query("SET FOREIGN_KEY_CHECKS = 0");
    const seeded = await schema.query(`INSERT INTO entity_media (product_id, media_type, url, ar_url)
      VALUES (1, 'image', NULL, '/ar-only.jpg')`);
    assert.equal((seeded as any).affectedRows, 1, "an Arabic-only image is allowed");

    for (const [label, statement] of [
      ["blank image", "INSERT INTO entity_media (product_id, media_type, url, ar_url) VALUES (1, 'image', '', NULL)"],
      ["video without url", "INSERT INTO entity_media (product_id, media_type, url, ar_url) VALUES (1, 'video', NULL, '/ar.jpg')"]
    ] as const) {
      await assert.rejects(schema.query(statement),
        (error: any) => error.code === "ER_CHECK_CONSTRAINT_VIOLATED" && /entity_media_localized_url_check/.test(error.message),
        `${label} must fail the localized media check`);
    }
  });
});

test("localized entity-media migration preserves current images as English", () => {
  assert.equal(existsSync(migrationPath), true, "expected localized entity-media migration");
  if (!existsSync(migrationPath)) return;

  const migrationSql = readFileSync(migrationPath, "utf8");
  assert.match(migrationSql, /ADD `ar_url` varchar\(1024\)/);
  assert.doesNotMatch(migrationSql, /UPDATE `entity_media`[\s\S]*`ar_url`\s*=/);
});

test("localized entity-media migration adds Arabic product hover images without replacing English", () => {
  assert.equal(existsSync(migrationPath), true, "expected localized entity-media migration");
  if (!existsSync(migrationPath)) return;

  const migrationSql = readFileSync(migrationPath, "utf8");
  assert.match(migrationSql, /ADD `ar_hover_image_path` varchar\(1024\)/);
  assert.doesNotMatch(migrationSql, /DROP COLUMN `hover_image_path`/);
});

test("localized entity-media migration permits either image language while videos keep a URL", () => {
  assert.equal(existsSync(migrationPath), true, "expected localized entity-media migration");
  if (!existsSync(migrationPath)) return;

  const migrationSql = readFileSync(migrationPath, "utf8");
  assert.match(migrationSql, /MODIFY COLUMN `url` varchar\(1024\)(?! NOT NULL)/);
  assert.match(migrationSql, /entity_media_localized_url_check/);
  assert.match(migrationSql, /`media_type` = 'image'[\s\S]*`ar_url` is not null[\s\S]*`url` is not null/i);
  assert.match(migrationSql, /`media_type` = 'video'[\s\S]*`url` is not null/i);
  assert.match(migrationSql, /`ar_url` <> ''/i);
  assert.match(migrationSql, /`url` <> ''/i);
  const schemaSource = readFileSync(schemaPath, "utf8");
  assert.match(schemaSource, /localizedUrlCheck:[\s\S]*arUrl[^\n]*<> ''[\s\S]*url[^\n]*<> ''/);
});
