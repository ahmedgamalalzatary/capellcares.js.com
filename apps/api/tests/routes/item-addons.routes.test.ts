import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { eq } from "drizzle-orm";

import { itemAddons } from "@capella/database/drizzle/schema";
import { db } from "@capella/database/src/db";
import { app } from "../../src/app.js";
import { getAdminAuthHeaders, getStaffAuthHeaders } from "../helpers/admin-auth.js";
import { getBaselineIds, resetApiTestDatabase } from "../helpers/database.js";
import { withTestServer } from "../helpers/request.js";

beforeEach(resetApiTestDatabase);

const HOUR = 60 * 60 * 1000;
const send = (method: string, payload: unknown, headers: Record<string, string>) => ({
  method, headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(payload)
});
const input = (overrides: Record<string, unknown>) => ({
  addonItemType: "product_variant", addonQty: 1, qtyMode: "per_unit", status: "active",
  startsAt: new Date(Date.now() - HOUR).toISOString(), endsAt: new Date(Date.now() + HOUR).toISOString(), ...overrides
});

test("an admin adds, lists, edits and deletes a product's add-ons, its variant add-ons included", async () => {
  const ids = await getBaselineIds();
  await withTestServer(app, async (request) => {
    const headers = await getAdminAuthHeaders(request);
    const whole = await request("/api/erp/addons", send("POST", input({ triggerType: "product", triggerId: ids.productOneId, addonItemId: ids.secondVariantId, addonQty: 2 }), headers));
    assert.equal(whole.status, 201, JSON.stringify(whole.json));
    const variant = await request("/api/erp/addons", send("POST", input({ triggerType: "variant", triggerId: ids.firstVariantId, addonItemId: ids.firstVariantId, qtyMode: "per_order" }), headers));
    assert.equal(variant.status, 201);

    const list = await request(`/api/erp/addons?ownerType=product&ownerId=${ids.productOneId}`, { headers });
    assert.equal(list.status, 200);
    assert.deepEqual(list.json.items.map((row: any) => [row.triggerType, row.addonItemType, row.addonQty, row.qtyMode, row.isLive]),
      [["product", "product_variant", 2, "per_unit", true], ["variant", "product_variant", 1, "per_order", true]]);
    assert.ok(list.json.items[0].addonNameEn && list.json.items[1].addonNameAr);

    const edited = await request(`/api/erp/addons/${whole.json.id}`, send("PUT", input({ triggerType: "product", triggerId: ids.productOneId, addonItemId: ids.secondVariantId, addonQty: 5, status: "inactive" }), headers));
    assert.equal(edited.status, 200, JSON.stringify(edited.json));
    const [row] = await db.select().from(itemAddons).where(eq(itemAddons.id, whole.json.id));
    assert.deepEqual([row!.addonQty, row!.status], [5, "inactive"]);

    assert.equal((await request(`/api/erp/addons/${variant.json.id}`, { method: "DELETE", headers })).status, 204);
    assert.equal((await db.select().from(itemAddons)).length, 1);
  });
});

test("add-on input is checked: dates in order, a real trigger and item, a positive quantity", async () => {
  const ids = await getBaselineIds();
  await withTestServer(app, async (request) => {
    const headers = await getAdminAuthHeaders(request);
    const post = (body: unknown) => request("/api/erp/addons", send("POST", body, headers));
    const now = Date.now();
    assert.equal((await post(input({ triggerType: "product", triggerId: ids.productOneId, addonItemId: ids.secondVariantId,
      startsAt: new Date(now + HOUR).toISOString(), endsAt: new Date(now).toISOString() }))).status, 400);
    assert.equal((await post(input({ triggerType: "product", triggerId: ids.productOneId, addonItemId: ids.secondVariantId, addonQty: 0 }))).status, 400);
    assert.equal((await post(input({ triggerType: "product", triggerId: 999999, addonItemId: ids.secondVariantId }))).status, 400);
    assert.equal((await post(input({ triggerType: "offer", triggerId: ids.offerId, addonItemId: 999999 }))).status, 400);
    // The free item is always a product: an offer or a collection cannot be given as an add-on.
    assert.equal((await post(input({ triggerType: "offer", triggerId: ids.offerId, addonItemType: "offer", addonItemId: ids.offerId }))).status, 400);
    assert.equal((await post(input({ triggerType: "offer", triggerId: ids.offerId, addonItemType: "collection", addonItemId: ids.collectionId }))).status, 400);
    assert.equal((await db.select().from(itemAddons)).length, 0);
  });
});

test("staff need the trigger's catalog permission: products.update for product add-ons, offers.update for offer add-ons", async () => {
  const ids = await getBaselineIds();
  await withTestServer(app, async (request) => {
    const productEditor = await getStaffAuthHeaders(request, { permissionKeys: ["products.update"] });
    assert.equal((await request("/api/erp/addons", send("POST", input({ triggerType: "product", triggerId: ids.productOneId, addonItemId: ids.secondVariantId }), productEditor))).status, 201);
    assert.equal((await request("/api/erp/addons", send("POST", input({ triggerType: "offer", triggerId: ids.offerId, addonItemId: ids.secondVariantId }), productEditor))).status, 403);
    const [row] = await db.select().from(itemAddons);
    const offerEditor = await getStaffAuthHeaders(request, { permissionKeys: ["offers.update"] });
    assert.equal((await request(`/api/erp/addons/${row!.id}`, { method: "DELETE", headers: offerEditor })).status, 403);
    assert.equal((await request(`/api/erp/addons?ownerType=product&ownerId=${ids.productOneId}`, { headers: offerEditor })).status, 403);
    assert.equal((await request("/api/erp/addons", send("POST", {}, {}))).status, 401);
  });
});

test("the storefront reads an item's live add-ons only, with what is given and until when", async () => {
  const ids = await getBaselineIds();
  await db.insert(itemAddons).values([
    { triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId, addonQty: 1, qtyMode: "per_unit",
      startsAt: new Date(Date.now() - HOUR), endsAt: new Date(Date.now() + HOUR) },
    { triggerType: "variant", triggerId: ids.firstVariantId, addonItemType: "product_variant", addonItemId: ids.firstVariantId, addonQty: 1, qtyMode: "per_order",
      startsAt: new Date(Date.now() - HOUR), endsAt: new Date(Date.now() + HOUR) },
    { triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId, addonQty: 1, qtyMode: "per_unit",
      startsAt: new Date(Date.now() - HOUR), endsAt: new Date(Date.now() + HOUR), status: "inactive" },
    { triggerType: "offer", triggerId: ids.offerId, addonItemType: "product_variant", addonItemId: ids.secondVariantId, addonQty: 1, qtyMode: "per_unit",
      startsAt: new Date(Date.now() + HOUR), endsAt: new Date(Date.now() + 2 * HOUR) }
  ]);
  await withTestServer(app, async (request) => {
    const product = await request(`/api/v1/addons?productId=${ids.productOneId}`);
    assert.equal(product.status, 200);
    assert.deepEqual(product.json.items.map((row: any) => [row.triggerType, row.triggerId, row.itemType, row.qtyMode]),
      [["product", ids.productOneId, "product_variant", "per_unit"], ["variant", ids.firstVariantId, "product_variant", "per_order"]]);
    assert.ok(product.json.items[0].nameEn && product.json.items[0].slug && product.json.items[0].endsAt);
    assert.deepEqual((await request(`/api/v1/addons?offerId=${ids.offerId}`)).json.items, []);
    assert.equal((await request("/api/v1/addons")).status, 400);
  });
});
