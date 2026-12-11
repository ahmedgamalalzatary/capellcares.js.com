import { and, asc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "@capella/database/src/db";
import { collections, itemAddons, offers, productVariants, products } from "@capella/database/drizzle/schema";
import type { AddonItemType, AddonOwnerType, AddonTriggerType, AdminItemAddonDto, ItemAddonInput, StorefrontItemAddonDto } from "@capella/shared";

export class AddonInputError extends Error {
  constructor(public readonly key: string) {
    super(key);
  }
}

type AddonRow = typeof itemAddons.$inferSelect;
type ResolvedItem = { nameAr: string; nameEn: string; sizeLabel: string | null; slug: string; imagePath: string | null };

/** The catalog family an add-on belongs to, for permissions: a product and its variants are managed together. */
export function addonOwnerOf(triggerType: AddonTriggerType): AddonOwnerType {
  return triggerType === "variant" ? "product" : triggerType;
}

/** Names, size, slug and image of the free products (always one variant), keyed "product_variant:id"; deleted ones are missing. */
async function resolveItems(rows: Array<{ addonItemType: AddonItemType; addonItemId: number }>) {
  const resolved = new Map<string, ResolvedItem>();
  const variantIds = [...new Set(rows.map((row) => row.addonItemId))];
  if (!variantIds.length) return resolved;
  const found = await db.select({ id: productVariants.id, arName: products.arName, enName: products.enName, sizeLabel: productVariants.sizeLabel,
    slug: products.slug, imagePath: products.imagePath })
    .from(productVariants).innerJoin(products, eq(products.id, productVariants.productId))
    .where(and(inArray(productVariants.id, variantIds), isNull(productVariants.deletedAt), isNull(products.deletedAt)));
  for (const row of found) resolved.set(`product_variant:${row.id}`, { nameAr: row.arName, nameEn: row.enName, sizeLabel: row.sizeLabel, slug: row.slug, imagePath: row.imagePath });
  return resolved;
}

async function exists(type: AddonTriggerType | AddonItemType, id: number) {
  const table = type === "product" ? products : type === "variant" || type === "product_variant" ? productVariants : type === "offer" ? offers : collections;
  const [row] = await db.select({ id: table.id }).from(table).where(and(eq(table.id, id), isNull(table.deletedAt))).limit(1);
  return Boolean(row);
}

/** The trigger conditions that belong to one catalog page: a product's page also manages its variants' add-ons. */
async function ownerTriggers(ownerType: AddonOwnerType, ownerId: number) {
  if (ownerType !== "product") return [and(eq(itemAddons.triggerType, ownerType), eq(itemAddons.triggerId, ownerId))];
  const variants = await db.select({ id: productVariants.id }).from(productVariants).where(eq(productVariants.productId, ownerId));
  const conditions = [and(eq(itemAddons.triggerType, "product"), eq(itemAddons.triggerId, ownerId))];
  if (variants.length) conditions.push(and(eq(itemAddons.triggerType, "variant"), inArray(itemAddons.triggerId, variants.map((row) => row.id))));
  return conditions;
}

const isLive = (row: AddonRow, now: Date) => row.status === "active" && row.startsAt <= now && row.endsAt >= now;

export async function listOwnerAddonsRepo(ownerType: AddonOwnerType, ownerId: number, now = new Date()): Promise<AdminItemAddonDto[]> {
  const rows = await db.select().from(itemAddons).where(or(...await ownerTriggers(ownerType, ownerId))).orderBy(asc(itemAddons.id));
  const items = await resolveItems(rows);
  return rows.map((row) => {
    const item = items.get(`${row.addonItemType}:${row.addonItemId}`);
    return {
      id: row.id, triggerType: row.triggerType, triggerId: row.triggerId, addonItemType: row.addonItemType, addonItemId: row.addonItemId,
      addonQty: row.addonQty, qtyMode: row.qtyMode, status: row.status, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(),
      addonNameAr: item?.nameAr ?? null, addonNameEn: item?.nameEn ?? null, addonSizeLabel: item?.sizeLabel ?? null, isLive: isLive(row, now)
    };
  });
}

export async function getAddonRepo(id: number) {
  const [row] = await db.select().from(itemAddons).where(eq(itemAddons.id, id)).limit(1);
  return row ?? null;
}

async function checkedValues(input: ItemAddonInput) {
  if (!await exists(input.triggerType, input.triggerId)) throw new AddonInputError("trigger_not_found");
  if (!await exists(input.addonItemType, input.addonItemId)) throw new AddonInputError("addon_item_not_found");
  return { ...input, startsAt: new Date(input.startsAt), endsAt: new Date(input.endsAt) };
}

export async function createAddonRepo(input: ItemAddonInput) {
  const [row] = await db.insert(itemAddons).values(await checkedValues(input)).$returningId();
  return row!.id;
}

export async function updateAddonRepo(id: number, input: ItemAddonInput) {
  await db.update(itemAddons).set(await checkedValues(input)).where(eq(itemAddons.id, id));
}

export async function deleteAddonRepo(id: number) {
  await db.delete(itemAddons).where(eq(itemAddons.id, id));
}

/** The live add-ons an item page shows: active, inside their dates, with a free item that still exists. */
export async function listLiveAddonsRepo(ownerType: AddonOwnerType, ownerId: number, now = new Date()): Promise<StorefrontItemAddonDto[]> {
  const rows = await db.select().from(itemAddons).where(and(eq(itemAddons.status, "active"), lte(itemAddons.startsAt, now), gte(itemAddons.endsAt, now),
    or(...await ownerTriggers(ownerType, ownerId)))).orderBy(asc(itemAddons.id));
  const items = await resolveItems(rows);
  return rows.flatMap((row) => {
    const item = items.get(`${row.addonItemType}:${row.addonItemId}`);
    if (!item) return [];
    return [{ id: row.id, triggerType: row.triggerType, triggerId: row.triggerId, itemType: row.addonItemType, itemId: row.addonItemId,
      nameAr: item.nameAr, nameEn: item.nameEn, sizeLabel: item.sizeLabel, slug: item.slug, imagePath: item.imagePath,
      qty: row.addonQty, qtyMode: row.qtyMode, endsAt: row.endsAt.toISOString() }];
  });
}
