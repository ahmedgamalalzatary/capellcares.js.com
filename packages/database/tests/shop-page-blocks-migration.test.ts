import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { withPreviousSchema } from "./helpers/migration-schema.js";

const migrationSql = readFileSync(
  resolve(import.meta.dirname, "../drizzle/migrations/0068_shop_page_blocks.sql"),
  "utf8"
);

const statements = migrationSql.split("--> statement-breakpoint").map((statement) => statement.trim());
const indexOf = (prefix: string) => statements.findIndex((statement) => statement.startsWith(prefix));

test("shop page blocks migration upgrades a populated previous schema and keeps the surviving slots in order", async () => {
  await withPreviousSchema("0068_shop_page_blocks", async (schema) => {
    await schema.query("SET FOREIGN_KEY_CHECKS = 0");
    await schema.query("DELETE FROM shop_media_section_items");
    await schema.query("DELETE FROM shop_media_sections");
    await schema.query(`INSERT INTO shop_media_sections (id, slot) VALUES
      (1, 1), (2, 2), (3, 3), (4, 4), (5, 5)`);
    await schema.query(`INSERT INTO shop_media_section_items (section_id, en_image_path, target_type, sort_order) VALUES
      (1, '/one.jpg', 'shop', 0), (3, '/three.jpg', 'shop', 0), (5, '/five.jpg', 'shop', 1)`);
    await schema.query("SET FOREIGN_KEY_CHECKS = 1");

    await schema.migrateTarget();

    const blocks = await schema.query(`SELECT type, block_key, media_section_id, sort_order
      FROM shop_page_blocks ORDER BY sort_order`);
    assert.deepEqual(blocks.map((block) => ({ type: block.type, block_key: block.block_key,
      media_section_id: block.media_section_id, sort_order: block.sort_order })), [
      { type: "media", block_key: "media:1", media_section_id: 1, sort_order: 1 },
      { type: "category_tiles", block_key: "category_tiles", media_section_id: null, sort_order: 2 },
      { type: "offers", block_key: "offers", media_section_id: null, sort_order: 3 },
      { type: "collections", block_key: "collections", media_section_id: null, sort_order: 5 },
      { type: "media", block_key: "media:3", media_section_id: 3, sort_order: 6 },
      { type: "bestsellers", block_key: "bestsellers", media_section_id: null, sort_order: 7 },
      { type: "new", block_key: "new", media_section_id: null, sort_order: 9 },
      { type: "media", block_key: "media:5", media_section_id: 5, sort_order: 10 }
    ]);

    const sections = await schema.query("SELECT id FROM shop_media_sections ORDER BY id");
    assert.deepEqual(sections.map((row) => row.id), [1, 3, 5], "only picture slots with items survive");
    const items = await schema.query("SELECT section_id, en_image_path FROM shop_media_section_items ORDER BY section_id");
    assert.deepEqual(items.map((row) => [row.section_id, row.en_image_path]),
      [[1, "/one.jpg"], [3, "/three.jpg"], [5, "/five.jpg"]], "items keep their links to the surviving sections");

    const slotColumn = await schema.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shop_media_sections' AND COLUMN_NAME = 'slot'`);
    assert.deepEqual(slotColumn, [], "the slot column is dropped only after the order was written");
  });
});

test("shop page blocks migration lays out today's shop page: banner, category tiles, offers, picture 2, collections, picture 3, bestsellers, picture 4, new, picture 5", () => {
  const insert = statements.find((statement) => statement.startsWith("INSERT INTO `shop_page_blocks`"));
  assert.ok(insert, "expected the current layout to be written into shop_page_blocks");

  // Built-in sections sit between the old picture slots, so slot n takes position 2n - 1 and the built-ins the even places around them.
  for (const [type, position] of [["category_tiles", 2], ["offers", 3], ["collections", 5], ["bestsellers", 7], ["new", 9]] as const) {
    assert.match(insert, new RegExp(`'${type}', '${type}', NULL, NULL, ${position}`), `${type} at ${position}`);
  }
  assert.match(insert, /'media', CONCAT\('media:', `id`\), NULL, `id`, CASE `slot` WHEN 1 THEN 1 WHEN 2 THEN 4 WHEN 3 THEN 6 WHEN 4 THEN 8 WHEN 5 THEN 10 END/);
  assert.match(insert, /EXISTS \(SELECT 1 FROM `shop_media_section_items`/);
});

test("shop page blocks migration drops picture slots with no pictures, and only then removes the slot column", () => {
  const insertIndex = indexOf("INSERT INTO `shop_page_blocks`");
  const deleteIndex = indexOf("DELETE FROM `shop_media_sections`");
  const dropSlotIndex = statements.findIndex((statement) => statement.includes("DROP COLUMN `slot`"));

  assert.ok(deleteIndex !== -1, "expected empty picture slots to be removed");
  assert.match(statements[deleteIndex]!, /NOT EXISTS \(SELECT 1 FROM `shop_media_section_items`/);
  assert.ok(insertIndex !== -1 && insertIndex < deleteIndex, "pictures must be placed before the empty slots go");
  assert.ok(deleteIndex < dropSlotIndex, "the slot order must be read before the column is dropped");
});
