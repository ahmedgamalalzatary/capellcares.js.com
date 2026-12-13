import assert from "node:assert/strict";

import test, { beforeEach } from "node:test";

import { mkdir, writeFile, access, unlink } from "node:fs/promises";

import { resolve } from "node:path";

import { and, asc, eq, or } from "drizzle-orm";

import {
  categories,
  collectionItems,
  offerItems,
  entityMedia,
  orderItems,
  orders,
  products,
  productVariants,
  relatedItems,
  variantDiscounts,
  wishlists
} from "@capella/database/drizzle/schema";

import { db } from "@capella/database/src/db";

import { app } from "../../src/app.js";

import { getBaselineIds, resetApiTestDatabase } from "../helpers/database.js";

import { withTestServer } from "../helpers/request.js";

import { getAdminAuthHeaders } from "../helpers/admin-auth.js";

function serialTest(name: string, fn: () => Promise<void>) {
  return test(name, { concurrency: false }, fn);
}

beforeEach(async () => {
  await resetApiTestDatabase();
});

function makeCompleteProduct(categoryId: number) {
  return {
    sku: "ROUTE-ACTIVE-COMPLETE",
    name: { ar: "كامل", en: "Complete Product" },
    description: { ar: "وصف", en: "Description" },
    keywords: ["skincare", "body"],
    imagePath: "/uploads/test.jpg",
    status: "active" as const,
    categoryId,
    variants: [{ size: "100ml", price: 250, stock: 10 }]
  };
}

serialTest("admin product upsert preserves an explicitly missing English hover image", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        ...makeCompleteProduct(ids.leafCategoryId),
        sku: "ROUTE-HOVER-AR-ONLY",
        hoverImagePath: "/uploads/route-hover-ar-only.jpg",
        arHoverImagePath: "/uploads/route-hover-ar-only.jpg",
        enHoverImagePath: null
      })
    });

    assert.equal(response.status, 200);
  });

  const [created] = await db
    .select({
      hoverImagePath: products.hoverImagePath,
      arHoverImagePath: products.arHoverImagePath
    })
    .from(products)
    .where(eq(products.sku, "ROUTE-HOVER-AR-ONLY"))
    .limit(1);

  assert.deepEqual(created, {
    hoverImagePath: null,
    arHoverImagePath: "/uploads/route-hover-ar-only.jpg"
  });
});

serialTest("admin product upsert persists mirrored related product links", async () => {
  const ids = await getBaselineIds();

  const createResponse = await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    return request("/api/erp/products", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        ...makeCompleteProduct(ids.leafCategoryId),
        sku: "ROUTE-RELATED-PRODUCT",
        relatedItems: [{ type: "product", id: ids.productTwoId }]
      })
    });
  });

  assert.equal(createResponse.status, 200);
  assert.equal(createResponse.json.ok, true);

  const [created] = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.sku, "ROUTE-RELATED-PRODUCT"))
    .limit(1);

  assert.ok(created, "expected created product to exist");

  const relatedRows = await db
    .select({
      sourceType: relatedItems.sourceType,
      sourceId: relatedItems.sourceId,
      targetType: relatedItems.targetType,
      targetId: relatedItems.targetId,
      rank: relatedItems.rank
    })
    .from(relatedItems)
    .where(
      or(
        and(eq(relatedItems.sourceType, "product"), eq(relatedItems.sourceId, created.id)),
        and(eq(relatedItems.sourceType, "product"), eq(relatedItems.sourceId, ids.productTwoId))
      )
    )
    .orderBy(asc(relatedItems.id));

  assert.deepEqual(relatedRows, [
    { sourceType: "product", sourceId: created.id, targetType: "product", targetId: ids.productTwoId, rank: 1 },
    { sourceType: "product", sourceId: ids.productTwoId, targetType: "product", targetId: created.id, rank: 1 }
  ]);
});

