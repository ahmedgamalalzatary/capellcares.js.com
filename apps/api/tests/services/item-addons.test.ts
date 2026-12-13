import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { and, eq } from "drizzle-orm";

import { db } from "@capella/database/src/db";
import { checkoutReservations, checkoutSessions, itemAddons, orderItems, productVariants, promoCodes } from "@capella/database/drizzle/schema";
import { initiatePaymobCheckout } from "../../src/modules/checkout/paymob-checkout.service.js";
import { createOrderFromCheckout, priceCheckout } from "../../src/modules/orders/orders.service.js";
import { updateOrderPaymentStatusRepo } from "../../src/modules/orders/order.repository.js";
import { processPaymobTransaction } from "../../src/modules/payments/paymob/paymob-transaction.service.js";
import { getBaselineIds, resetApiTestDatabase } from "../helpers/database.js";

// Free add-ons: buying an item adds a free item at 0 within its dates; any applied promo code replaces them.
beforeEach(resetApiTestDatabase);

const HOUR = 60 * 60 * 1000;

async function addon(values: Partial<typeof itemAddons.$inferInsert> & Pick<typeof itemAddons.$inferInsert, "triggerType" | "triggerId" | "addonItemType" | "addonItemId">) {
  const [row] = await db.insert(itemAddons).values({ addonQty: 1, qtyMode: "per_unit", status: "active",
    startsAt: new Date(Date.now() - HOUR), endsAt: new Date(Date.now() + HOUR), ...values }).$returningId();
  return row!.id;
}

async function checkout(items?: Array<any>, paymentMethod: "cod" | "paymob" = "cod") {
  const ids = await getBaselineIds();
  return {
    ids,
    payload: {
      fullName: "Addon Buyer", phone: "01012345678", email: "addon@capella.test", governorate: "Cairo", cityArea: "Nasr City",
      addressLine: "Street 1", buildingApartment: "1", paymentMethod, customerId: ids.customerId,
      items: items ?? [{ type: "product" as const, variantId: ids.firstVariantId, qty: 3 }]
    }
  };
}

const stockOf = async (variantId: number) => (await db.select().from(productVariants).where(eq(productVariants.id, variantId)))[0]!.stockQty;
const addonLines = (orderId: number) => db.select().from(orderItems).where(and(eq(orderItems.orderId, orderId), eq(orderItems.isAddon, true)));

test("a whole-product add-on given per unit is added at 0 for every unit bought, reserved, and the total is unchanged", async () => {
  const { ids, payload } = await checkout();
  const plain = await priceCheckout(payload);
  const id = await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId, addonQty: 1 });
  const priced = await priceCheckout(payload);
  const line = priced.items.at(-1)!;
  assert.equal(priced.items.length, 2);
  assert.deepEqual([line.isAddon, line.addonId, line.variantId, line.qty, line.unitPrice, line.lineTotal], [true, id, ids.secondVariantId, 3, 0, 0]);
  assert.ok(line.snapshotBaseUnitPrice > 0);
  assert.equal(priced.totalAmount, plain.totalAmount);
  assert.deepEqual(priced.reservations.find((row) => row.variantId === ids.secondVariantId), { variantId: ids.secondVariantId, qty: 3 });
  assert.equal(priced.addons.applied.length, 1);
  assert.deepEqual([priced.addons.applied[0]!.addonId, priced.addons.applied[0]!.qty, priced.addons.applied[0]!.value], [id, 3, line.snapshotBaseUnitPrice * 3]);
  assert.equal(priced.addons.replacedByPromo, false);
});

test("an add-on given once per order ignores how many units were bought", async () => {
  const { ids, payload } = await checkout();
  await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId, addonQty: 2, qtyMode: "per_order" });
  const priced = await priceCheckout(payload);
  assert.equal(priced.items.at(-1)!.qty, 2);
});

