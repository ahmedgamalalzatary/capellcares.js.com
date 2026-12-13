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

serialTest("admin product upsert rejects activating a product with no variants", async () => {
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
        sku: "ROUTE-NO-VARIANTS",
        name: { ar: "بدون variants", en: "No Variants" },
        keywords: ["test"],
        imagePath: "/uploads/test.jpg",
        status: "active",
        categoryId: ids.leafCategoryId,
        variants: []
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "cannot-activate-incomplete-product");
  });
});

serialTest("admin product upsert rejects activating a product with no keywords", async () => {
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
        sku: "ROUTE-NO-KEYWORDS",
        name: { ar: "بدون كلمات", en: "No Keywords" },
        keywords: [],
        imagePath: "/uploads/test.jpg",
        status: "active",
        categoryId: ids.leafCategoryId,
        variants: [{ size: "100ml", price: 250, stock: 10 }]
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "cannot-activate-incomplete-product");
  });
});

serialTest("admin product upsert rejects activating a product with no image", async () => {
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
        sku: "ROUTE-NO-IMAGE",
        name: { ar: "بدون صورة", en: "No Image" },
        keywords: ["test"],
        status: "active",
        categoryId: ids.leafCategoryId,
        variants: [{ size: "100ml", price: 250, stock: 10 }]
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "cannot-activate-incomplete-product");
  });
});

serialTest("admin product upsert derives an active product image from normalized media", async () => {
  const ids = await getBaselineIds();
  const payload = makeCompleteProduct(ids.leafCategoryId);
  delete (payload as { imagePath?: string }).imagePath;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        ...payload,
        sku: "ROUTE-ACTIVE-MEDIA-IMAGE",
        media: [{ type: "image", url: "/uploads/from-media.jpg" }]
      })
    });
    assert.equal(response.status, 200);
  });

  const [created] = await db
    .select({ imagePath: products.imagePath })
    .from(products)
    .where(eq(products.sku, "ROUTE-ACTIVE-MEDIA-IMAGE"));
  assert.equal(created?.imagePath, "/uploads/from-media.jpg");
});

serialTest("admin product upsert keeps Arabic-only media active without storing it as English", async () => {
  const ids = await getBaselineIds();
  const payload = makeCompleteProduct(ids.leafCategoryId);
  delete (payload as { imagePath?: string }).imagePath;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const createResponse = await request("/api/erp/products", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        ...payload,
        sku: "ROUTE-ACTIVE-AR-MEDIA",
        imagePath: "/uploads/ar-only.jpg",
        media: [{ type: "image", arUrl: "/uploads/ar-only.jpg", enUrl: null }]
      })
    });
    assert.equal(createResponse.status, 200);

    const [created] = await db
      .select({ id: products.id, imagePath: products.imagePath })
      .from(products)
      .where(eq(products.sku, "ROUTE-ACTIVE-AR-MEDIA"));
    assert.ok(created);
    assert.equal(created.imagePath, null);

    const updateResponse = await request("/api/erp/products", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        ...payload,
        id: created.id,
        sku: "ROUTE-ACTIVE-AR-MEDIA"
      })
    });
    assert.equal(updateResponse.status, 200);
  });
});

serialTest("admin product upsert preserves an active product image when image fields are omitted", async () => {
  const ids = await getBaselineIds();
  const payload = {
    ...makeCompleteProduct(ids.leafCategoryId),
    media: [
      { type: "image" as const, url: "/uploads/primary.jpg" },
      { type: "image" as const, url: "/uploads/secondary.jpg" },
      { type: "video" as const, url: "/uploads/demo.mp4" }
    ]
  };

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const createResponse = await request("/api/erp/products", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    assert.equal(createResponse.status, 200);

    const [created] = await db
      .select({ id: products.id, imagePath: products.imagePath })
      .from(products)
      .where(eq(products.sku, payload.sku));
    assert.ok(created);

    const updateResponse = await request("/api/erp/products", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({ ...payload, id: created.id, imagePath: undefined, media: undefined })
    });
    assert.equal(updateResponse.status, 200);

    const [updated] = await db
      .select({ imagePath: products.imagePath })
      .from(products)
      .where(eq(products.id, created.id));
    assert.equal(updated?.imagePath, created.imagePath);

    const mediaRows = await db
      .select({ type: entityMedia.mediaType, url: entityMedia.url })
      .from(entityMedia)
      .where(eq(entityMedia.productId, created.id))
      .orderBy(asc(entityMedia.sortOrder));
    assert.deepEqual(mediaRows, payload.media);
  });
});

serialTest("admin product upsert rejects activating a product missing the English name", async () => {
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
        sku: "ROUTE-NO-EN",
        name: { ar: "بدون انجليزي" },
        keywords: ["test"],
        imagePath: "/uploads/test.jpg",
        status: "active",
        categoryId: ids.leafCategoryId,
        variants: [{ size: "100ml", price: 250, stock: 10 }]
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "cannot-activate-incomplete-product");
  });
});

serialTest("admin product upsert rejects activating a product missing the Arabic name", async () => {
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
        sku: "ROUTE-NO-AR",
        name: { en: "No Arabic" },
        keywords: ["test"],
        imagePath: "/uploads/test.jpg",
        status: "active",
        categoryId: ids.leafCategoryId,
        variants: [{ size: "100ml", price: 250, stock: 10 }]
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "cannot-activate-incomplete-product");
  });
});

