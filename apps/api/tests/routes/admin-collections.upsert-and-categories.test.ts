import assert from "node:assert/strict";

import test, { beforeEach } from "node:test";

import { access, mkdir, writeFile } from "node:fs/promises";

import { resolve } from "node:path";

import { and, asc, eq, or, sql } from "drizzle-orm";

import {
  categories,
  collectionItems,
  collections,
  entityMedia,
  entityOrderings,
  orderItems,
  orders,
  products,
  relatedItems,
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

function makeCollectionDraft(ids: Awaited<ReturnType<typeof getBaselineIds>>, overrides: Record<string, unknown>) {
  return {
    name: { ar: "اختبار", en: "Route Collection Draft" },
    price: 120,
    categoryId: ids.rootCategoryId,
    status: "inactive",
    items: [
      { variantId: ids.firstVariantId, qty: 1 },
      { variantId: ids.secondVariantId, qty: 2 }
    ],
    ...overrides
  };
}

serialTest("admin collection upsert creates a new collection when the payload has no id", async () => {
  const ids = await getBaselineIds();
  const slug = `route-collection-${Date.now()}`;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const createResponse = await request("/api/erp/collections", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        slug,
        name: { ar: "مجموعة اختبار", en: "Route Collection Test" },
        description: { ar: "وصف", en: "Description" },
        youtubeUrl: "https://www.youtube.com/watch?v=route-collection",
        imagePath: "/uploads/test-collection.png",
        media: [
          { type: "image", url: "/uploads/test-collection.png" },
          { type: "image", url: "/uploads/test-collection-detail.png" },
          { type: "video", url: "/uploads/test-collection-demo.mp4" }
        ],
        price: 120,
        categoryId: ids.rootCategoryId,
        status: "active",
        visibility: "visible",
        items: [
          { variantId: ids.firstVariantId, qty: 1 },
          { variantId: ids.secondVariantId, qty: 2 }
        ]
      })
    });

    assert.equal(createResponse.status, 200);
    assert.equal(createResponse.json.ok, true);

    const adminCollectionsResponse = await request("/api/erp/collections", {
      headers: { ...authHeaders }
    });
    assert.equal(adminCollectionsResponse.status, 200);
    const adminCollection = adminCollectionsResponse.json.items.find((collection: any) => collection.slug === slug);
    assert.equal(adminCollection.youtubeUrl, "https://www.youtube.com/watch?v=route-collection");
    assert.deepEqual(adminCollection.media, [
      { type: "image", arUrl: null, enUrl: "http://localhost:4000/uploads/test-collection.png" },
      { type: "image", arUrl: null, enUrl: "http://localhost:4000/uploads/test-collection-detail.png" },
      { type: "video", url: "http://localhost:4000/uploads/test-collection-demo.mp4" }
    ]);

    const storefrontCollectionsResponse = await request("/api/v1/collections");
    assert.equal(storefrontCollectionsResponse.status, 200);
    const storefrontCollection = storefrontCollectionsResponse.json.items.find((collection: any) => collection.slug === slug);
    assert.equal(storefrontCollection.youtubeUrl, adminCollection.youtubeUrl);
    assert.deepEqual(storefrontCollection.media, adminCollection.media);
  });

  const [createdCollection] = await db
    .select({
      id: collections.id,
      slug: collections.slug,
      arName: collections.arName,
      enName: collections.enName,
      youtubeUrl: collections.youtubeUrl,
      visibility: collections.visibility,
      categoryId: collections.categoryId
    })
    .from(collections)
    .where(eq(collections.slug, slug))
    .limit(1);

  assert.ok(createdCollection, "expected collection row to be inserted");
  assert.equal(createdCollection.arName, "مجموعة اختبار");
  assert.equal(createdCollection.enName, "Route Collection Test");
  assert.equal(createdCollection.youtubeUrl, "https://www.youtube.com/watch?v=route-collection");
  assert.equal(createdCollection.visibility, "visible");
  assert.equal(createdCollection.categoryId, ids.rootCategoryId);

  const createdItems = await db
    .select({
      variantId: collectionItems.variantId,
      qty: collectionItems.qty
    })
    .from(collectionItems)
    .where(eq(collectionItems.collectionId, createdCollection.id));

  assert.equal(createdItems.length, 2);
  assert.deepEqual(
    createdItems
      .map((item) => ({ variantId: item.variantId, qty: item.qty }))
      .sort((a, b) => a.variantId - b.variantId),
    [
      { variantId: ids.firstVariantId, qty: 1 },
      { variantId: ids.secondVariantId, qty: 2 }
    ].sort((a, b) => a.variantId - b.variantId)
  );
});

serialTest("admin collection upsert rejects a price at or above the sum of its parts", async () => {
  const ids = await getBaselineIds();
  const slug = `route-collection-too-pricey-${Date.now()}`;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);

    // Parts total 35 + 55 = 90; pricing the collection at 90 saves nothing.
    const response = await request("/api/erp/collections", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        slug,
        name: { ar: "مجموعة غالية", en: "Too Pricey Collection" },
        description: { ar: "", en: "" },
        imagePath: "/uploads/test-collection.png",
        price: 90,
        categoryId: ids.rootCategoryId,
        status: "active",
        visibility: "visible",
        items: [
          { variantId: ids.firstVariantId, qty: 1 },
          { variantId: ids.secondVariantId, qty: 1 }
        ]
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "price-not-below-original");
  });

  const leaked = await db
    .select({ id: collections.id })
    .from(collections)
    .where(eq(collections.slug, slug));
  assert.equal(leaked.length, 0);
});