test("a variant add-on is earned only by that variant", async () => {
  const { ids, payload } = await checkout();
  await addon({ triggerType: "variant", triggerId: ids.secondVariantId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  assert.equal((await priceCheckout(payload)).items.length, 1);
  await addon({ triggerType: "variant", triggerId: ids.firstVariantId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  assert.equal((await priceCheckout(payload)).items.length, 2);
});

test("offers and collections earn their add-ons, and the free product's stock is reserved", async () => {
  const ids = await getBaselineIds();
  const { payload } = await checkout([{ type: "collection", collectionId: ids.collectionId, qty: 2 }]);
  await addon({ triggerType: "collection", triggerId: ids.collectionId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  const before = await priceCheckout({ ...payload, items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] });
  const priced = await priceCheckout(payload);
  const line = priced.items.at(-1)!;
  assert.deepEqual([line.isAddon, line.itemType, line.variantId, line.qty, line.lineTotal], [true, "product_variant", ids.secondVariantId, 2, 0]);
  assert.equal(before.items.some((row) => row.isAddon), false);
  // The collection's own components plus the 2 free pieces are all held.
  const components = priced.items[0]!.snapshotComponents as Array<{ variantId: number; qty: number }>;
  const fromCollection = components.filter((row) => row.variantId === ids.secondVariantId).reduce((sum, row) => sum + row.qty * 2, 0);
  assert.equal(priced.reservations.find((row) => row.variantId === ids.secondVariantId)!.qty, fromCollection + 2);
  const offerCart = await checkout([{ type: "offer", offerId: ids.offerId, qty: 1 }]);
  await addon({ triggerType: "offer", triggerId: ids.offerId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  assert.equal((await priceCheckout(offerCart.payload)).items.at(-1)!.isAddon, true);
});

test("an add-on outside its dates or switched off is not given", async () => {
  const { ids, payload } = await checkout();
  await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId,
    startsAt: new Date(Date.now() + HOUR), endsAt: new Date(Date.now() + 2 * HOUR) });
  await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId,
    startsAt: new Date(Date.now() - 2 * HOUR), endsAt: new Date(Date.now() - HOUR) });
  await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId, status: "inactive" });
  const priced = await priceCheckout(payload);
  assert.equal(priced.items.length, 1);
  assert.deepEqual(priced.addons.applied, []);
});

test("an out-of-stock add-on is left out and named, and the checkout still prices", async () => {
  const { ids, payload } = await checkout();
  await db.update(productVariants).set({ stockQty: 2 }).where(eq(productVariants.id, ids.secondVariantId));
  const id = await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  const priced = await priceCheckout(payload);
  assert.equal(priced.items.length, 1);
  assert.deepEqual(priced.addons.unavailable.map((row) => row.addonId), [id]);
});

test("stock the cart itself needs is not given again as an add-on", async () => {
  const { ids, payload } = await checkout([{ type: "product" as const, variantId: (await getBaselineIds()).firstVariantId, qty: 9 }]);
  await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.firstVariantId, qtyMode: "per_order", addonQty: 2 });
  const priced = await priceCheckout(payload);
  assert.equal(priced.items.length, 1);
  assert.equal(priced.addons.unavailable.length, 1);
});

test("an applied promo code replaces the add-ons; a rejected code keeps them", async () => {
  const { ids, payload } = await checkout();
  await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  await db.insert(promoCodes).values({ code: "TEN", codeNormalized: "TEN", arName: "عشرة", enName: "Ten", status: "active",
    startsAt: new Date(Date.now() - HOUR), discountType: "percentage", discountValue: "10.00", eligibilityScope: "all" });
  const withCode = await priceCheckout({ ...payload, promoCode: "ten" });
  assert.equal(withCode.promo?.dto.status, "applied");
  assert.equal(withCode.items.some((line) => line.isAddon), false);
  assert.deepEqual(withCode.addons.applied, []);
  assert.equal(withCode.addons.replacedByPromo, true);
  assert.equal(withCode.reservations.some((row) => row.variantId === ids.secondVariantId), false);

  const badCode = await priceCheckout({ ...payload, promoCode: "nope" });
  assert.equal(badCode.promo?.dto.status, "rejected");
  assert.equal(badCode.items.at(-1)!.isAddon, true);
  assert.equal(badCode.addons.replacedByPromo, false);
});

