import assert from "node:assert/strict";

import test, { beforeEach } from "node:test";

import { eq } from "drizzle-orm";

import { db } from "@capella/database/src/db";

import { carts, checkoutReservations, checkoutSessions, orderItems, orders, paymentAttempts, paymentWebhookEvents, productVariants } from "@capella/database/drizzle/schema";

import { getBaselineIds, resetApiTestDatabase } from "../helpers/database.js";

import { createReservedCheckout, releaseExpiredCheckoutReservations } from "../../src/modules/checkout/checkout-reservation.repository.js";

beforeEach(resetApiTestDatabase);

const config = {
  mode: "test" as const, baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
  hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card" as const, integrationId: 123 }],
  canInitiatePayments: true, intentionExpirationSeconds: 1800 as const
};

const notificationUrl = "https://api.capellacares.com/api/v1/payments/paymob/webhook";

const redirectionUrl = "https://capellacares.com/checkout/payment-result";

type Callback = Record<string, any>;

function paidTransaction(orderId: number, txnId: number): Callback {
  return {
    id: txnId, order: { id: orderId }, amount_cents: 3500, currency: "EGP", integration_id: 123,
    success: true, pending: false, is_live: false, is_auth: false, is_capture: false,
    is_refunded: false, is_voided: false, has_parent_transaction: false, source_data: { type: "card" }
  };
}

async function createPaidSession(options: {
  email: string; idempotencyKey: string; intentionId: string; orderId: number; txnId: number;
}) {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: {
      fullName: "Post Success", phone: "01012345678", email: options.email, governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
    },
    idempotencyKey: options.idempotencyKey, config, notificationUrl, redirectionUrl,
    createIntention: async () => ({
      intentionId: options.intentionId, orderId: options.orderId,
      clientSecret: "paid_secret", checkoutUrl: "https://checkout"
    })
  });
  const first = await processPaymobTransaction(paidTransaction(options.orderId, options.txnId));
  assert.equal(first.outcome, "succeeded");
  return { ids, processPaymobTransaction };
}

test("initiatePaymobCheckout releases the reservation and retries after intention creation fails", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { PaymobProviderError } = await import("../../src/modules/payments/paymob/paymob-client.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const notificationUrl = "https://api.capellacares.com/api/v1/payments/paymob/webhook";
  const redirectionUrl = "https://capellacares.com/checkout/payment-result";
  const payload = { fullName: "Provider Down", phone: "01012345678", email: "provider-down@example.com",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
    paymentMethod: "paymob" as const, items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] };
  const idempotencyKey = "78787878-7878-4787-8787-787878787878";

  await assert.rejects(
    module.initiatePaymobCheckout({ payload, idempotencyKey, now: new Date("2026-09-11T12:00:00Z"),
      config, notificationUrl, redirectionUrl,
      createIntention: async () => { throw new PaymobProviderError("Paymob intention request failed with status 400", { status: 400 }); } }),
    /failed with status 400/
  );

  const [session] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.idempotencyKey, idempotencyKey));
  const [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.checkoutSessionId, session.id));
  const reservations = await db.select().from(checkoutReservations).where(eq(checkoutReservations.checkoutSessionId, session.id));
  const [released] = await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId));
  assert.equal(attempt.status, "failed");
  assert.equal(session.state, "failed");
  assert.ok(reservations.every((reservation) => reservation.state === "released"));
  assert.equal(released.stockQty, 10);

  const recovered = await module.initiatePaymobCheckout({ payload, idempotencyKey,
    now: new Date("2026-09-11T12:01:00Z"), config, notificationUrl, redirectionUrl,
    createIntention: async () => ({ intentionId: "pi_after_failure", orderId: 9103,
      clientSecret: "recovered_secret", checkoutUrl: "https://checkout/recovered" }) });
  assert.equal(recovered.checkoutUrl, "https://checkout/recovered");
  const [reserved] = await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId));
  assert.equal(reserved.stockQty, 9);
});

