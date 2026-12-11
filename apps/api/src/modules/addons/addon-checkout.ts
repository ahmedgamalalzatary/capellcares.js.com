import { and, asc, eq, gte, inArray, lte, or } from "drizzle-orm";
import { db } from "@capella/database/src/db";
import { itemAddons } from "@capella/database/drizzle/schema";

/** A priced cart line, as far as earning add-ons goes. */
export type AddonTriggerLine = {
  itemType: string;
  variantId?: number | null;
  productId?: number | null;
  offerId?: number | null;
  collectionId?: number | null;
  qty: number;
};

export type AddonItemType = "product_variant";
export type EarnedAddon = { addonId: number; itemType: AddonItemType; itemId: number; qty: number };

type TriggerType = "product" | "variant" | "offer" | "collection";

/** The triggers one cart line matches: a variant line matches its variant and its whole product. */
function triggersOf(line: AddonTriggerLine): Array<[TriggerType, number]> {
  if (line.itemType === "product_variant") {
    const keys: Array<[TriggerType, number]> = [];
    if (line.variantId) keys.push(["variant", line.variantId]);
    if (line.productId) keys.push(["product", line.productId]);
    return keys;
  }
  if (line.itemType === "offer" && line.offerId) return [["offer", line.offerId]];
  if (line.itemType === "collection" && line.collectionId) return [["collection", line.collectionId]];
  return [];
}

/**
 * The add-ons the cart earns now: active and inside their dates. per_unit gives addon_qty for each unit of every line
 * that matches; per_order gives addon_qty once. Ordered by add-on id so stock is offered in a stable order.
 */
export async function loadEarnedAddons(lines: AddonTriggerLine[], now: Date): Promise<EarnedAddon[]> {
  const units = new Map<string, number>();
  for (const line of lines) {
    for (const [type, id] of triggersOf(line)) {
      const key = `${type}:${id}`;
      units.set(key, (units.get(key) ?? 0) + line.qty);
    }
  }
  if (units.size === 0) return [];
  const byType = new Map<TriggerType, number[]>();
  for (const key of units.keys()) {
    const [type, id] = key.split(":") as [TriggerType, string];
    byType.set(type, [...(byType.get(type) ?? []), Number(id)]);
  }
  const rows = await db.select().from(itemAddons).where(and(
    eq(itemAddons.status, "active"),
    lte(itemAddons.startsAt, now),
    gte(itemAddons.endsAt, now),
    or(...[...byType.entries()].map(([type, ids]) => and(eq(itemAddons.triggerType, type), inArray(itemAddons.triggerId, ids))))
  )).orderBy(asc(itemAddons.id));
  return rows.map((row) => ({
    addonId: row.id,
    itemType: row.addonItemType,
    itemId: row.addonItemId,
    qty: row.qtyMode === "per_order" ? row.addonQty : row.addonQty * (units.get(`${row.triggerType}:${row.triggerId}`) ?? 0)
  })).filter((row) => row.qty > 0);
}
