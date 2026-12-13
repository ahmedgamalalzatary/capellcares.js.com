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

serialTest("admin collection permanent delete removes a trashed collection and its dependent data", async () => {
  const ids = await getBaselineIds();
  const uploadsDir = resolve(process.cwd(), "uploads");
  const fileName = `test-hard-delete-collection-${ids.collectionId}.jpg`;
  const absolutePath = resolve(uploadsDir, fileName);
  await mkdir(uploadsDir, { recursive: true });
  await writeFile(absolutePath, "fake-collection-image-bytes");

  await db.update(collections).set({ deletedAt: new Date() }).where(eq(collections.id, ids.collectionId));
  await db.insert(entityMedia).values({
    collectionId: ids.collectionId,
    mediaType: "image",
    url: `http://localhost:4000/uploads/${fileName}`,
    sortOrder: 1
  });
  await db.insert(wishlists).values({ customerId: ids.customerId, entityType: "collection", entityId: ids.collectionId });
  await db.insert(relatedItems).values({
    sourceType: "product",
    sourceId: ids.productOneId,
    targetType: "collection",
    targetId: ids.collectionId,
    rank: 0
  });

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/collections/${ids.collectionId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });
    assert.equal(response.status, 204);
  });

  assert.equal((await db.select().from(collections).where(eq(collections.id, ids.collectionId))).length, 0);
  assert.equal((await db.select().from(collectionItems).where(eq(collectionItems.collectionId, ids.collectionId))).length, 0);
  assert.equal((await db.select().from(wishlists).where(and(eq(wishlists.entityType, "collection"), eq(wishlists.entityId, ids.collectionId)))).length, 0);
  assert.equal((await db.select().from(relatedItems).where(or(
    and(eq(relatedItems.sourceType, "collection"), eq(relatedItems.sourceId, ids.collectionId)),
    and(eq(relatedItems.targetType, "collection"), eq(relatedItems.targetId, ids.collectionId))
  ))).length, 0);
  assert.equal((await db.select().from(entityOrderings).where(or(
    and(eq(entityOrderings.entityType, "collection"), eq(entityOrderings.entityId, ids.collectionId)),
    and(eq(entityOrderings.scopeType, "collection"), eq(entityOrderings.scopeId, ids.collectionId))
  ))).length, 0);
  await assert.rejects(access(absolutePath), "expected collection media file to be unlinked");
});

serialTest("admin collection permanent delete rejects collections referenced by orders", async () => {
  const ids = await getBaselineIds();
  const [order] = await db.insert(orders).values({
    orderCode: `COL-HARD-${Date.now()}`,
    customerType: "registered",
    customerId: ids.customerId,
    fullName: "Seed Customer",
    phone: "01012345678",
    email: "seed-customer@capella.test",
    governorate: "Cairo",
    cityArea: "Nasr City",
    addressLine: "Street 10",
    buildingApartment: "Building 4",
    paymentMethod: "cod",
    paymentStatus: "accepted",
    totalAmount: "65.00"
  }).$returningId();
  await db.insert(orderItems).values({
    orderId: order.id,
    itemType: "collection",
    collectionId: ids.collectionId,
    qty: 1,
    unitPrice: "65.00",
    lineTotal: "65.00"
  });
  await db.update(collections).set({ deletedAt: new Date() }).where(eq(collections.id, ids.collectionId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/collections/${ids.collectionId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });
    assert.equal(response.status, 409);
    assert.equal(response.json.reason, "linked-to-orders");
  });

  const [persistedCollection] = await db
    .select({ id: collections.id })
    .from(collections)
    .where(eq(collections.id, ids.collectionId));
  const [persistedOrderItem] = await db
    .select({ id: orderItems.id })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, order.id), eq(orderItems.collectionId, ids.collectionId)));
  assert.ok(persistedCollection, "expected the referenced collection to remain");
  assert.ok(persistedOrderItem, "expected the collection order item to remain");
});

serialTest("admin collection permanent delete returns not-in-trash for active collections", async () => {
  const ids = await getBaselineIds();
  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/collections/${ids.collectionId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });
    assert.equal(response.status, 404);
    assert.equal(response.json.reason, "not-in-trash");
  });
});

serialTest("admin collection upsert preserves an existing media gallery when media is omitted", async () => {
  const ids = await getBaselineIds();
  const existingMedia = [
    { collectionId: ids.collectionId, mediaType: "image" as const, url: "/uploads/existing-collection.jpg", sortOrder: 1 },
    { collectionId: ids.collectionId, mediaType: "video" as const, url: "/uploads/existing-collection.mp4", sortOrder: 2 }
  ];
  await db.delete(entityMedia).where(eq(entityMedia.collectionId, ids.collectionId));
  await db.insert(entityMedia).values(existingMedia);
  await db.update(collections).set({ imagePath: existingMedia[0].url }).where(eq(collections.id, ids.collectionId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/collections", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        id: ids.collectionId,
        slug: "test-collection-baseline",
        name: { ar: "مجموعة محدثة", en: "Updated Collection" },
        description: { ar: "", en: "Updated" },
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
  });

  const rows = await db
    .select({ mediaType: entityMedia.mediaType, url: entityMedia.url, sortOrder: entityMedia.sortOrder })
    .from(entityMedia)
    .where(eq(entityMedia.collectionId, ids.collectionId))
    .orderBy(asc(entityMedia.sortOrder));
  const [collection] = await db
    .select({ imagePath: collections.imagePath })
    .from(collections)
    .where(eq(collections.id, ids.collectionId));

  assert.deepEqual(rows, existingMedia.map(({ mediaType, url, sortOrder }) => ({ mediaType, url, sortOrder })));
  assert.equal(collection?.imagePath, existingMedia[0].url);
});