test("initiatePaymobCheckout fails a definitive rejection without calling an unsupported lookup", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { PaymobProviderError } = await import("../../src/modules/payments/paymob/paymob-client.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const idempotencyKey = "d4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4";
  const payload = { fullName: "Lookup Throw", phone: "01012345678", email: "lookup-throw@example.com",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
    paymentMethod: "paymob" as const, items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] };

  await assert.rejects(module.initiatePaymobCheckout({
    payload, idempotencyKey, now: new Date("2026-09-11T12:00:00Z"), config,
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => { throw new PaymobProviderError("Paymob intention request failed with status 400", { status: 400 }); }
  }), /failed with status 400/);

  const [session] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.idempotencyKey, idempotencyKey));
  const [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.checkoutSessionId, session.id));
  const [variant] = await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId));
  assert.equal(attempt.status, "failed");
  assert.equal(session.state, "failed");
  assert.equal(variant.stockQty, 10);
});

test("initiatePaymobCheckout keeps stock held after an ambiguous failure without calling an unsupported lookup", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { PaymobProviderError } = await import("../../src/modules/payments/paymob/paymob-client.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const payload = { fullName: "Ambiguous Fail", phone: "01012345678", email: "ambiguous@example.com",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
    paymentMethod: "paymob" as const, items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] };
  const idempotencyKey = "a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1";

  await assert.rejects(module.initiatePaymobCheckout({
    payload, idempotencyKey, now: new Date("2026-09-11T12:00:00Z"), config,
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => { throw new PaymobProviderError("Paymob intention request timed out"); }
  }), /timed out/i);

  const [session] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.idempotencyKey, idempotencyKey));
  const [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.checkoutSessionId, session.id));
  const [variant] = await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId));
  assert.equal(attempt.status, "reconciliation_required");
  assert.equal(attempt.failureCode, "INTENTION_CREATION_AMBIGUOUS");
  assert.equal(session.state, "payment_pending");
  assert.equal(variant.stockQty, 9);

  const retried = await module.retryPaymobCheckout({
    checkoutId: session.publicId, config,
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    now: new Date("2026-09-11T12:01:00Z"),
    createIntention: async () => ({ intentionId: "pi_after_ambiguity", orderId: 9402,
      clientSecret: "retry_secret", checkoutUrl: "https://checkout/retry" })
  });
  assert.equal(retried.checkoutUrl, "https://checkout/retry");
  const attempts = await db.select().from(paymentAttempts)
    .where(eq(paymentAttempts.checkoutSessionId, session.id));
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].merchantReference, attempt.merchantReference);
  assert.equal(attempts[1].status, "pending");
});

test("an idempotent replay retries an ambiguous initiation without releasing reserved stock", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { PaymobProviderError } = await import("../../src/modules/payments/paymob/paymob-client.js");
  const ids = await getBaselineIds();
  const payload = { fullName: "Ambiguous Replay", phone: "01012345678", email: "ambiguous-replay@example.com",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
    paymentMethod: "paymob" as const, items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] };
  const idempotencyKey = "a2a2a2a2-a2a2-42a2-82a2-a2a2a2a2a2a2";
  await assert.rejects(initiatePaymobCheckout({ payload, idempotencyKey, config,
    notificationUrl, redirectionUrl, now: new Date("2026-09-11T12:00:00Z"),
    createIntention: async () => { throw new PaymobProviderError("network timeout"); }
  }), /network timeout/);
  const [before] = await db.select().from(checkoutSessions)
    .where(eq(checkoutSessions.idempotencyKey, idempotencyKey));

  const replayed = await initiatePaymobCheckout({ payload, idempotencyKey, config,
    notificationUrl, redirectionUrl, now: new Date("2026-09-11T12:01:00Z"),
    createIntention: async () => ({ intentionId: "pi_ambiguous_replay", orderId: 9403,
      clientSecret: "replayed_secret", checkoutUrl: "https://checkout/replayed" })
  });
  assert.equal(replayed.checkoutId, before.publicId);
  const [stock] = await db.select({ qty: productVariants.stockQty }).from(productVariants)
    .where(eq(productVariants.id, ids.firstVariantId));
  assert.equal(stock.qty, 9);
  const attempts = await db.select().from(paymentAttempts)
    .where(eq(paymentAttempts.checkoutSessionId, before.id));
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].failureCode, "INTENTION_CREATION_AMBIGUOUS");
  assert.equal(attempts[1].status, "pending");
});