serialTest("admin product detail returns a related-items array for editing", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}`, {
      headers: {
        ...authHeaders
      }
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.id, ids.productOneId);
    assert.ok(Array.isArray(response.json.relatedItems));
  });
});

serialTest("admin product upsert preserves existing related links when relatedItems is omitted", async () => {
  const ids = await getBaselineIds();

  // This test replaces productOne's variant set, which requires its variant not be linked to the baseline offer or collection (the seed links it). Unlink it for this scenario.
  await db.delete(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));
  await db.delete(collectionItems).where(eq(collectionItems.variantId, ids.firstVariantId));

  await db.insert(relatedItems).values([
    {
      sourceType: "product",
      sourceId: ids.productOneId,
      targetType: "product",
      targetId: ids.productTwoId,
      rank: 1
    },
    {
      sourceType: "product",
      sourceId: ids.productTwoId,
      targetType: "product",
      targetId: ids.productOneId,
      rank: 1
    }
  ]);

  const before = await db
    .select({ targetType: relatedItems.targetType, targetId: relatedItems.targetId, rank: relatedItems.rank })
    .from(relatedItems)
    .where(and(eq(relatedItems.sourceType, "product"), eq(relatedItems.sourceId, ids.productOneId)))
    .orderBy(asc(relatedItems.rank), asc(relatedItems.id));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        // Keep the seed SKU/slug so the seed-based test reset can still find and clean this row (renaming to a fresh SKU escapes cleanup and pollutes later runs via products_sku_unique).
        id: ids.productOneId,
        sku: "TEST-SKU-001",
        slug: "test-product-baseline-1",
        name: { ar: "محدث", en: "Updated" },
        description: { ar: "وصف", en: "Description" },
        keywords: ["skincare"],
        imagePath: "/uploads/test.jpg",
        status: "active",
        categoryId: ids.leafCategoryId,
        variants: [{ size: "100ml", price: 250, stock: 10 }]
      })
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });

  const after = await db
    .select({ targetType: relatedItems.targetType, targetId: relatedItems.targetId, rank: relatedItems.rank })
    .from(relatedItems)
    .where(and(eq(relatedItems.sourceType, "product"), eq(relatedItems.sourceId, ids.productOneId)))
    .orderBy(asc(relatedItems.rank), asc(relatedItems.id));

  assert.deepEqual(after, before);
});

serialTest("admin product upsert preserves linked variant ids when editing an existing variant", async () => {
  const ids = await getBaselineIds();

  // The baseline seed already links productOne's variant to the baseline offer (a duplicate offer_item would violate the offer_items unique constraint).

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        id: ids.productOneId,
        sku: "TEST-SKU-001",
        slug: "test-product-baseline-1",
        name: { ar: "منتج تجريبي 1", en: "Baseline Product 1" },
        description: { ar: "محدث", en: "Updated" },
        keywords: ["test", "baseline"],
        imagePath: "/uploads/test-baseline.png",
        status: "active",
        categoryId: ids.leafCategoryId,
        variants: [
          { id: ids.firstVariantId, size: "150ml", price: 99, stock: 7 }
        ]
      })
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });

  const [updatedVariant] = await db
    .select({
      id: productVariants.id,
      sizeLabel: productVariants.sizeLabel,
      sellingPrice: productVariants.sellingPrice,
      stockQty: productVariants.stockQty
    })
    .from(productVariants)
    .where(eq(productVariants.id, ids.firstVariantId))
    .limit(1);

  assert.ok(updatedVariant, "expected linked variant row to be updated in place");
  assert.equal(updatedVariant.sizeLabel, "150ml");
  assert.equal(Number(updatedVariant.sellingPrice), 99);
  assert.equal(updatedVariant.stockQty, 7);

  const offerLinks = await db
    .select({ variantId: offerItems.variantId })
    .from(offerItems)
    .where(eq(offerItems.offerId, ids.offerId));

  // Editing the variant in place must preserve its existing offer link.
  assert.ok(
    offerLinks.some((link) => link.variantId === ids.firstVariantId),
    "expected the edited variant to remain linked to the offer"
  );
});

serialTest("admin product upsert normalizes variant size whitespace before saving", async () => {
  const ids = await getBaselineIds();

  await db.delete(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        id: ids.productOneId,
        sku: "TEST-SKU-001",
        slug: "test-product-baseline-1",
        name: { ar: "منتج تجريبي 1", en: "Baseline Product 1" },
        description: { ar: "وصف", en: "Description" },
        keywords: ["test", "baseline"],
        imagePath: "/uploads/test-baseline.png",
        status: "active",
        categoryId: ids.leafCategoryId,
        variants: [{ id: ids.firstVariantId, size: "  100   ml  ", price: 99, stock: 7 }]
      })
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });

  const [updatedVariant] = await db
    .select({ sizeLabel: productVariants.sizeLabel })
    .from(productVariants)
    .where(eq(productVariants.id, ids.firstVariantId))
    .limit(1);

  assert.equal(updatedVariant?.sizeLabel, "100 ml");
});

serialTest("admin product upsert rejects removing a variant that is used by an offer", async () => {
  const ids = await getBaselineIds();

  // The baseline seed already links productOne's variant to the baseline offer.

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        id: ids.productOneId,
        sku: "TEST-SKU-001",
        slug: "test-product-baseline-1",
        name: { ar: "منتج تجريبي 1", en: "Baseline Product 1" },
        description: { ar: "وصف", en: "Description" },
        keywords: ["test", "baseline"],
        imagePath: "/uploads/test-baseline.png",
        status: "active",
        categoryId: ids.leafCategoryId,
        // Drop the offer-linked variant (no id matching the seed variant) while keeping the product active with a different new variant, so the request passes activation validation and reaches the offer-link guard.
        variants: [{ size: "250ml", price: 99, stock: 5 }]
      })
    });

    assert.equal(response.status, 409);
    assert.equal(response.json.reason, "linked-to-offers");
  });
});

serialTest("admin product toggle-status flips the persisted DB status", async () => {
  const ids = await getBaselineIds();

  const [before] = await db
    .select({ status: products.status })
    .from(products)
    .where(eq(products.id, ids.productOneId))
    .limit(1);

  assert.ok(before, "expected baseline product to exist");
  assert.equal(before.status, "active");

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/toggle-status`, {
      method: "POST",
      headers: {
        ...authHeaders
      }
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });

  const [afterFirstToggle] = await db
    .select({ status: products.status })
    .from(products)
    .where(eq(products.id, ids.productOneId))
    .limit(1);

  assert.ok(afterFirstToggle, "expected product after first toggle");
  assert.equal(afterFirstToggle.status, "inactive");

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/toggle-status`, {
      method: "POST",
      headers: {
        ...authHeaders
      }
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });

  const [afterSecondToggle] = await db
    .select({ status: products.status })
    .from(products)
    .where(eq(products.id, ids.productOneId))
    .limit(1);

  assert.ok(afterSecondToggle, "expected product after second toggle");
  assert.equal(afterSecondToggle.status, "active");
});

serialTest("admin variant stock update rejects mismatched product and variant ids", async () => {
  const ids = await getBaselineIds();

  const [before] = await db
    .select({ stockQty: productVariants.stockQty })
    .from(productVariants)
    .where(eq(productVariants.id, ids.secondVariantId))
    .limit(1);

  assert.ok(before, "expected baseline variant to exist");

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/variants/${ids.secondVariantId}/stock`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({ stock: 99 })
    });

    assert.equal(response.status, 404);
    assert.equal(response.json.message, "Variant not found");
  });

  const [after] = await db
    .select({ stockQty: productVariants.stockQty })
    .from(productVariants)
    .where(eq(productVariants.id, ids.secondVariantId))
    .limit(1);

  assert.equal(after?.stockQty, before.stockQty);
});

