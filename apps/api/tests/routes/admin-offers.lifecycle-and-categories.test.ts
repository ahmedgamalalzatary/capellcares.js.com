import assert from "node:assert/strict";

import test, { beforeEach } from "node:test";

import { access, mkdir, writeFile } from "node:fs/promises";

import { resolve } from "node:path";

import { and, asc, eq, or, sql } from "drizzle-orm";

import { categories, entityMedia, entityOrderings, offerItems, offers, orderItems, orders, products, relatedItems, wishlists } from "@capella/database/drizzle/schema";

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

function makeOfferDraft(ids: Awaited<ReturnType<typeof getBaselineIds>>, overrides: Record<string, unknown>) {
  return {
    name: { ar: "اختبار", en: "Route Offer Draft" },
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

serialTest("admin offer permanent delete removes a soft-deleted offer and its items", async () => {
  const ids = await getBaselineIds();
  const uploadsDir = resolve(process.cwd(), "uploads");
  const fileName = `test-hard-delete-offer-${ids.offerId}.jpg`;
  const absolutePath = resolve(uploadsDir, fileName);
  await mkdir(uploadsDir, { recursive: true });
  await writeFile(absolutePath, "fake-offer-image-bytes");

  await db.update(offers).set({ deletedAt: new Date() }).where(eq(offers.id, ids.offerId));
  await db.insert(entityMedia).values({
    offerId: ids.offerId,
    mediaType: "image",
    url: `http://localhost:4000/uploads/${fileName}`,
    sortOrder: 1
  });
  await db.insert(wishlists).values({ customerId: ids.customerId, entityType: "offer", entityId: ids.offerId });

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/offers/${ids.offerId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });

    assert.equal(response.status, 204);
  });

  const remainingOffers = await db
    .select({ id: offers.id })
    .from(offers)
    .where(eq(offers.id, ids.offerId));
  assert.equal(remainingOffers.length, 0);

  const remainingItems = await db
    .select({ id: offerItems.id })
    .from(offerItems)
    .where(eq(offerItems.offerId, ids.offerId));
  assert.equal(remainingItems.length, 0);

  const remainingRelatedItems = await db
    .select({ id: relatedItems.id })
    .from(relatedItems)
    .where(
      or(
        and(eq(relatedItems.sourceType, "offer"), eq(relatedItems.sourceId, ids.offerId)),
        and(eq(relatedItems.targetType, "offer"), eq(relatedItems.targetId, ids.offerId))
      )
    );
  assert.equal(remainingRelatedItems.length, 0);

  const remainingEntityOrderings = await db
    .select({ id: entityOrderings.id })
    .from(entityOrderings)
    .where(
      or(
        and(eq(entityOrderings.entityType, "offer"), eq(entityOrderings.entityId, ids.offerId)),
        and(eq(entityOrderings.scopeType, "offer"), eq(entityOrderings.scopeId, ids.offerId))
      )
    );
  assert.equal(remainingEntityOrderings.length, 0);
  const remainingWishlists = await db
    .select({ id: wishlists.id })
    .from(wishlists)
    .where(and(eq(wishlists.entityType, "offer"), eq(wishlists.entityId, ids.offerId)));
  assert.equal(remainingWishlists.length, 0);
  await assert.rejects(access(absolutePath), "expected offer media file to be unlinked");
});

serialTest("admin offer permanent delete rejects offers referenced by orders", async () => {
  const ids = await getBaselineIds();
  const [order] = await db.insert(orders).values({
    orderCode: `OFF-HARD-${Date.now()}`,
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
    totalAmount: "75.00"
  }).$returningId();
  await db.insert(orderItems).values({
    orderId: order.id,
    itemType: "offer",
    offerId: ids.offerId,
    qty: 1,
    unitPrice: "75.00",
    lineTotal: "75.00"
  });
  await db.update(offers).set({ deletedAt: new Date() }).where(eq(offers.id, ids.offerId));

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/offers/${ids.offerId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });
    assert.equal(response.status, 409);
    assert.equal(response.json.reason, "linked-to-orders");
  });

  const [persistedOffer] = await db
    .select({ id: offers.id })
    .from(offers)
    .where(eq(offers.id, ids.offerId));
  const [persistedOrderItem] = await db
    .select({ id: orderItems.id })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, order.id), eq(orderItems.offerId, ids.offerId)));
  assert.ok(persistedOffer, "expected the referenced offer to remain");
  assert.ok(persistedOrderItem, "expected the offer order item to remain");
});