test("initiatePaymobCheckout keeps the checkout recoverable when Paymob throttles with 429", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { PaymobProviderError } = await import("../../src/modules/payments/paymob/paymob-client.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const payload = { fullName: "Throttled", phone: "01012345678", email: "throttled@example.com",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
    paymentMethod: "paymob" as const, items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] };
  const idempotencyKey = "42942942-4294-4294-8294-429429429429";

  await assert.rejects(module.initiatePaymobCheckout({
    payload, idempotencyKey, now: new Date("2026-09-11T12:00:00Z"), config,
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => {
      throw new PaymobProviderError("Paymob intention request failed with status 429", { status: 429 });
    }
  }), /failed with status 429/);

  const [session] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.idempotencyKey, idempotencyKey));
  const [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.checkoutSessionId, session.id));
  const [reservation] = await db.select().from(checkoutReservations)
    .where(eq(checkoutReservations.checkoutSessionId, session.id));
  const [variant] = await db.select({ stockQty: productVariants.stockQty }).from(productVariants)
    .where(eq(productVariants.id, ids.firstVariantId));

  assert.equal(session.state, "payment_pending");
  assert.equal(attempt.status, "failed");
  assert.equal(reservation.state, "reserved");
  assert.equal(variant.stockQty, 9);

  let retryExpirationSeconds = 0;
  const recovered = await module.initiatePaymobCheckout({ payload, idempotencyKey,
    now: new Date("2026-09-11T12:01:00Z"), config,
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async (request) => {
      retryExpirationSeconds = request.expirationSeconds;
      return { intentionId: "pi_throttled_recovered", orderId: 9401,
        clientSecret: "recovered_secret", checkoutUrl: "https://checkout/recovered" };
    } });
  assert.equal(recovered.checkoutUrl, "https://checkout/recovered");
  assert.equal(retryExpirationSeconds, 1740,
    "the Paymob intention must expire with the remaining stock reservation");

  const [sessionAfter] = await db.select().from(checkoutSessions)
    .where(eq(checkoutSessions.idempotencyKey, idempotencyKey));
  const [reservationAfter] = await db.select().from(checkoutReservations)
    .where(eq(checkoutReservations.checkoutSessionId, sessionAfter.id));
  const attemptsAfter = await db.select().from(paymentAttempts)
    .where(eq(paymentAttempts.checkoutSessionId, sessionAfter.id))
    .orderBy(paymentAttempts.attemptNumber);
  const [variantAfter] = await db.select({ stockQty: productVariants.stockQty }).from(productVariants)
    .where(eq(productVariants.id, ids.firstVariantId));

  assert.equal(sessionAfter.id, session.id, "throttled retry must reuse the existing session");
  assert.equal(reservationAfter.id, reservation.id, "throttled retry must never release/recreate the reservation");
  assert.equal(reservationAfter.state, "reserved");
  assert.equal(variantAfter.stockQty, 9, "stock must stay held through the retry");
  assert.equal(sessionAfter.attemptCount, 2);
  assert.equal(attemptsAfter.length, 2);
  assert.equal(attemptsAfter[0].status, "failed");
  assert.equal(attemptsAfter[0].failureCode, "INTENTION_CREATION_THROTTLED");
  assert.equal(attemptsAfter[1].status, "pending");
  assert.equal(attemptsAfter[1].clientSecret, "recovered_secret");
});