serialTest("admin product upsert allows an incomplete product when status is inactive", async () => {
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
        sku: "ROUTE-INACTIVE-INCOMPLETE",
        name: { ar: "غير نشط", en: "Inactive" },
        status: "inactive",
        categoryId: ids.leafCategoryId,
        variants: []
      })
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });
});

serialTest("admin product upsert activates a complete product successfully", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify(makeCompleteProduct(ids.leafCategoryId))
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });
});

serialTest("admin product upsert persists a variant discount for a targeted variant", async () => {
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
        variants: [
          {
            id: ids.firstVariantId,
            size: "100ml",
            price: 35,
            stock: 10,
            discount: {
              type: "percentage",
              value: 20,
              startsAt: "2026-06-01T00:00:00.000Z",
              endsAt: "2026-06-30T23:59:59.000Z",
              status: "active"
            }
          }
        ]
      })
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });

  const [discount] = await db
    .select({
      variantId: variantDiscounts.variantId,
      type: variantDiscounts.type,
      value: variantDiscounts.value,
      status: variantDiscounts.status
    })
    .from(variantDiscounts)
    .where(eq(variantDiscounts.variantId, ids.firstVariantId))
    .limit(1);

  assert.equal(discount?.variantId, ids.firstVariantId);
  assert.equal(discount?.type, "percentage");
  assert.equal(Number(discount?.value), 20);
  assert.equal(discount?.status, "active");
});

serialTest("admin product upsert rejects a fixed discount that would zero out or exceed the variant price", async () => {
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
        variants: [
          {
            id: ids.firstVariantId,
            size: "100ml",
            price: 35,
            stock: 10,
            discount: {
              type: "fixed",
              value: 35,
              startsAt: "2026-06-01T00:00:00.000Z",
              endsAt: "2026-06-30T23:59:59.000Z",
              status: "active"
            }
          }
        ]
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "invalid-variant-discount");
  });
});

serialTest("admin product discount update preserves an existing discount when the request omits the discount field", async () => {
  const ids = await getBaselineIds();

  await db.insert(variantDiscounts).values({
    variantId: ids.firstVariantId,
    type: "percentage",
    value: "20.00",
    startsAt: new Date("2026-06-01T00:00:00.000Z"),
    endsAt: new Date("2026-06-30T23:59:59.000Z"),
    status: "active"
  });

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/discount`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        variants: [{ id: ids.firstVariantId }]
      })
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });

  const [discount] = await db
    .select({
      variantId: variantDiscounts.variantId,
      type: variantDiscounts.type,
      value: variantDiscounts.value,
      status: variantDiscounts.status
    })
    .from(variantDiscounts)
    .where(eq(variantDiscounts.variantId, ids.firstVariantId))
    .limit(1);

  assert.equal(discount?.variantId, ids.firstVariantId);
  assert.equal(discount?.type, "percentage");
  assert.equal(Number(discount?.value), 20);
  assert.equal(discount?.status, "active");
});

serialTest("admin product discount update validates fixed discounts against the persisted variant price", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/discount`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        variants: [{
          id: ids.firstVariantId,
          price: 999,
          discount: {
            type: "fixed",
            value: 35,
            startsAt: "2026-06-01T00:00:00.000Z",
            endsAt: "2026-06-30T23:59:59.000Z",
            status: "active"
          }
        }]
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "invalid-variant-discount");
  });
});

serialTest("admin product upsert persists ordered media and a dedicated hover image separately", async () => {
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
        sku: "ROUTE-MEDIA-COMPLETE",
        arHoverImagePath: "/uploads/route-hover-ar.jpg",
        enHoverImagePath: "/uploads/route-hover-en.jpg",
        media: [
          { type: "image", arUrl: "/uploads/route-primary-ar.jpg", enUrl: "/uploads/route-primary-en.jpg" },
          { type: "image", arUrl: null, enUrl: "/uploads/route-gallery-secondary.jpg" },
          { type: "video", url: "/uploads/route-demo.mp4" }
        ]
      })
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
  });

  const [created] = await db
    .select({
      id: products.id,
      imagePath: products.imagePath,
      hoverImagePath: products.hoverImagePath,
      arHoverImagePath: products.arHoverImagePath
    })
    .from(products)
    .where(eq(products.sku, "ROUTE-MEDIA-COMPLETE"))
    .limit(1);

  assert.ok(created, "expected created product to exist");
  assert.equal(created.imagePath, "/uploads/route-primary-en.jpg");
  assert.equal(created.hoverImagePath, "/uploads/route-hover-en.jpg");
  assert.equal(created.arHoverImagePath, "/uploads/route-hover-ar.jpg");

  const mediaRows = await db
    .select({
      mediaType: entityMedia.mediaType,
      url: entityMedia.url,
      arUrl: entityMedia.arUrl,
      sortOrder: entityMedia.sortOrder
    })
    .from(entityMedia)
    .where(eq(entityMedia.productId, created.id))
    .orderBy(asc(entityMedia.sortOrder));

  assert.deepEqual(mediaRows, [
    { mediaType: "image", url: "/uploads/route-primary-en.jpg", arUrl: "/uploads/route-primary-ar.jpg", sortOrder: 1 },
    { mediaType: "image", url: "/uploads/route-gallery-secondary.jpg", arUrl: null, sortOrder: 2 },
    { mediaType: "video", url: "/uploads/route-demo.mp4", arUrl: null, sortOrder: 3 }
  ]);
});
