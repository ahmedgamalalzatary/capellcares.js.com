import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { eq } from "drizzle-orm";
import { bundleDiscounts, categories, collections, offers, productVariants, products, variantDiscounts } from "@capella/database/drizzle/schema";
import { db } from "@capella/database/src/db";
import { clearAssistantCatalogCache, getAssistantCatalog, loadAssistantCatalog } from "../../../src/modules/ai-assistant/assistant-catalog.repository.js";
import { triggerStorefrontRevalidation } from "../../../src/modules/admin/storefront-revalidation.js";
import { getBaselineIds, resetApiTestDatabase } from "../../helpers/database.js";

beforeEach(async () => {
  await resetApiTestDatabase();
  clearAssistantCatalogCache();
});

const live = { startsAt: new Date("2000-01-01"), endsAt: new Date("2999-01-01"), status: "active" as const };

test("the catalog holds buyable products with their texts, keywords, category and live prices", async () => {
  const ids = await getBaselineIds();
  await db.update(products).set({
    enDescription: "Soothes dry skin.",
    arDescription: "يرطب البشرة الجافة",
    enIngredients: "Shea butter",
    enHowToUse: "Apply daily.",
    enWarnings: "External use only."
  }).where(eq(products.id, ids.productOneId));
  await db.insert(variantDiscounts).values({ variantId: ids.firstVariantId, type: "percentage", value: "50", ...live });

  const catalog = await loadAssistantCatalog();

  const productOne = catalog.products.find((product) => product.slug === "test-product-baseline-1");
  assert.ok(productOne);
  assert.deepEqual(productOne.name, { ar: "منتج تجريبي 1", en: "Baseline Product 1" });
  assert.deepEqual(productOne.keywords, ["test", "baseline"]);
  assert.equal(productOne.categoryId, ids.leafCategoryId);
  assert.deepEqual(productOne.description, { ar: "يرطب البشرة الجافة", en: "Soothes dry skin." });
  assert.deepEqual(productOne.ingredients, { ar: "", en: "Shea butter" });
  assert.deepEqual(productOne.howToUse, { ar: "", en: "Apply daily." });
  assert.deepEqual(productOne.warnings, { ar: "", en: "External use only." });
  // The price before the discount is kept, so the assistant can point out the sale.
  assert.deepEqual(productOne.variants, [{ id: ids.firstVariantId, size: "100ml", price: 17.5, originalPrice: 35, stock: 10 }]);
  const productTwo = catalog.products.find((product) => product.slug !== "test-product-baseline-1");
  assert.equal(productTwo?.variants.some((variant) => "originalPrice" in variant), false);
});

test("inactive and soft-deleted products are left out", async () => {
  const ids = await getBaselineIds();
  await db.update(products).set({ status: "inactive" }).where(eq(products.id, ids.productOneId));
  await db.update(products).set({ deletedAt: new Date() }).where(eq(products.id, ids.productTwoId));

  const catalog = await loadAssistantCatalog();

  assert.deepEqual(catalog.products, []);
});

test("a deleted size is left out of a product's sizes", async () => {
  const ids = await getBaselineIds();
  await db.insert(productVariants).values({ productId: ids.productOneId, sizeLabel: "1L", sellingPrice: "99.00", stockQty: 1, deletedAt: new Date() });

  const catalog = await loadAssistantCatalog();

  const productOne = catalog.products.find((product) => product.slug === "test-product-baseline-1");
  assert.deepEqual(productOne?.variants.map((variant) => variant.size), ["100ml"]);
});