test("add-ons never count toward a promo code's rules", async () => {
  const { ids, payload } = await checkout([{ type: "product" as const, variantId: (await getBaselineIds()).firstVariantId, qty: 1 }]);
  await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.firstVariantId, addonQty: 3 });
  await db.insert(promoCodes).values({ code: "TWO", codeNormalized: "TWO", arName: "قطعتين", enName: "Two", status: "active",
    startsAt: new Date(Date.now() - HOUR), discountType: "percentage", discountValue: "10.00", eligibilityScope: "all", minEligiblePieces: 2 });
  const priced = await priceCheckout({ ...payload, promoCode: "two" });
  assert.equal(priced.promo?.dto.status === "rejected" && priced.promo.dto.reason, "min_pieces");
});

test("the add-on makes the parcel size estimate bigger", async () => {
  const { ids, payload } = await checkout();
  const plain = await priceCheckout(payload);
  await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  const priced = await priceCheckout(payload);
  assert.equal(priced.parcelValueCents, plain.parcelValueCents + Math.round(priced.items.at(-1)!.snapshotBaseUnitPrice * 100) * 3);
});

test("a cash-on-delivery order saves the add-on line and takes its stock; deny puts it back", async () => {
  const { ids, payload } = await checkout();
  const id = await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  const before = await stockOf(ids.secondVariantId);
  const order = await createOrderFromCheckout(payload, { idempotencyKey: crypto.randomUUID() });
  const [line] = await addonLines(order.id);
  assert.deepEqual([line!.addonId, line!.variantId, line!.qty, Number(line!.lineTotal), line!.isPromoGift], [id, ids.secondVariantId, 3, 0, false]);
  assert.equal(await stockOf(ids.secondVariantId), before - 3);
  await updateOrderPaymentStatusRepo(order.id, "denied");
  assert.equal(await stockOf(ids.secondVariantId), before);
});

test("an online order reserves the add-on and the paid order carries the add-on line", async () => {
  const { ids, payload } = await checkout(undefined, "paymob");
  const id = await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public", hmacSecret: "hmac",
    apiKey: null, enabledMethods: [{ method: "card" as const, integrationId: 123 }], canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  await initiatePaymobCheckout({ payload, idempotencyKey: crypto.randomUUID(), config,
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook", redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_addon", orderId: 9970, clientSecret: "addon_secret", checkoutUrl: "https://checkout" }) });
  const [session] = await db.select().from(checkoutSessions);
  assert.ok((await db.select().from(checkoutReservations)).some((row) => row.variantId === ids.secondVariantId && row.qty === 3));

  const result = await processPaymobTransaction({ id: 79970, order: { id: 9970 }, amount_cents: session!.amountCents, currency: "EGP", integration_id: 123,
    success: true, pending: false, is_live: false, is_auth: false, is_capture: false, is_refunded: false, is_voided: false,
    has_parent_transaction: false, is_standalone_payment: true, source_data: { type: "card" } });
  assert.equal(result.outcome, "succeeded");
  const [line] = await addonLines(result.orderId!);
  assert.deepEqual([line!.addonId, line!.variantId, line!.qty, Number(line!.lineTotal)], [id, ids.secondVariantId, 3, 0]);
});

test("a failed stock lookup aborts pricing instead of silently dropping an earned add-on", async (t) => {
  const { ids, payload } = await checkout();
  await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  const failure = new Error("stock lookup failed");
  const select = db.select.bind(db);
  t.mock.method(db, "select", (fields?: Parameters<typeof db.select>[0]) => {
    if (fields?.stockQty === productVariants.stockQty) throw failure;
    return fields ? select(fields) : select();
  });
  await assert.rejects(priceCheckout(payload), (error) => error === failure);
});

test("a soft-deleted add-on still allows the paid cart to be priced", async () => {
  const { ids, payload } = await checkout();
  const id = await addon({ triggerType: "product", triggerId: ids.productOneId, addonItemType: "product_variant", addonItemId: ids.secondVariantId });
  await db.update(productVariants).set({ deletedAt: new Date() }).where(eq(productVariants.id, ids.secondVariantId));
  const priced = await priceCheckout(payload);
  assert.deepEqual(priced.addons.unavailable.map((item) => item.addonId), [id]);
  assert.deepEqual(priced.reservations, [{ variantId: ids.firstVariantId, qty: 3 }]);
});
