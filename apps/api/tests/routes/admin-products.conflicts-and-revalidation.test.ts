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

serialTest("admin soft-delete rejects products whose variants are used by collections", async () => {
  const ids = await getBaselineIds();
  await db.delete(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));
  const [productBefore] = await db.select().from(products).where(eq(products.id, ids.productOneId));
  const [collectionItemBefore] = await db.select().from(collectionItems).where(eq(collectionItems.variantId, ids.firstVariantId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });

    assert.equal(response.status, 409);
    assert.equal(response.json.reason, "linked-to-collections");
  });

  const [productAfter] = await db.select().from(products).where(eq(products.id, ids.productOneId));
  const [collectionItemAfter] = await db.select().from(collectionItems).where(eq(collectionItems.variantId, ids.firstVariantId));
  assert.deepEqual(productAfter, productBefore);
  assert.deepEqual(collectionItemAfter, collectionItemBefore);
});

serialTest("admin hard-delete rejects products whose variants are used by offers", async () => {
  const ids = await getBaselineIds();

  // Baseline seed already links productOne's variant to the baseline offer (a duplicate offer_item would violate the new unique constraint).
  await db.update(products).set({ deletedAt: new Date() }).where(eq(products.id, ids.productOneId));
  const [productBefore] = await db.select().from(products).where(eq(products.id, ids.productOneId));
  const [offerItemBefore] = await db.select().from(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/permanent`, {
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

serialTest("admin hard-delete rejects products whose variants are used by collections", async () => {
  const ids = await getBaselineIds();
  await db.delete(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));
  await db.update(products).set({ deletedAt: new Date() }).where(eq(products.id, ids.productOneId));
  const [productBefore] = await db.select().from(products).where(eq(products.id, ids.productOneId));
  const [collectionItemBefore] = await db.select().from(collectionItems).where(eq(collectionItems.variantId, ids.firstVariantId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });

    assert.equal(response.status, 409);
    assert.equal(response.json.reason, "linked-to-collections");
  });

  const [productAfter] = await db.select().from(products).where(eq(products.id, ids.productOneId));
  const [collectionItemAfter] = await db.select().from(collectionItems).where(eq(collectionItems.variantId, ids.firstVariantId));
  assert.deepEqual(productAfter, productBefore);
  assert.deepEqual(collectionItemAfter, collectionItemBefore);
});

serialTest("admin hard-delete rejects products whose variants are referenced by orders", async () => {
  const ids = await getBaselineIds();
  await db.delete(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));
  await db.delete(collectionItems).where(eq(collectionItems.variantId, ids.firstVariantId));
  const [order] = await db.insert(orders).values({
    orderCode: `PROD-HARD-${Date.now()}`,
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
    totalAmount: "35.00"
  }).$returningId();
  await db.insert(orderItems).values({
    orderId: order.id,
    itemType: "product_variant",
    variantId: ids.firstVariantId,
    qty: 1,
    unitPrice: "35.00",
    lineTotal: "35.00"
  });
  await db.update(products).set({ deletedAt: new Date() }).where(eq(products.id, ids.productOneId));
  const [productBefore] = await db.select().from(products).where(eq(products.id, ids.productOneId));
  const [orderItemBefore] = await db
    .select()
    .from(orderItems)
    .where(and(eq(orderItems.orderId, order.id), eq(orderItems.variantId, ids.firstVariantId)));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });
    assert.equal(response.status, 409);
    assert.equal(response.json.reason, "linked-to-orders");
  });

  const [productAfter] = await db.select().from(products).where(eq(products.id, ids.productOneId));
  const [orderItemAfter] = await db
    .select()
    .from(orderItems)
    .where(and(eq(orderItems.orderId, order.id), eq(orderItems.variantId, ids.firstVariantId)));
  assert.deepEqual(productAfter, productBefore);
  assert.deepEqual(orderItemAfter, orderItemBefore);
});

serialTest("admin hard-delete on a product that is not soft-deleted returns 404 and leaves data intact", async () => {
  const ids = await getBaselineIds();

  // Keep the seed collection link to prove the trash check runs before dependency checks.
  await db.delete(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });
    assert.equal(response.status, 404);
    assert.equal(response.json.reason, "not-in-trash");
  });

  const [stillThere] = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, ids.productOneId))
    .limit(1);
  assert.ok(stillThere, "expected product to still exist");
});

serialTest("admin hard-delete tolerates a missing image file", async () => {
  const ids = await getBaselineIds();
  // Unlink the seed bundles so productOne is freely hard-deletable.
  await db.delete(offerItems).where(eq(offerItems.variantId, ids.firstVariantId));
  await db.delete(collectionItems).where(eq(collectionItems.variantId, ids.firstVariantId));
  await db.update(products).set({ deletedAt: new Date(), imagePath: "/uploads/does-not-exist.jpg" }).where(eq(products.id, ids.productOneId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/products/${ids.productOneId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });
    assert.equal(response.status, 204);
  });

  const remaining = await db.select({ id: products.id }).from(products).where(eq(products.id, ids.productOneId));
  assert.equal(remaining.length, 0);
});

serialTest("admin product revalidation includes both old and new category paths when a product moves categories", async () => {
  const ids = await getBaselineIds();
  const originalFetch = globalThis.fetch;
  const originalNodeEnv = process.env.NODE_ENV;
  const calls: Array<{ input: string; init?: RequestInit }> = [];

  const targetRootSlug = `hair-care-${Date.now()}`;
  const targetLeafSlug = `hair-mask-${Date.now()}`;
  const [targetRoot] = await db.insert(categories).values({
    slug: targetRootSlug,
    arName: "العناية بالشعر",
    enName: "Hair Care",
    isLeaf: false
  }).$returningId();
  const [targetLeaf] = await db.insert(categories).values({
    slug: targetLeafSlug,
    arName: "ماسك الشعر",
    enName: "Hair Mask",
    isLeaf: true,
    parentId: targetRoot.id
  }).$returningId();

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
          categoryId: targetLeaf.id,
          variants: [{ id: ids.firstVariantId, size: "100ml", price: 99, stock: 7 }]
        })
      });

      assert.equal(response.status, 200);
      assert.equal(response.json.ok, true);
    });
  } finally {
    globalThis.fetch = originalFetch;
    process.env.NODE_ENV = originalNodeEnv;
  }

  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
    entity: "product",
    slug: "test-product-baseline-1",
    categorySlugs: ["body-care", "body-lotion", targetRootSlug, targetLeafSlug]
  });
});

serialTest("admin product revalidation includes the previous slug when a product slug changes", async () => {
  const ids = await getBaselineIds();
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
      const response = await request("/api/erp/products", {
        method: "POST",
        headers: {
          ...authHeaders,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          id: ids.productOneId,
          sku: "TEST-SKU-001",
          slug: "renamed-product",
          name: { ar: "منتج تجريبي 1", en: "Baseline Product 1" },
          description: { ar: "وصف", en: "Description" },
          keywords: ["test", "baseline"],
          imagePath: "/uploads/test-baseline.png",
          status: "active",
          categoryId: ids.leafCategoryId,
          variants: [{ id: ids.firstVariantId, size: "100ml", price: 99, stock: 7 }]
        })
      });

      assert.equal(response.status, 200);
      assert.equal(response.json.ok, true);
    });
  } finally {
    globalThis.fetch = originalFetch;
    process.env.NODE_ENV = originalNodeEnv;
  }

  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
    entity: "product",
    slug: "renamed-product",
    previousSlug: "test-product-baseline-1",
    categorySlugs: ["body-care", "body-lotion"]
  });
});

serialTest("admin product create rejects a slug still held by a trashed product with a clear conflict", async () => {
  const ids = await getBaselineIds();
  await db.update(products).set({ deletedAt: new Date() }).where(eq(products.id, ids.productOneId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        ...makeCompleteProduct(ids.leafCategoryId),
        sku: "ROUTE-SLUG-CONFLICT",
        slug: "test-product-baseline-1",
        status: "inactive"
      })
    });

    assert.equal(response.status, 409);
    assert.deepEqual(response.json, { ok: false, reason: "product-slug-conflict" });
  });
});

serialTest("admin product create rejects an SKU already used by another product with a clear conflict", async () => {
  const ids = await getBaselineIds();
  const [baseline] = await db.select({ sku: products.sku }).from(products).where(eq(products.id, ids.productOneId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        ...makeCompleteProduct(ids.leafCategoryId),
        sku: baseline!.sku,
        slug: "route-sku-conflict",
        status: "inactive"
      })
    });

    assert.equal(response.status, 409);
    assert.deepEqual(response.json, { ok: false, reason: "product-sku-conflict" });
  });
});

serialTest("admin product create ignores a blank SKU instead of reporting a conflict against another blank one", async () => {
  const ids = await getBaselineIds();
  // A row left behind with a blank SKU must not make every later blank-SKU save look like a clash.
  await db.update(products).set({ sku: "" }).where(eq(products.id, ids.productTwoId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/products", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        ...makeCompleteProduct(ids.leafCategoryId),
        sku: "",
        slug: "route-blank-sku-save",
        status: "inactive"
      })
    });

    assert.notEqual(response.status, 409);
  });
});

serialTest("admin product upsert gives each Arabic-only draft its own temporary slug and switches to the English slug once named", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const saveDraft = (body: Record<string, unknown>) => request("/api/erp/products", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({ categoryId: ids.leafCategoryId, status: "inactive", variants: [], ...body })
    });

    assert.equal((await saveDraft({ sku: "ROUTE-AR-DRAFT-1", slug: "", name: { ar: "مسودة 1", en: "" } })).status, 200);
    assert.equal((await saveDraft({ sku: "ROUTE-AR-DRAFT-2", slug: "", name: { ar: "مسودة 2", en: "" } })).status, 200);

    const drafts = await db
      .select({ id: products.id, slug: products.slug })
      .from(products)
      .where(or(eq(products.sku, "ROUTE-AR-DRAFT-1"), eq(products.sku, "ROUTE-AR-DRAFT-2")))
      .orderBy(asc(products.id));
    assert.equal(drafts.length, 2);
    assert.match(drafts[0]!.slug, /^draft-[0-9a-f]{8}$/);
    assert.match(drafts[1]!.slug, /^draft-[0-9a-f]{8}$/);
    assert.notEqual(drafts[0]!.slug, drafts[1]!.slug);

    // The ERP resends the stored slug on edit; a still-Arabic-only save keeps it stable.
    assert.equal((await saveDraft({ id: drafts[0]!.id, sku: "ROUTE-AR-DRAFT-1", slug: drafts[0]!.slug, name: { ar: "مسودة 1", en: "" } })).status, 200);
    const [unchanged] = await db.select({ slug: products.slug }).from(products).where(eq(products.id, drafts[0]!.id));
    assert.equal(unchanged!.slug, drafts[0]!.slug);

    assert.equal((await saveDraft({ id: drafts[0]!.id, sku: "ROUTE-AR-DRAFT-1", slug: drafts[0]!.slug, name: { ar: "مسودة 1", en: "Rose Lotion" } })).status, 200);
    const [named] = await db.select({ slug: products.slug }).from(products).where(eq(products.id, drafts[0]!.id));
    assert.equal(named!.slug, "rose-lotion");
  });
});

serialTest("admin product toggle-status refuses to switch on an incomplete draft and leaves it hidden", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const saved = await request("/api/erp/products", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({ sku: "ROUTE-TOGGLE-DRAFT", name: { ar: "مسودة", en: "" }, categoryId: ids.leafCategoryId, status: "inactive", variants: [] })
    });
    assert.equal(saved.status, 200);
    const [draft] = await db.select({ id: products.id }).from(products).where(eq(products.sku, "ROUTE-TOGGLE-DRAFT"));

    const response = await request(`/api/erp/products/${draft!.id}/toggle-status`, { method: "POST", headers: authHeaders });

    assert.equal(response.status, 400);
    assert.deepEqual(response.json, { ok: false, reason: "cannot-activate-incomplete-product" });
    const [after] = await db.select({ status: products.status }).from(products).where(eq(products.id, draft!.id));
    assert.equal(after!.status, "inactive");
  });
});