serialTest("admin offer permanent delete returns not-in-trash for active offers", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/offers/${ids.offerId}/permanent`, {
      method: "DELETE",
      headers: { ...authHeaders }
    });

    assert.equal(response.status, 404);
    assert.equal(response.json.reason, "not-in-trash");
  });
});

serialTest("admin offer revalidation includes related product slugs for bundle members", async () => {
  const ids = await getBaselineIds();
  const originalFetch = globalThis.fetch;
  const originalNodeEnv = process.env.NODE_ENV;
  const calls: Array<{ input: string; init?: RequestInit }> = [];

  const productRows = await db
    .select({ slug: products.slug })
    .from(products)
    .where(or(eq(products.id, ids.productOneId), eq(products.id, ids.productTwoId)));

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
      const response = await request(`/api/erp/offers/${ids.offerId}/toggle-status`, {
        method: "POST",
        headers: { ...authHeaders }
      });

      assert.equal(response.status, 200);
      assert.equal(response.json.ok, true);
    });
  } finally {
    globalThis.fetch = originalFetch;
    process.env.NODE_ENV = originalNodeEnv;
  }

  assert.equal(calls.length, 1);
  const payload = JSON.parse(String(calls[0]?.init?.body));
  assert.equal(payload.entity, "offer");
  assert.equal(payload.slug, "test-offer-baseline");
  assert.deepEqual([...payload.relatedProductSlugs].sort(), productRows.map((row) => row.slug).sort());
});

serialTest("admin offer upsert persists the selected root category", async () => {
  const ids = await getBaselineIds();
  const slug = `route-offer-category-${Date.now()}`;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/offers", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        slug,
        name: { ar: "عرض بقسم", en: "Categorised Offer" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-offer.png",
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

  const [created] = await db.select({ categoryId: offers.categoryId }).from(offers).where(eq(offers.slug, slug)).limit(1);
  assert.equal(created?.categoryId, ids.rootCategoryId);
});

serialTest("admin offer upsert rejects non-root categories", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/offers", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        slug: `route-offer-leaf-${Date.now()}`,
        name: { ar: "عرض قسم فرعي", en: "Leaf Category Offer" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-offer.png",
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
    assert.equal(response.json.reason, "offer-category-must-be-root");
  });
});

serialTest("admin offer upsert rejects variants outside the selected category", async () => {
  const ids = await getBaselineIds();

  const [hairCategory] = await db
    .insert(categories)
    .values({
      slug: `offer-hair-care-${Date.now()}`,
      arName: "العناية بالشعر",
      enName: "Hair Care",
      isLeaf: true
    })
    .$returningId();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/offers", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        slug: `route-offer-invalid-${Date.now()}`,
        name: { ar: "عرض خاطئ", en: "Invalid Offer" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-offer.png",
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
    assert.equal(response.json.reason, "offer-item-category-mismatch");
  });
});

serialTest("admin offer upsert accepts variants from descendant categories when the selected category is a parent", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/offers", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        slug: `route-offer-parent-${Date.now()}`,
        name: { ar: "عرض قسم أب", en: "Parent Category Offer" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-offer.png",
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

serialTest("admin offer upsert persists an explicitly hidden offer as hidden", async () => {
  const ids = await getBaselineIds();
  const slug = `route-offer-hidden-${Date.now()}`;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/offers", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        slug,
        name: { ar: "عرض مخفي", en: "Hidden Offer" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-offer.png",
        price: 80,
        categoryId: ids.rootCategoryId,
        status: "active",
        visibility: "hidden",
        items: [
          { variantId: ids.firstVariantId, qty: 1 },
          { variantId: ids.secondVariantId, qty: 1 }
        ]
      })
    });

    assert.equal(response.status, 200);

    const listResponse = await request("/api/erp/offers", { headers: { ...authHeaders } });
    const created = listResponse.json.items.find((item: { slug: string }) => item.slug === slug);
    assert.equal(created.visibility, "hidden");
    assert.equal(created.categoryId, ids.rootCategoryId);
  });
});

serialTest("admin offer toggle-status refuses to activate an uncategorised offer", async () => {
  const ids = await getBaselineIds();
  const slug = `route-offer-legacy-toggle-${Date.now()}`;

  // A legacy row: no category, parked inactive by the classification migration.
  const [legacy] = await db
    .insert(offers)
    .values({
      slug,
      arName: "عرض قديم",
      enName: "Legacy Offer",
      fixedPrice: "50.00",
      categoryId: null,
      status: "inactive",
      visibility: "visible"
    })
    .$returningId();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/offers/${legacy.id}/toggle-status`, {
      method: "POST",
      headers: { ...authHeaders }
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "offer-category-required");
  });

  const [row] = await db.select({ status: offers.status }).from(offers).where(eq(offers.id, legacy.id)).limit(1);
  assert.equal(row?.status, "inactive");

  await db.delete(offers).where(eq(offers.id, legacy.id));
  assert.ok(ids.rootCategoryId);
});