serialTest("admin collection upsert rejects non-numeric prices", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/collections", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        slug: `route-collection-invalid-price-${Date.now()}`,
        name: { ar: "مجموعة سعر غير صالح", en: "Invalid Price Collection" },
        description: { ar: "", en: "" },
        imagePath: "/uploads/test-collection.png",
        price: "not-a-number",
        categoryId: ids.rootCategoryId,
        status: "active",
        visibility: "visible",
        items: [{ variantId: ids.firstVariantId, qty: 1 }]
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "invalid-fixed-price");
  });
});

serialTest("admin collection upsert persists mirrored related links", async () => {
  const ids = await getBaselineIds();
  const slug = `route-collection-related-${Date.now()}`;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const createResponse = await request("/api/erp/collections", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        slug,
        name: { ar: "مجموعة مرتبطة", en: "Related Collection" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-collection.png",
        price: 80,
        categoryId: ids.rootCategoryId,
        status: "active",
        visibility: "visible",
        items: [
          { variantId: ids.firstVariantId, qty: 1 },
          { variantId: ids.secondVariantId, qty: 1 }
        ],
        relatedItems: [{ type: "product", id: ids.productOneId }]
      })
    });

    assert.equal(createResponse.status, 200);
    assert.equal(createResponse.json.ok, true);
  });

  const [created] = await db.select({ id: collections.id }).from(collections).where(eq(collections.slug, slug)).limit(1);
  assert.ok(created, "expected created collection to exist");

  const collectionLinks = await db
    .select({ targetType: relatedItems.targetType, targetId: relatedItems.targetId, rank: relatedItems.rank })
    .from(relatedItems)
    .where(and(eq(relatedItems.sourceType, "collection"), eq(relatedItems.sourceId, created.id)))
    .orderBy(asc(relatedItems.id));
  const productLinks = await db
    .select({ targetType: relatedItems.targetType, targetId: relatedItems.targetId, rank: relatedItems.rank })
    .from(relatedItems)
    .where(and(eq(relatedItems.sourceType, "product"), eq(relatedItems.sourceId, ids.productOneId)))
    .orderBy(asc(relatedItems.id));

  assert.deepEqual(collectionLinks, [{ targetType: "product", targetId: ids.productOneId, rank: 1 }]);
  assert.deepEqual(productLinks, [{ targetType: "collection", targetId: created.id, rank: 1 }]);
});

serialTest("admin collection upsert rejects variants outside the selected category", async () => {
  const ids = await getBaselineIds();

  const [hairCategory] = await db
    .insert(categories)
    .values({
      slug: `hair-care-${Date.now()}`,
      arName: "العناية بالشعر",
      enName: "Hair Care",
      isLeaf: true
    })
    .$returningId();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/collections", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        slug: `route-collection-invalid-${Date.now()}`,
        name: { ar: "مجموعة خاطئة", en: "Invalid Collection" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-collection.png",
        price: 149,
        categoryId: hairCategory.id,
        status: "active",
        visibility: "visible",
        items: [
          { variantId: ids.firstVariantId, qty: 1 },
          { variantId: ids.secondVariantId, qty: 1 }
        ]
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "collection-item-category-mismatch");
  });
});

serialTest("admin collection upsert accepts variants from descendant categories when the selected category is a parent", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/collections", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        slug: `route-collection-parent-${Date.now()}`,
        name: { ar: "مجموعة قسم أب", en: "Parent Category Collection" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-collection.png",
        price: 80,
        categoryId: ids.rootCategoryId,
        status: "active",
        visibility: "visible",
        items: [
          { variantId: ids.firstVariantId, qty: 1 },
          { variantId: ids.secondVariantId, qty: 1 }
        ]
      })
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });
});

serialTest("admin collection upsert rejects non-root categories", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/collections", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        slug: `route-collection-leaf-${Date.now()}`,
        name: { ar: "مجموعة قسم فرعي", en: "Leaf Category Collection" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-collection.png",
        price: 80,
        categoryId: ids.leafCategoryId,
        status: "active",
        visibility: "visible",
        items: [
          { variantId: ids.firstVariantId, qty: 1 },
          { variantId: ids.secondVariantId, qty: 1 }
        ]
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "collection-category-must-be-root");
  });
});

serialTest("admin collection detail returns a related-items array for editing", async () => {
  const ids = await getBaselineIds();

  const [created] = await db
    .insert(collections)
    .values({
      slug: `detail-collection-${Date.now()}`,
      arName: "مجموعة تفاصيل",
      enName: "Detail Collection",
      fixedPrice: sql`120`,
      categoryId: ids.rootCategoryId,
      status: "active",
      visibility: "visible"
    })
    .$returningId();

  await db.insert(collectionItems).values([
    { collectionId: created.id, variantId: ids.firstVariantId, qty: 1 },
    { collectionId: created.id, variantId: ids.secondVariantId, qty: 1 }
  ]);

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/collections/${created.id}`, {
      headers: { ...authHeaders }
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.id, created.id);
    assert.ok(Array.isArray(response.json.relatedItems));
  });
});