serialTest("admin collection revalidation includes related product slugs for collection members", async () => {
  const ids = await getBaselineIds();
  const slug = `route-collection-webhook-${Date.now()}`;
  const originalFetch = globalThis.fetch;
  const originalNodeEnv = process.env.NODE_ENV;
  const calls: Array<{ input: string; init?: RequestInit }> = [];

  process.env.NODE_ENV = "development";
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/api/revalidate")) {
      calls.push({ input: url, init });
      return new Response(null, { status: 200 });
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  try {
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
          name: { ar: "مجموعة ويب هوك", en: "Webhook Collection" },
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

      assert.equal(createResponse.status, 200);
      assert.equal(createResponse.json.ok, true);
    });
  } finally {
    globalThis.fetch = originalFetch;
    process.env.NODE_ENV = originalNodeEnv;
  }

  const productRows = await db
    .select({ slug: products.slug })
    .from(products)
    .where(and(eq(products.categoryId, ids.leafCategoryId), sql`${products.slug} in ('test-product-baseline-1', 'test-product-baseline-2')`));

  assert.equal(calls.length, 1);
  const payload = JSON.parse(String(calls[0]?.init?.body));
  assert.equal(payload.entity, "collection");
  assert.equal(payload.slug, slug);
  assert.deepEqual([...payload.relatedProductSlugs].sort(), productRows.map((row) => row.slug).sort());
});

serialTest("admin collection upsert persists a dedicated hover image per language", async () => {
  const ids = await getBaselineIds();
  const slug = `route-collection-hover-${Date.now()}`;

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
        name: { ar: "مجموعة hover", en: "Hover Collection" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-collection.png",
        media: [{ type: "image", url: "/uploads/test-collection.png" }],
        price: 120,
        categoryId: ids.rootCategoryId,
        status: "active",
        visibility: "visible",
        items: [
          { variantId: ids.firstVariantId, qty: 1 },
          { variantId: ids.secondVariantId, qty: 2 }
        ],
        arHoverImagePath: "/uploads/route-collection-hover-ar.jpg",
        enHoverImagePath: "/uploads/route-collection-hover-en.jpg"
      })
    });

    assert.equal(createResponse.status, 200);
    assert.equal(createResponse.json.ok, true);

    const adminCollectionsResponse = await request("/api/erp/collections", {
      headers: { ...authHeaders }
    });
    const adminCollection = adminCollectionsResponse.json.items.find((collection: any) => collection.slug === slug);
    assert.equal(adminCollection.hoverImagePath, "http://localhost:4000/uploads/route-collection-hover-en.jpg");
    assert.equal(adminCollection.arHoverImagePath, "http://localhost:4000/uploads/route-collection-hover-ar.jpg");
    assert.equal(adminCollection.enHoverImagePath, "http://localhost:4000/uploads/route-collection-hover-en.jpg");

    const storefrontCollectionsResponse = await request("/api/v1/collections");
    const storefrontCollection = storefrontCollectionsResponse.json.items.find((collection: any) => collection.slug === slug);
    assert.equal(storefrontCollection.hoverImagePath, "http://localhost:4000/uploads/route-collection-hover-ar.jpg");
  });

  const [created] = await db
    .select({
      hoverImagePath: collections.hoverImagePath,
      arHoverImagePath: collections.arHoverImagePath
    })
    .from(collections)
    .where(eq(collections.slug, slug))
    .limit(1);

  assert.deepEqual(created, {
    hoverImagePath: "/uploads/route-collection-hover-en.jpg",
    arHoverImagePath: "/uploads/route-collection-hover-ar.jpg"
  });
});

serialTest("admin collection upsert preserves an explicitly missing English hover image", async () => {
  const ids = await getBaselineIds();
  const slug = `route-collection-hover-ar-only-${Date.now()}`;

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
        name: { ar: "مجموعة hover عربية", en: "Arabic Hover Collection" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-collection.png",
        media: [{ type: "image", url: "/uploads/test-collection.png" }],
        price: 120,
        categoryId: ids.rootCategoryId,
        status: "active",
        visibility: "visible",
        items: [
          { variantId: ids.firstVariantId, qty: 1 },
          { variantId: ids.secondVariantId, qty: 2 }
        ],
        hoverImagePath: "/uploads/route-collection-hover-ar-only.jpg",
        arHoverImagePath: "/uploads/route-collection-hover-ar-only.jpg",
        enHoverImagePath: null
      })
    });

    assert.equal(createResponse.status, 200);
  });

  const [created] = await db
    .select({
      hoverImagePath: collections.hoverImagePath,
      arHoverImagePath: collections.arHoverImagePath
    })
    .from(collections)
    .where(eq(collections.slug, slug))
    .limit(1);

  assert.deepEqual(created, {
    hoverImagePath: null,
    arHoverImagePath: "/uploads/route-collection-hover-ar-only.jpg"
  });
});