test("concurrent Paymob initiations with one idempotency key never leak a duplicate-entry error", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const input = {
    payload: { fullName: "Race Customer", phone: "01012345678", email: "race@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob" as const,
      items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "95959595-9595-4959-8959-959595959595", config,
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_race_window", orderId: 9501,
      clientSecret: "race_secret", checkoutUrl: "https://checkout/race" })
  };

  const results = await Promise.allSettled([
    module.initiatePaymobCheckout(input),
    module.initiatePaymobCheckout(input)
  ]);

  for (const result of results) {
    if (result.status === "rejected") {
      const message = String(result.reason?.message ?? result.reason);
      assert.ok(!/Duplicate entry|ER_DUP_ENTRY|Failed query|insert into/i.test(message),
        `leaked database error: ${message}`);
      assert.ok(/still in progress|different checkout/i.test(message),
        `expected a clean domain error, got: ${message}`);
    }
  }
  assert.ok(results.some((result) => result.status === "fulfilled"));
  assert.equal((await db.select().from(checkoutSessions)).length, 1);
});

test("initiatePaymobCheckout does not recycle a failed attempt for a different cart on the same idempotency key", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { PaymobProviderError } = await import("../../src/modules/payments/paymob/paymob-client.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const notificationUrl = "https://api.capellacares.com/api/v1/payments/paymob/webhook";
  const redirectionUrl = "https://capellacares.com/checkout/payment-result";
  const idempotencyKey = "c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3";
  const payload = { fullName: "Reuse Guard", phone: "01012345678", email: "reuse-guard@example.com",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
    paymentMethod: "paymob" as const, items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] };

  await assert.rejects(module.initiatePaymobCheckout({
    payload, idempotencyKey, config, notificationUrl, redirectionUrl,
    createIntention: async () => { throw new PaymobProviderError("Paymob intention request failed with status 400", { status: 400 }); }
  }), /failed with status 400/);
  const [original] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.idempotencyKey, idempotencyKey));

  await assert.rejects(module.initiatePaymobCheckout({
    payload: { ...payload, items: [{ type: "product", variantId: ids.firstVariantId, qty: 2 }] },
    idempotencyKey, config, notificationUrl, redirectionUrl,
    createIntention: async () => { throw new Error("Should not start a different checkout"); }
  }), /idempotency key belongs to a different checkout/i);

  const sessions = await db.select().from(checkoutSessions).where(eq(checkoutSessions.idempotencyKey, idempotencyKey));
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].id, original.id);
  assert.equal(sessions[0].state, "failed");
});

test("processPaymobTransaction still creates the order for a payment that lands after expiry while its stock is free, and flags it once the stock is sold", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Late Payment", phone: "01012345678", email: "late@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    now: new Date("2026-09-11T12:00:00Z"),
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_late", orderId: 9017, clientSecret: "late_secret", checkoutUrl: "https://checkout" })
  });
  await releaseExpiredCheckoutReservations(new Date("2026-09-11T12:31:00Z"));
  const lateSuccess = () => processPaymobTransaction({ id: 7017, order: { id: 9017 }, amount_cents: 3500,
    currency: "EGP", integration_id: 123, success: true, pending: false, is_live: false,
    is_auth: false, is_capture: false, is_refunded: false, is_voided: false,
    has_parent_transaction: false, source_data: { type: "card" } });
  const stock = async () => (await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId)))[0]!.stockQty;
  const attempt = async () => (await db.select().from(paymentAttempts).where(eq(paymentAttempts.paymobOrderId, "9017")))[0]!;

  // Sold out in the meantime: nothing to fulfil, so staff refund it.
  await db.update(productVariants).set({ stockQty: 0 }).where(eq(productVariants.id, ids.firstVariantId));
  assert.equal((await lateSuccess()).outcome, "reconciliation_required");
  assert.equal((await attempt()).status, "reconciliation_required");
  assert.equal((await attempt()).paymobTransactionId, "7017");
  assert.equal(await stock(), 0);
  assert.equal((await db.select().from(orders)).length, 0);
  // Once parked for staff it stays with staff, even if Paymob repeats the message after a restock (they may have refunded it).
  await db.update(productVariants).set({ stockQty: 10 }).where(eq(productVariants.id, ids.firstVariantId));
  assert.equal((await lateSuccess()).outcome, "reconciliation_required");
  assert.equal((await db.select().from(orders)).length, 0);

  // A fresh late payment while the stock is free: the customer paid, so the order is created and the stock taken again.
  await db.update(productVariants).set({ stockQty: 10 }).where(eq(productVariants.id, ids.firstVariantId));
  await db.update(paymentAttempts).set({ status: "expired", failureCode: null, paymobTransactionId: null }).where(eq(paymentAttempts.paymobOrderId, "9017"));
  const result = await lateSuccess();
  assert.equal(result.outcome, "succeeded");
  assert.equal((await attempt()).status, "succeeded");
  assert.equal(await stock(), 9);
  assert.equal((await db.select().from(orders)).length, 1);
});

