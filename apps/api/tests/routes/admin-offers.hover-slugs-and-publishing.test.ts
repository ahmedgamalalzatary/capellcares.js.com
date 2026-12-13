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

serialTest("admin offer upsert preserves an explicitly missing English hover image", async () => {
  const ids = await getBaselineIds();
  const slug = `route-offer-hover-ar-only-${Date.now()}`;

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
        name: { ar: "عرض hover عربي", en: "Arabic Hover Offer" },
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
        hoverImagePath: "/uploads/route-offer-hover-ar-only.jpg",
        arHoverImagePath: "/uploads/route-offer-hover-ar-only.jpg",
        enHoverImagePath: null
      })
    });

    assert.equal(createResponse.status, 200);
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
    hoverImagePath: null,
    arHoverImagePath: "/uploads/route-offer-hover-ar-only.jpg"
  });
});

serialTest("admin offer update omitting hover fields preserves stored hover images", async () => {
  const ids = await getBaselineIds();
  const slug = `route-offer-hover-keep-${Date.now()}`;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const base = {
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
      arHoverImagePath: "/uploads/route-offer-hover-keep-ar.jpg",
      enHoverImagePath: "/uploads/route-offer-hover-keep-en.jpg"
    };

    const created = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify(base)
    });
    assert.equal(created.status, 200);

    const [row] = await db.select({ id: offers.id }).from(offers).where(eq(offers.slug, slug)).limit(1);
    const { arHoverImagePath: _ar, enHoverImagePath: _en, ...withoutHover } = base;
    const updated = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({ ...withoutHover, id: row!.id })
    });
    assert.equal(updated.status, 200);
  });

  const [after] = await db
    .select({ hoverImagePath: offers.hoverImagePath, arHoverImagePath: offers.arHoverImagePath })
    .from(offers)
    .where(eq(offers.slug, slug))
    .limit(1);

  assert.deepEqual(after, {
    hoverImagePath: "/uploads/route-offer-hover-keep-en.jpg",
    arHoverImagePath: "/uploads/route-offer-hover-keep-ar.jpg"
  });
});

serialTest("admin offer update clears and replaces hover images explicitly", async () => {
  const ids = await getBaselineIds();
  const slug = `route-offer-hover-clear-${Date.now()}`;

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const base = {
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
      arHoverImagePath: "/uploads/route-offer-hover-clear-ar.jpg",
      enHoverImagePath: "/uploads/route-offer-hover-clear-en.jpg"
    };

    const created = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify(base)
    });
    assert.equal(created.status, 200);

    const [row] = await db.select({ id: offers.id }).from(offers).where(eq(offers.slug, slug)).limit(1);

    const clearedEnglish = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({ ...base, id: row!.id, enHoverImagePath: null })
    });
    assert.equal(clearedEnglish.status, 200);

    const [afterEnglishClear] = await db
      .select({ hoverImagePath: offers.hoverImagePath, arHoverImagePath: offers.arHoverImagePath })
      .from(offers)
      .where(eq(offers.slug, slug))
      .limit(1);
    assert.deepEqual(afterEnglishClear, {
      hoverImagePath: null,
      arHoverImagePath: "/uploads/route-offer-hover-clear-ar.jpg"
    });

    const replaced = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        ...base,
        id: row!.id,
        arHoverImagePath: "/uploads/route-offer-hover-clear-ar-2.jpg",
        enHoverImagePath: "/uploads/route-offer-hover-clear-en-2.jpg"
      })
    });
    assert.equal(replaced.status, 200);

    const [afterReplace] = await db
      .select({ hoverImagePath: offers.hoverImagePath, arHoverImagePath: offers.arHoverImagePath })
      .from(offers)
      .where(eq(offers.slug, slug))
      .limit(1);
    assert.deepEqual(afterReplace, {
      hoverImagePath: "/uploads/route-offer-hover-clear-en-2.jpg",
      arHoverImagePath: "/uploads/route-offer-hover-clear-ar-2.jpg"
    });

    const clearedArabic = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({ ...base, id: row!.id, arHoverImagePath: null })
    });
    assert.equal(clearedArabic.status, 200);

    const [afterArabicClear] = await db
      .select({ hoverImagePath: offers.hoverImagePath, arHoverImagePath: offers.arHoverImagePath })
      .from(offers)
      .where(eq(offers.slug, slug))
      .limit(1);
    assert.deepEqual(afterArabicClear, {
      hoverImagePath: "/uploads/route-offer-hover-clear-en.jpg",
      arHoverImagePath: null
    });
  });
});