serialTest("admin offer restore keeps an uncategorised offer inactive", async () => {
  const slug = `route-offer-legacy-restore-${Date.now()}`;

  const [legacy] = await db
    .insert(offers)
    .values({
      slug,
      arName: "عرض قديم محذوف",
      enName: "Legacy Trashed Offer",
      fixedPrice: "50.00",
      categoryId: null,
      status: "active",
      visibility: "visible",
      deletedAt: new Date("2026-01-01T00:00:00Z")
    })
    .$returningId();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request(`/api/erp/offers/${legacy.id}/restore`, {
      method: "POST",
      headers: { ...authHeaders }
    });
    assert.equal(response.status, 200);
  });

  const [row] = await db
    .select({ status: offers.status, deletedAt: offers.deletedAt })
    .from(offers)
    .where(eq(offers.id, legacy.id))
    .limit(1);

  assert.equal(row?.deletedAt, null);
  assert.equal(row?.status, "inactive", "an uncategorised offer must not come back live");

  await db.delete(offers).where(eq(offers.id, legacy.id));
});

serialTest("admin offer upsert rejects an offer with no items", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        slug: `route-offer-empty-${Date.now()}`,
        name: { ar: "عرض فارغ", en: "Empty Offer" },
        description: { ar: "", en: "" },
        imagePath: "/uploads/test-offer.png",
        price: 999,
        categoryId: ids.rootCategoryId,
        status: "active",
        visibility: "visible",
        items: []
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "offer-min-one-variant");
  });
});

serialTest("admin offer upsert keeps a hidden offer hidden when visibility is omitted", async () => {
  const ids = await getBaselineIds();
  const slug = `route-offer-keep-hidden-${Date.now()}`;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const basePayload = {
      slug,
      name: { ar: "عرض مخفي", en: "Hidden Offer" },
      description: { ar: "وصف", en: "Description" },
      imagePath: "/uploads/test-offer.png",
      price: 80,
      categoryId: ids.rootCategoryId,
      status: "active",
      items: [
        { variantId: ids.firstVariantId, qty: 1 },
        { variantId: ids.secondVariantId, qty: 1 }
      ]
    };

    const created = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({ ...basePayload, visibility: "hidden" })
    });
    assert.equal(created.status, 200);

    const [row] = await db.select({ id: offers.id }).from(offers).where(eq(offers.slug, slug)).limit(1);

    // Re-save the same offer without a visibility field, as a partial edit would.
    const updated = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({ ...basePayload, id: row!.id })
    });
    assert.equal(updated.status, 200);
  });

  const [after] = await db.select({ visibility: offers.visibility }).from(offers).where(eq(offers.slug, slug)).limit(1);
  assert.equal(after?.visibility, "hidden", "omitting visibility must not silently republish a hidden offer");
});

serialTest("admin offer upsert persists a dedicated hover image per language", async () => {
  const ids = await getBaselineIds();
  const slug = `route-offer-hover-${Date.now()}`;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const createResponse = await request("/api/erp/offers", {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        slug,
        name: { ar: "عرض hover", en: "Hover Offer" },
        description: { ar: "وصف", en: "Description" },
        imagePath: "/uploads/test-offer.png",
        media: [{ type: "image", url: "/uploads/test-offer.png" }],
        price: 120,
        categoryId: ids.rootCategoryId,
        status: "active",
        visibility: "visible",
        items: [
          { variantId: ids.firstVariantId, qty: 1 },
          { variantId: ids.secondVariantId, qty: 2 }
        ],
        arHoverImagePath: "/uploads/route-offer-hover-ar.jpg",
        enHoverImagePath: "/uploads/route-offer-hover-en.jpg"
      })
    });

    assert.equal(createResponse.status, 200);
    assert.equal(createResponse.json.ok, true);

    const adminOffersResponse = await request("/api/erp/offers", {
      headers: { ...authHeaders }
    });
    const adminOffer = adminOffersResponse.json.items.find((offer: any) => offer.slug === slug);
    assert.equal(adminOffer.hoverImagePath, "http://localhost:4000/uploads/route-offer-hover-en.jpg");
    assert.equal(adminOffer.arHoverImagePath, "http://localhost:4000/uploads/route-offer-hover-ar.jpg");
    assert.equal(adminOffer.enHoverImagePath, "http://localhost:4000/uploads/route-offer-hover-en.jpg");

    const storefrontOffersResponse = await request("/api/v1/offers");
    const storefrontOffer = storefrontOffersResponse.json.items.find((offer: any) => offer.slug === slug);
    assert.equal(storefrontOffer.hoverImagePath, "http://localhost:4000/uploads/route-offer-hover-ar.jpg");
  });

  const [created] = await db
    .select({
      hoverImagePath: offers.hoverImagePath,
      arHoverImagePath: offers.arHoverImagePath
    })
    .from(offers)
    .where(eq(offers.slug, slug))
    .limit(1);

  assert.deepEqual(created, {
    hoverImagePath: "/uploads/route-offer-hover-en.jpg",
    arHoverImagePath: "/uploads/route-offer-hover-ar.jpg"
  });
});
