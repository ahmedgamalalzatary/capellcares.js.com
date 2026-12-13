import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { withPreviousSchema } from "./helpers/migration-schema.js";

const migrationSql = readFileSync(
  resolve(import.meta.dirname, "../drizzle/migrations/0029_localized_shop_media.sql"),
  "utf8"
);

test("localized shop-media migration upgrades populated rows and drops the legacy columns", async () => {
  await withPreviousSchema("0029_localized_shop_media", async (schema) => {
    const [section] = await schema.query("SELECT id FROM shop_media_sections ORDER BY slot LIMIT 1");
    await schema.query(`INSERT INTO shop_media_section_items
      (id, section_id, image_path, mobile_image_path, target_type, target_id, sort_order)
      VALUES (901, ?, '/legacy.jpg', '/legacy-mobile.jpg', 'shop', NULL, 0)`, [section.id]);

    await schema.migrateTarget();

    const [upgraded] = await schema.query(`SELECT en_image_path, en_mobile_image_path, ar_image_path, ar_mobile_image_path
      FROM shop_media_section_items WHERE id = 901`);
    assert.deepEqual({ ...upgraded }, {
      en_image_path: "/legacy.jpg",
      en_mobile_image_path: "/legacy-mobile.jpg",
      ar_image_path: null,
      ar_mobile_image_path: null
    });

    const columns = await schema.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shop_media_section_items'
        AND COLUMN_NAME IN ('image_path', 'mobile_image_path')`);
    assert.deepEqual(columns, [], "the legacy columns are gone after the copy");

    const arabic = await schema.query(`INSERT INTO shop_media_section_items (section_id, ar_image_path, target_type)
      VALUES (?, '/new-ar.jpg', 'shop')`, [section.id]);
    assert.equal((arabic as any).affectedRows, 1, "an Arabic-only image is allowed after the upgrade");
  });
});

test("localized shop-media migration moves legacy images to English and leaves Arabic empty", () => {
  const dataMigration = migrationSql.match(
    /UPDATE `shop_media_section_items`[\s\S]+?;(?=\s*--> statement-breakpoint)/
  )?.[0];

  assert.ok(dataMigration, "expected a shop-media data migration statement");
  assert.match(dataMigration, /`en_image_path`\s*=\s*`image_path`/);
  assert.match(dataMigration, /`en_mobile_image_path`\s*=\s*`mobile_image_path`/);
  assert.doesNotMatch(dataMigration, /`ar_image_path`\s*=/);
  assert.doesNotMatch(dataMigration, /`ar_mobile_image_path`\s*=/);
});

test("localized shop-media migration removes the two legacy columns after copying them", () => {
  assert.match(migrationSql, /DROP COLUMN `image_path`/);
  assert.match(migrationSql, /DROP COLUMN `mobile_image_path`/);

  const updateIndex = migrationSql.indexOf("UPDATE `shop_media_section_items`");
  const dropImageIndex = migrationSql.indexOf("DROP COLUMN `image_path`");
  const dropMobileImageIndex = migrationSql.indexOf("DROP COLUMN `mobile_image_path`");

  assert.ok(updateIndex !== -1 && updateIndex < dropImageIndex, "expected legacy images to be copied before dropping image_path");
  assert.ok(updateIndex !== -1 && updateIndex < dropMobileImageIndex, "expected legacy images to be copied before dropping mobile_image_path");
});