serialTest("admin offer upsert rejects non-string hover image values", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        slug: `route-offer-hover-invalid-${Date.now()}`,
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
        enHoverImagePath: 123
      })
    });

    assert.equal(response.status, 400);
    assert.equal(response.json.reason, "invalid-hover-image");

    const numericStringResponse = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        slug: `route-offer-hover-invalid-string-${Date.now()}`,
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
        enHoverImagePath: "123"
      })
    });

    assert.equal(numericStringResponse.status, 400);
    assert.equal(numericStringResponse.json.reason, "invalid-hover-image");

    const objectResponse = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        slug: `route-offer-hover-invalid-object-${Date.now()}`,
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
        arHoverImagePath: { toString: 123 }
      })
    });

    assert.equal(objectResponse.status, 400);
    assert.equal(objectResponse.json.reason, "invalid-hover-image");
  });

  const rows = await db
    .select({ id: offers.id })
    .from(offers)
    .where(sql`${offers.slug} like 'route-offer-hover-invalid-%'`);
  assert.equal(rows.length, 0, "expected no offer to be created from an invalid hover payload");
});

serialTest("admin offer upsert reports a slug clash as a offer-specific conflict", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify(makeOfferDraft(ids, { slug: "test-offer-baseline" }))
    });

    assert.equal(response.status, 409);
    assert.deepEqual(response.json, { ok: false, reason: "offer-slug-conflict" });
  });
});

serialTest("admin offer upsert gives an Arabic-only draft a temporary non-empty slug", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify(makeOfferDraft(ids, { slug: "", name: { ar: "مسودة عربية", en: "" } }))
    });
    assert.equal(response.status, 200);

    const [created] = await db.select({ slug: offers.slug }).from(offers).where(eq(offers.arName, "مسودة عربية"));
    assert.match(created!.slug, /^draft-[0-9a-f]{8}$/);
  });
});

serialTest("admin offer upsert refuses to publish a offer without an English name", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify(makeOfferDraft(ids, {
        name: { ar: "منشور عربي", en: "" },
        status: "active",
        media: [{ type: "image", url: "/uploads/offer.png" }]
      }))
    });

    assert.equal(response.status, 400);
    assert.deepEqual(response.json, { ok: false, reason: "cannot-activate-incomplete-offer" });
  });
});

serialTest("admin offer toggle-status refuses to switch on an incomplete draft and leaves it hidden", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const saved = await request("/api/erp/offers", {
      method: "POST",
      headers: { ...authHeaders, "content-type": "application/json" },
      body: JSON.stringify(makeOfferDraft(ids, { slug: "", name: { ar: "مسودة للتفعيل", en: "" } }))
    });
    assert.equal(saved.status, 200);
    const [draft] = await db.select({ id: offers.id }).from(offers).where(eq(offers.arName, "مسودة للتفعيل"));

    const response = await request(`/api/erp/offers/${draft!.id}/toggle-status`, { method: "POST", headers: authHeaders });

    assert.equal(response.status, 400);
    assert.deepEqual(response.json, { ok: false, reason: "cannot-activate-incomplete-offer" });
    const [after] = await db.select({ status: offers.status }).from(offers).where(eq(offers.id, draft!.id));
    assert.equal(after!.status, "inactive");
  });
});