test("initiatePaymobCheckout does not return a payment link after its reservation is released", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const ids = await getBaselineIds();
  await assert.rejects(initiatePaymobCheckout({
    payload: { fullName: "Expired During Request", phone: "01012345678", email: "during@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    now: new Date("2026-09-11T12:00:00Z"),
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => {
      await releaseExpiredCheckoutReservations(new Date("2026-09-11T12:31:00Z"));
      return { intentionId: "pi_during", orderId: 9018, clientSecret: "during_secret", checkoutUrl: "https://checkout" };
    }
  }), /checkout is no longer payable/i);
  const [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.paymobIntentionId, "pi_during"));
  assert.equal(attempt?.paymobOrderId, "9018");
});

test("an unsigned refund amount in the callback is ignored; only authenticated inquiry sets the total", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Unsigned", phone: "01012345678", email: "unsigned@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_unsigned", orderId: 9021, clientSecret: "s", checkoutUrl: "https://checkout" })
  });
  const paid = { id: 7021, order: { id: 9021 }, amount_cents: 3500, currency: "EGP", integration_id: 123,
    success: true, pending: false, is_live: false, is_auth: false, is_capture: false,
    is_refunded: false, is_voided: false, has_parent_transaction: false, source_data: { type: "card" } };
  await processPaymobTransaction(paid, { verified: paid });
  // `refunded_amount_cents` is NOT part of Paymob's HMAC input list. Claiming a full refund in the body must not be able to mark the order refunded on its own.
  const forged = await processPaymobTransaction({ ...paid, is_refunded: true, refunded_amount_cents: 3500 },
    { verified: { ...paid, is_refunded: false, refunded_amount_cents: 0 } });
  const [order] = await db.select().from(orders).where(eq(orders.email, "unsigned@example.com"));
  assert.equal(order.refundedAmountCents, 0, "an unauthenticated refund amount never changes the total");
  assert.notEqual(order.providerPaymentStatus, "refunded");
  assert.ok(forged, "the outcome is still returned for auditing");
});

test("a signed refund uses the authenticated inquiry total and ignores the callback amount", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Proven", phone: "01012345678", email: "proven@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_proven", orderId: 9022, clientSecret: "s", checkoutUrl: "https://checkout" })
  });
  const paid = { id: 7022, order: { id: 9022 }, amount_cents: 3500, currency: "EGP", integration_id: 123,
    success: true, pending: false, is_live: false, is_auth: false, is_capture: false,
    is_refunded: false, is_voided: false, has_parent_transaction: false, source_data: { type: "card" } };
  await processPaymobTransaction(paid, { verified: paid });
  // The callback claims 3500 (a full refund); the authenticated provider read says 1200.
  await processPaymobTransaction({ ...paid, is_refunded: true, refunded_amount_cents: 3500 },
    { verified: { ...paid, is_refunded: true, refunded_amount_cents: 1200 } });
  const [order] = await db.select().from(orders).where(eq(orders.email, "proven@example.com"));
  assert.equal(order.refundedAmountCents, 1200, "the proven amount wins over the unsigned callback value");
  assert.equal(order.providerPaymentStatus, "partially_refunded");
});