serialTest("admin products list includes soft-deleted products for ERP trash", async () => {
  const ids = await getBaselineIds();

  await db.update(products).set({ deletedAt: new Date() }).where(eq(products.id, ids.productOneId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      headers: {
        ...authHeaders
      }
    });

    assert.equal(response.status, 200);
    const deletedProduct = response.json.items.find((item: any) => item.id === ids.productOneId);
    assert.ok(deletedProduct, "expected soft-deleted product to be returned");
    assert.ok(deletedProduct.deletedAt, "expected soft-deleted product to expose deletedAt");
  });
});

serialTest("admin hard-delete removes product, variants, wishlists, and image file", async () => {
  const ids = await getBaselineIds();

  // Unlink the seed bundles so productOne is freely hard-deletable.
  await db.delete(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));
  await db.delete(collectionItems).where(eq(collectionItems.variantId, ids.firstVariantId));

  const uploadsDir = resolve(process.cwd(), "uploads");
  const fileName = `test-hard-delete-${ids.productOneId}.jpg`;
  const absolutePath = resolve(uploadsDir, fileName);
  const secondaryFileName = `test-hard-delete-secondary-${ids.productOneId}.jpg`;
  const secondaryAbsolutePath = resolve(uploadsDir, secondaryFileName);
  const sharedMediaFileName = `test-hard-delete-shared-media-${ids.productOneId}.jpg`;
  const sharedMediaAbsolutePath = resolve(uploadsDir, sharedMediaFileName);
  const sharedLegacyFileName = `test-hard-delete-shared-legacy-${ids.productOneId}.jpg`;
  const sharedLegacyAbsolutePath = resolve(uploadsDir, sharedLegacyFileName);
  await mkdir(uploadsDir, { recursive: true });
  await writeFile(absolutePath, "fake-image-bytes");
  await writeFile(secondaryAbsolutePath, "fake-secondary-image-bytes");
  await writeFile(sharedMediaAbsolutePath, "fake-shared-media-bytes");
  await writeFile(sharedLegacyAbsolutePath, "fake-shared-legacy-bytes");

  await db.update(products).set({ deletedAt: new Date(), imagePath: `/uploads/${fileName}` }).where(eq(products.id, ids.productOneId));
  await db.insert(entityMedia).values([
    { productId: ids.productOneId, mediaType: "image", url: `/uploads/${fileName}`, sortOrder: 1 },
    { productId: ids.productOneId, mediaType: "image", url: `http://localhost:4000/uploads/${secondaryFileName}`, sortOrder: 2 },
    { productId: ids.productOneId, mediaType: "image", url: `/uploads/${sharedMediaFileName}`, sortOrder: 3 },
    { productId: ids.productOneId, mediaType: "image", url: `/uploads/${sharedLegacyFileName}`, sortOrder: 4 },
    { productId: ids.productTwoId, mediaType: "image", url: `http://localhost:4000/uploads/${sharedMediaFileName}`, sortOrder: 99 }
  ]);
  await db.update(products).set({ imagePath: `/uploads/${sharedLegacyFileName}` }).where(eq(products.id, ids.productTwoId));
  await db.insert(wishlists).values({ customerId: ids.customerId, entityType: "product", entityId: ids.productOneId });

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });
    assert.equal(response.status, 204);
  });

  const remaining = await db.select({ id: products.id }).from(products).where(eq(products.id, ids.productOneId));
  assert.equal(remaining.length, 0, "expected product row to be gone");

  const remainingVariants = await db
    .select({ id: productVariants.id })
    .from(productVariants)
    .where(eq(productVariants.productId, ids.productOneId));
  assert.equal(remainingVariants.length, 0, "expected variants to cascade-delete");

  const remainingWishlists = await db
    .select({ id: wishlists.id })
    .from(wishlists)
    .where(and(eq(wishlists.entityType, "product"), eq(wishlists.entityId, ids.productOneId)));
  assert.equal(remainingWishlists.length, 0, "expected wishlist rows to be removed");

  await assert.rejects(access(absolutePath), "expected image file to be unlinked");
  await assert.rejects(access(secondaryAbsolutePath), "expected secondary media file to be unlinked");
  await access(sharedMediaAbsolutePath);
  await access(sharedLegacyAbsolutePath);
  await unlink(sharedMediaAbsolutePath);
  await unlink(sharedLegacyAbsolutePath);
});

serialTest("admin soft-delete rejects products whose variants are used by offers", async () => {
  const ids = await getBaselineIds();

  // The baseline seed already links productOne's variant to the baseline offer, so no extra offer_item is needed (and a duplicate would violate the offer_items (offer_id, variant_id) unique constraint).
  const [productBefore] = await db.select().from(products).where(eq(products.id, ids.productOneId));
  const [offerItemBefore] = await db.select().from(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });

    assert.equal(response.status, 409);
    assert.equal(response.json.reason, "linked-to-offers");
  });

  const [productAfter] = await db.select().from(products).where(eq(products.id, ids.productOneId));
  const [offerItemAfter] = await db.select().from(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));
  assert.deepEqual(productAfter, productBefore);
  assert.deepEqual(offerItemAfter, offerItemBefore);
});