test("offers and collections carry their live price, stock, category and items", async () => {
  const ids = await getBaselineIds();
  await db.insert(bundleDiscounts).values({ offerId: ids.offerId, type: "percentage", value: "20.00", ...live });

  const catalog = await loadAssistantCatalog();

  const [offer] = catalog.offers;
  // A bundle always costs less than its items bought separately (the ERP enforces it); that total is its price before the deal.
  assert.ok(offer?.originalPrice && offer.originalPrice > 70);
  assert.deepEqual(catalog.offers.map(({ originalPrice: _originalPrice, ...rest }) => rest), [{
    id: ids.offerId,
    slug: "test-offer-baseline",
    name: { ar: "عرض تجريبي", en: "Baseline Offer" },
    description: { ar: "", en: "" },
    categoryId: ids.rootCategoryId,
    price: 56,
    stock: 6,
    items: [{ variantId: ids.firstVariantId, qty: 1 }, { variantId: ids.secondVariantId, qty: 1 }]
  }]);
  assert.equal(catalog.collections.length, 1);
  assert.equal(catalog.collections[0]?.slug, "test-collection-baseline");
  assert.equal(catalog.collections[0]?.price, 65);
});

test("hidden, inactive and soft-deleted offers and collections are left out", async () => {
  const ids = await getBaselineIds();
  await db.update(offers).set({ visibility: "hidden" }).where(eq(offers.id, ids.offerId));
  await db.update(collections).set({ status: "inactive" }).where(eq(collections.id, ids.collectionId));

  let catalog = await loadAssistantCatalog();
  assert.deepEqual(catalog.offers, []);
  assert.deepEqual(catalog.collections, []);

  await db.update(offers).set({ visibility: "visible", deletedAt: new Date() }).where(eq(offers.id, ids.offerId));
  catalog = await loadAssistantCatalog();
  assert.deepEqual(catalog.offers, []);
});

test("categories with something to buy are listed with their parent; empty and deleted ones are not", async () => {
  const ids = await getBaselineIds();
  const suffix = Date.now();
  const [emptyCategory] = await db.insert(categories).values({
    slug: `assistant-empty-${suffix}`, arName: "فارغ", enName: "Empty", isLeaf: true, parentId: ids.rootCategoryId
  }).$returningId();
  const [deletedCategory] = await db.insert(categories).values({
    slug: `assistant-deleted-${suffix}`, arName: "محذوف", enName: "Deleted", isLeaf: true, deletedAt: new Date()
  }).$returningId();

  const catalog = await loadAssistantCatalog();

  const listedIds = catalog.categories.map((category) => category.id);
  assert.ok(listedIds.includes(ids.rootCategoryId));
  assert.ok(listedIds.includes(ids.leafCategoryId));
  assert.equal(listedIds.includes(emptyCategory!.id), false);
  assert.equal(listedIds.includes(deletedCategory!.id), false);
  const leaf = catalog.categories.find((category) => category.id === ids.leafCategoryId);
  assert.deepEqual(leaf, { id: ids.leafCategoryId, parentId: ids.rootCategoryId, name: { ar: "لوشن الجسم", en: "Body Lotion" } });
});

test("the chat reuses one loaded catalog until the ERP changes the catalog", async () => {
  const ids = await getBaselineIds();
  const before = await getAssistantCatalog();
  await db.update(products).set({ enName: "Renamed Product" }).where(eq(products.id, ids.productOneId));

  const cached = await getAssistantCatalog();
  assert.equal(cached, before);

  await triggerStorefrontRevalidation({ entity: "product", slug: "test-product-baseline-1" });
  const fresh = await getAssistantCatalog();
  assert.equal(fresh.products.find((product) => product.slug === "test-product-baseline-1")?.name.en, "Renamed Product");
});

test("products, offers and collections carry their ids (to read a bag) and products their New and Bestseller marks", async () => {
  const ids = await getBaselineIds();
  await db.update(products).set({ isBestseller: true, isNew: false }).where(eq(products.id, ids.productOneId));

  const catalog = await loadAssistantCatalog();

  const productOne = catalog.products.find((product) => product.slug === "test-product-baseline-1");
  assert.equal(productOne?.id, ids.productOneId);
  assert.equal(productOne?.isBestseller, true);
  assert.equal(productOne?.isNew, false);
  assert.equal(catalog.offers.find((offer) => offer.slug === "test-offer-baseline")?.id, ids.offerId);
  assert.equal(catalog.collections.find((collection) => collection.slug === "test-collection-baseline")?.id, ids.collectionId);
});