test("processPaymobTransaction reflects a full dashboard refund without restocking the order", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Refunded", phone: "01012345678", email: "refunded@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_refunded", orderId: 9019, clientSecret: "refunded_secret", checkoutUrl: "https://checkout" })
  });
  const paid = { id: 7019, order: { id: 9019 }, amount_cents: 3500, currency: "EGP", integration_id: 123,
    success: true, pending: false, is_live: false, is_auth: false, is_capture: false,
    is_refunded: false, is_voided: false, has_parent_transaction: false, source_data: { type: "card" } };
  await processPaymobTransaction(paid);
  // Refund totals must come from authenticated inquiry evidence, not the unsigned callback body.
  await processPaymobTransaction({ ...paid, is_refunded: true, refunded_amount_cents: 3500 },
    { verified: { is_refunded: true, refunded_amount_cents: 3500 } });
  await processPaymobTransaction({ ...paid, is_refunded: true, refunded_amount_cents: 1200 },
    { verified: { is_refunded: true, refunded_amount_cents: 1200 } });
  const [order] = await db.select().from(orders).where(eq(orders.email, "refunded@example.com"));
  const [variant] = await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId));
  assert.equal(order.providerPaymentStatus, "refunded");
  assert.equal(order.refundedAmountCents, 3500);
  assert.equal(variant.stockQty, 9);
});

test("processPaymobTransaction stores the cumulative amount refunded by Paymob", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Partial Refund", phone: "01012345678", email: "partial@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
      paymentMethod: "paymob", items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "34343434-3434-4434-8434-343434343434",
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_partial", orderId: 9023,
      clientSecret: "partial_secret", checkoutUrl: "https://checkout" })
  });
  const paid = { id: 7023, order: { id: 9023 }, amount_cents: 3500, currency: "EGP", integration_id: 123,
    success: true, pending: false, is_live: false, is_auth: false, is_capture: false,
    is_refunded: false, is_voided: false, has_parent_transaction: false, source_data: { type: "card" } };
  await processPaymobTransaction(paid);
  await processPaymobTransaction({ ...paid, is_refunded: true, refunded_amount_cents: 1200 },
    { verified: { is_refunded: true, refunded_amount_cents: 1200 } });
  const [order] = await db.select().from(orders).where(eq(orders.email, "partial@example.com"));
  assert.equal(order.providerPaymentStatus, "partially_refunded");
  assert.equal((order as typeof order & { refundedAmountCents?: number }).refundedAmountCents, 1200);
});

test("retryPaymobCheckout does not return a payment link after its reservation is released during the provider request", async () => {
  const { initiatePaymobCheckout, retryPaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const notificationUrl = "https://api.capellacares.com/api/v1/payments/paymob/webhook";
  const redirectionUrl = "https://capellacares.com/checkout/payment-result";
  const first = await initiatePaymobCheckout({
    payload: { fullName: "Retry Expiry", phone: "01012345678", email: "retryexpiry@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
      paymentMethod: "paymob", items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "ffffffff-ffff-4fff-8fff-ffffffffffff", now: new Date("2026-09-11T12:00:00Z"),
    config, notificationUrl, redirectionUrl,
    createIntention: async () => ({ intentionId: "pi_retry_expiry_first", orderId: 9020,
      clientSecret: "first_secret", checkoutUrl: "https://checkout/first" })
  });
  await processPaymobTransaction({ id: 7020, order: { id: 9020 }, amount_cents: 3500,
    currency: "EGP", integration_id: 123, success: false, pending: false, is_live: false,
    is_auth: false, is_capture: false, is_refunded: false, is_voided: false,
    has_parent_transaction: false, source_data: { type: "card" } });
  await assert.rejects(retryPaymobCheckout({
    checkoutId: first.checkoutId, config, notificationUrl, redirectionUrl,
    now: new Date("2026-09-11T12:01:00Z"),
    createIntention: async () => {
      await releaseExpiredCheckoutReservations(new Date("2026-09-11T12:31:00Z"));
      return { intentionId: "pi_retry_expiry_second", orderId: 9021,
        clientSecret: "second_secret", checkoutUrl: "https://checkout/second" };
    }
  }), /checkout is no longer payable/i);
  const [attempt] = await db.select().from(paymentAttempts)
    .where(eq(paymentAttempts.paymobIntentionId, "pi_retry_expiry_second"));
  assert.equal(attempt?.paymobOrderId, "9021");
});
