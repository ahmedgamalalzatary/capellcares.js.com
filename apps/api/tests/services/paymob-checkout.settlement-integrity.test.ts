import assert from "node:assert/strict";

import test, { beforeEach } from "node:test";

import { eq } from "drizzle-orm";

import { db } from "@capella/database/src/db";

import { carts, checkoutReservations, checkoutSessions, offerItems, orderItems, orders, paymentAttempts, paymentWebhookEvents, productVariants } from "@capella/database/drizzle/schema";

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

test("retryPaymobCheckout refuses a retry while a sibling attempt's evidence is unresolved", async () => {
  // The customer-facing button is hidden in this state, but the mutation itself was not guarded: a direct POST still created a fresh intention while the FIRST payment's success callback was durably received but not yet applied — the customer then pays twice, and the second payment wins with stock reserved for only one.
  const { initiatePaymobCheckout, retryPaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const { receivePaymobCallback } = await import("../../src/modules/payments/paymob/paymob-webhook.service.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const notificationUrl = "https://api.capellacares.com/api/v1/payments/paymob/webhook";
  const redirectionUrl = "https://capellacares.com/checkout/payment-result";
  const first = await initiatePaymobCheckout({
    payload: { fullName: "Retry Guarded", phone: "01012345678", email: "retryguarded@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
      paymentMethod: "paymob", items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "abababab-1234-4abc-8abc-abababababab", now: new Date("2026-09-11T12:00:00Z"),
    config, notificationUrl, redirectionUrl,
    createIntention: async () => ({ intentionId: "pi_retry_guard_first", orderId: 9410,
      clientSecret: "first_secret", checkoutUrl: "https://checkout/first" })
  });
  // The first attempt fails, so the session IS retryable by status alone.
  await processPaymobTransaction({ id: 7410, order: { id: 9410 }, amount_cents: 3500,
    currency: "EGP", integration_id: 123, success: false, pending: false, is_live: false,
    is_auth: false, is_capture: false, is_refunded: false, is_voided: false,
    has_parent_transaction: false, source_data: { type: "card" } });
  // ...yet a SUCCESS callback for that same attempt is received and left unresolved.
  await receivePaymobCallback({ callbackType: "transaction", transaction: { id: 7410,
    order: { id: 9410 }, amount_cents: 3500, currency: "EGP", integration_id: 123, success: true,
    pending: false, is_live: false, is_auth: false, is_capture: false, is_refunded: false,
    is_voided: false, has_parent_transaction: false, source_data: { type: "card" } } });

  let intentions = 0;
  await assert.rejects(retryPaymobCheckout({
    checkoutId: first.checkoutId, config, notificationUrl, redirectionUrl,
    now: new Date("2026-09-11T12:01:00Z"),
    createIntention: async () => { intentions += 1; return { intentionId: "pi_retry_guard_second",
      orderId: 9411, clientSecret: "second_secret", checkoutUrl: "https://checkout/second" }; }
  }), /evidence|pending|received|retry/i);
  assert.equal(intentions, 0, "no second intention may be created while evidence is unresolved");
});

test("a third decline does not release reserved stock while evidence is unresolved", async () => {
  // Third decline releases the reservation, which frees stock the customer may already have paid for; with an unresolved callback outstanding the release must wait, or the eventual success has nothing left to fulfil and the stock is sold twice.
  const { receivePaymobCallback } = await import("../../src/modules/payments/paymob/paymob-webhook.service.js");
  const { releaseExpiredCheckoutReservations } = await import("../../src/modules/checkout/checkout-reservation.repository.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  const session = await createReservedCheckout({
    publicId: `checkout_${crypto.randomUUID()}`, idempotencyKey: crypto.randomUUID(), customerType: "guest",
    customerId: null, fullName: "Third Decline", phone: "+201012345678", email: "thirddecline@example.com",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
    notes: "", cartSnapshot: "[]", amountCents: 3500,
    reservationExpiresAt: new Date(Date.now() + 600_000),
    reservations: [{ variantId: ids.firstVariantId, qty: 2 }],
    initialAttempt: { merchantReference: "pi_third_decline", environment: "test", allowedIntegrationIds: [123],
      expiresAt: new Date(Date.now() + 600_000) }
  });
  // Three attempts used, the third declines, and an unrelated success callback for the same provider order is sitting unresolved in the inbox.
  await db.update(paymentAttempts).set({ attemptNumber: 3, paymobOrderId: "9510" })
    .where(eq(paymentAttempts.checkoutSessionId, session.id));
  await db.update(checkoutSessions).set({ attemptCount: 3 }).where(eq(checkoutSessions.id, session.id));
  await receivePaymobCallback({ callbackType: "transaction", transaction: { id: 7510,
    order: { id: 9510 }, amount_cents: 3500, currency: "EGP", integration_id: 123, success: true,
    pending: false, is_live: false, is_auth: false, is_capture: false, is_refunded: false,
    is_voided: false, has_parent_transaction: false, source_data: { type: "card" } } });

  await processPaymobTransaction({ id: 7510, order: { id: 9510 }, amount_cents: 3500, currency: "EGP",
    integration_id: 123, success: false, pending: false, is_live: false, is_auth: false,
    is_capture: false, is_refunded: false, is_voided: false, has_parent_transaction: false,
    source_data: { type: "card" } });

  const [variant] = await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId));
  assert.equal(variant.stockQty, 8, "stock must stay reserved while a success callback is unresolved");
  const [checkout] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.id, session.id));
  assert.equal(checkout.state, "payment_pending", "the session must not expire while evidence is unresolved");
  await releaseExpiredCheckoutReservations(new Date(Date.now() + 3_600_000));
  const [afterExpiryVariant] = await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId));
  const [afterExpiryCheckout] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.id, session.id));
  assert.equal(afterExpiryVariant.stockQty, 8, "expiry must not release stock behind queued financial evidence");
  assert.equal(afterExpiryCheckout.state, "payment_pending", "expiry must retain the held checkout for recovery");
});

test("initiatePaymobCheckout rejects an elapsed idempotent replay even before the expiry worker runs", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const ids = await getBaselineIds();
  const input = {
    payload: { fullName: "Elapsed Replay", phone: "01012345678", email: "elapsed@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
      paymentMethod: "paymob" as const,
      items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "12121212-1212-4212-8212-121212121212",
    config: { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
      secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
      enabledMethods: [{ method: "card" as const, integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 as const },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_elapsed", orderId: 9022,
      clientSecret: "elapsed_secret", checkoutUrl: "https://checkout" })
  };
  await initiatePaymobCheckout({ ...input, now: new Date("2026-09-11T12:00:00Z") });
  await assert.rejects(
    initiatePaymobCheckout({ ...input, now: new Date("2026-09-11T12:31:00Z") }),
    /checkout is no longer payable/i
  );
});

test("a third declined Paymob attempt releases the stock hold so the customer can start again", async () => {
  const { initiatePaymobCheckout, retryPaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const notificationUrl = "https://api.capellacares.com/api/v1/payments/paymob/webhook";
  const redirectionUrl = "https://capellacares.com/checkout/payment-result";
  const first = await initiatePaymobCheckout({ payload: { fullName: "Three Declines",
    phone: "01012345678", email: "three@example.com", governorate: "Cairo", cityArea: "Nasr City",
    addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
    items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "56565656-5656-4656-8656-565656565656", config, notificationUrl, redirectionUrl,
    createIntention: async () => ({ intentionId: "pi_three_1", orderId: 9031,
      clientSecret: "first", checkoutUrl: "https://checkout/1" }) });
  for (let attemptNumber = 1; attemptNumber <= 3; attemptNumber++) {
    const result = await processPaymobTransaction({ id: 7030 + attemptNumber,
      order: { id: 9030 + attemptNumber }, amount_cents: 3500, currency: "EGP",
      integration_id: 123, success: false, pending: false, is_live: false, is_auth: false,
      is_capture: false, is_refunded: false, is_voided: false, has_parent_transaction: false,
      source_data: { type: "card" } });
    assert.equal(result.outcome, "failed");
    if (attemptNumber < 3) {
      await retryPaymobCheckout({ checkoutId: first.checkoutId, config, notificationUrl, redirectionUrl,
        createIntention: async () => ({ intentionId: `pi_three_${attemptNumber + 1}`,
          orderId: 9031 + attemptNumber, clientSecret: `secret_${attemptNumber + 1}`,
          checkoutUrl: `https://checkout/${attemptNumber + 1}` }) });
      if (attemptNumber === 2) {
        await processPaymobTransaction({ id: 7031, order: { id: 9031 }, amount_cents: 3500,
          currency: "EGP", integration_id: 123, success: false, pending: false, is_live: false,
          is_auth: false, is_capture: false, is_refunded: false, is_voided: false,
          has_parent_transaction: false, source_data: { type: "card" } });
        const [stillReserved] = await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId));
        assert.equal(stillReserved.stockQty, 9, "an old duplicate decline must not release attempt three's stock");
      }
    }
  }
  const [session] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.publicId, first.checkoutId));
  const [variant] = await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId));
  assert.equal(session.state, "expired");
  assert.equal(variant.stockQty, 10);
  assert.equal((await db.select().from(orders)).length, 0);
});

test("a signed refund arriving before success is applied to the eventual order", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Premature Refund", phone: "01012345678", email: "premature-refund@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
      paymentMethod: "paymob", items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "90909090-9090-4090-8090-909090909090",
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_premature_refund", orderId: 9104,
      clientSecret: "premature_secret", checkoutUrl: "https://checkout" })
  });
  const refund = { id: 7104, order: { id: 9104 }, amount_cents: 3500, currency: "EGP", integration_id: 123,
    success: true, pending: false, is_live: false, is_auth: false, is_capture: false,
    is_refunded: true, refunded_amount_cents: 3500, is_voided: false, has_parent_transaction: false,
    source_data: { type: "card" } };

  const premature = await processPaymobTransaction(refund,
    { verified: { is_refunded: true, refunded_amount_cents: 3500 } });
  assert.equal(premature.outcome, "refund_pending_success");
  assert.equal((await db.select().from(orders)).length, 0);

  const staleDecline = await processPaymobTransaction({ ...refund, success: false,
    is_refunded: false, refunded_amount_cents: 0 });
  assert.equal(staleDecline.outcome, "rejected");
  const [afterDecline] = await db.select().from(paymentAttempts)
    .where(eq(paymentAttempts.paymobOrderId, "9104"));
  assert.equal(afterDecline.status, "pending");

  const unrelatedSuccess = await processPaymobTransaction({ ...refund, id: 7105,
    is_refunded: false, refunded_amount_cents: 0 });
  assert.equal(unrelatedSuccess.outcome, "rejected");
  assert.equal((await db.select().from(orders)).length, 0);

  const settled = await processPaymobTransaction({ ...refund, is_refunded: false, refunded_amount_cents: 0 });
  assert.equal(settled.outcome, "succeeded");
  const [order] = await db.select().from(orders).where(eq(orders.email, "premature-refund@example.com"));
  assert.equal(order.providerPaymentStatus, "refunded");
  assert.equal(order.refundedAmountCents, 3500);
});

test("the audit outcome commits atomically with the payment, so a crash cannot lose it", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Atomic", phone: "01012345678", email: "atomic@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "12121212-1212-4212-8212-121212121212",
    config, notificationUrl, redirectionUrl,
    createIntention: async () => ({ intentionId: "pi_atomic", orderId: 9411, clientSecret: "s", checkoutUrl: "https://checkout" })
  });
  const transaction = paidTransaction(9411, 8411);
  const result = await processPaymobTransaction(transaction, { audit: { transaction } });
  assert.equal(result.outcome, "succeeded");
  // The order and its audit outcome must both exist, or both be absent; previously the audit row was written by a separate call after the business transaction committed, so a crash in between lost the outcome while the order survived.
  assert.equal((await db.select().from(paymentWebhookEvents)).length, 1, "exactly one audit row for the success");
  assert.equal((await db.select().from(orders)).length, 1, "exactly one canonical order");
});

test("a rolled-back payment leaves no audit row claiming it was processed", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Rollback", phone: "01012345678", email: "rollback@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "13131313-1313-4313-8313-131313131313",
    config, notificationUrl, redirectionUrl,
    createIntention: async () => ({ intentionId: "pi_rollback", orderId: 9412, clientSecret: "s", checkoutUrl: "https://checkout" })
  });
  // A wrong amount is a safe `reconciliation_required`, not a throw, so corrupt the stored snapshot instead: the happy path then fails after deciding to create an order, which is the rollback we need to observe.
  const ids2 = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Rollback Two", phone: "01012345678", email: "rollback2@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids2.firstVariantId, qty: 1 }] },
    idempotencyKey: "14141414-1414-4414-8414-141414141414",
    config, notificationUrl, redirectionUrl,
    createIntention: async () => ({ intentionId: "pi_rollback2", orderId: 9413, clientSecret: "s", checkoutUrl: "https://checkout" })
  });
  const duplicate = { ...paidTransaction(9413, 8413) };
  // Corrupt the stored snapshot so the happy path throws after deciding to create an order.
  const [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.paymobOrderId, "9413"));
  const shippingSnapshot = "!SHIP9413";
  await db.update(checkoutSessions).set({ shippingSnapshot })
    .where(eq(checkoutSessions.id, attempt!.checkoutSessionId));
  await assert.rejects(processPaymobTransaction(duplicate, { audit: { transaction: duplicate } }),
    (error: unknown) => error instanceof SyntaxError && error.message.includes(shippingSnapshot),
    "the corrupt shipping snapshot must be the cause, not an earlier failure");
  assert.equal((await db.select().from(orders).where(eq(orders.email, "rollback2@example.com"))).length, 0,
    "no order survives the rollback");
  assert.equal((await db.select().from(paymentWebhookEvents)).length, 0,
    "and no audit row claims it was processed");
});

test("a failure after the order insert rolls the order and its audit row back", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Rollback Three", phone: "01012345678", email: "rollback3@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "15151515-1515-4515-8515-151515151515",
    config, notificationUrl, redirectionUrl,
    createIntention: async () => ({ intentionId: "pi_rollback3", orderId: 9414, clientSecret: "s", checkoutUrl: "https://checkout" })
  });
  const [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.paymobOrderId, "9414"));
  const [session] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.id, attempt!.checkoutSessionId));
  // Keep every amount identical and corrupt only the item reference: the order row inserts, then the order item fails its foreign key, so the rollback is observed after a write rather than before processing.
  const lines = JSON.parse(session!.cartSnapshot) as Array<Record<string, unknown>>;
  lines[0]!.variantId = 2_147_483_647;
  await db.update(checkoutSessions).set({ cartSnapshot: JSON.stringify(lines) })
    .where(eq(checkoutSessions.id, session!.id));
  const duplicate = { ...paidTransaction(9414, 8414) };
  await assert.rejects(processPaymobTransaction(duplicate, { audit: { transaction: duplicate } }),
    (error: unknown) => (error as { cause?: { code?: string } }).cause?.code === "ER_NO_REFERENCED_ROW_2",
    "the failure must be the order item foreign key, after the order row was inserted");
  assert.equal((await db.select().from(orders).where(eq(orders.email, "rollback3@example.com"))).length, 0,
    "the inserted order must be rolled back");
  assert.equal((await db.select().from(paymentWebhookEvents)).length, 0,
    "and no audit row claims it was processed");
});

test("a later, smaller authenticated refund never lowers a monotonic refund total", async () => {
  const { processPaymobTransaction } = await createPaidSession({
    email: "monotonic@example.com", idempotencyKey: "1b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b",
    intentionId: "pi_monotonic", orderId: 9308, txnId: 8311
  });
  const base = { ...paidTransaction(9308, 8311), is_refunded: true, refunded_amount_cents: 3500 };
  await processPaymobTransaction(base, { verified: { is_refunded: true, refunded_amount_cents: 3500 } });
  // An out-of-order or stale provider read reporting a smaller cumulative total must not walk the recorded refund backwards.
  await processPaymobTransaction({ ...base, refunded_amount_cents: 1200 },
    { verified: { is_refunded: true, refunded_amount_cents: 1200 } });
  const [order] = await db.select().from(orders).where(eq(orders.email, "monotonic@example.com"));
  assert.equal(order.refundedAmountCents, 3500, "the recorded refund total only ever increases");
  assert.equal(order.providerPaymentStatus, "refunded", "a fully refunded order stays fully refunded");
});

test("a growing authenticated refund is applied cumulatively", async () => {
  const { processPaymobTransaction } = await createPaidSession({
    email: "cumulative@example.com", idempotencyKey: "1c1c1c1c-1c1c-4c1c-8c1c-1c1c1c1c1c1c",
    intentionId: "pi_cumulative", orderId: 9309, txnId: 8312
  });
  const base = { ...paidTransaction(9309, 8312), is_refunded: true };
  await processPaymobTransaction({ ...base, refunded_amount_cents: 1000 },
    { verified: { is_refunded: true, refunded_amount_cents: 1000 } });
  await processPaymobTransaction({ ...base, refunded_amount_cents: 2500 },
    { verified: { is_refunded: true, refunded_amount_cents: 2500 } });
  const [order] = await db.select().from(orders).where(eq(orders.email, "cumulative@example.com"));
  assert.equal(order.refundedAmountCents, 2500);
  assert.equal(order.providerPaymentStatus, "partially_refunded");
});

test("processPaymobTransaction rejects a wrong-amount callback after the payment already succeeded", async () => {
  const { processPaymobTransaction } = await createPaidSession({
    email: "post-success-amount@example.com", idempotencyKey: "a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2",
    intentionId: "pi_post_success_amount", orderId: 9301, txnId: 8301
  });

  const result = await processPaymobTransaction({
    ...paidTransaction(9301, 8302), amount_cents: 9999
  });

  assert.equal(result.outcome, "rejected");
});

test("processPaymobTransaction rejects an out-of-order decline after the payment already succeeded", async () => {
  const { processPaymobTransaction } = await createPaidSession({
    email: "post-success-decline@example.com", idempotencyKey: "b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3",
    intentionId: "pi_post_success_decline", orderId: 9302, txnId: 8303
  });

  const result = await processPaymobTransaction({
    ...paidTransaction(9302, 8304), success: false
  });

  assert.equal(result.outcome, "rejected");
});

test("an unsigned environment claim cannot settle or block a payment after success", async () => {
  // `is_live` is outside Paymob's HMAC input list, so it is not evidence of anything; it previously decided acceptance — flipping it rejected a genuine payment, and holding the HMAC secret would have let an attacker do the same — the environment that governs the callback is the one recorded on the local attempt.
  const { processPaymobTransaction } = await createPaidSession({
    email: "post-success-env@example.com", idempotencyKey: "c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c4c4",
    intentionId: "pi_post_success_env", orderId: 9303, txnId: 8305
  });

  // A duplicate success whose flag claims "live" is still the same genuine payment.
  assert.equal((await processPaymobTransaction({
    ...paidTransaction(9303, 8305), is_live: true
  })).outcome, "succeeded", "an unsigned flag must not reject a real payment");
  // And a refund is still applied on its verified amount regardless of the flag.
  assert.equal((await processPaymobTransaction({
    ...paidTransaction(9303, 8305), is_live: true, is_refunded: true, refunded_amount_cents: 3500
  }, { verified: { is_refunded: true, refunded_amount_cents: 3500 } })).outcome, "refunded",
    "an unsigned flag must not block a real refund");

  // A genuinely mismatched environment is still caught, but only from the AUTHENTICATED inquiry, which is evidence rather than an unsigned callback field.
  assert.equal((await processPaymobTransaction({
    ...paidTransaction(9303, 8305), is_live: false, is_refunded: true, refunded_amount_cents: 3500
  }, { verified: { is_refunded: true, refunded_amount_cents: 3500, environment: "live" } })).outcome, "rejected",
    "a verified environment that disagrees with the local attempt must reject");
});

test("processPaymobTransaction flags a second distinct capture for reconciliation instead of acknowledging success", async () => {
  const { processPaymobTransaction } = await createPaidSession({
    email: "post-success-double-capture@example.com",
    idempotencyKey: "d5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d5d5d5",
    intentionId: "pi_post_success_double", orderId: 9304, txnId: 8306
  });

  const result = await processPaymobTransaction(paidTransaction(9304, 8307));

  assert.equal(result.outcome, "reconciliation_required");
  const [attempt] = await db.select().from(paymentAttempts)
    .where(eq(paymentAttempts.paymobOrderId, "9304")).limit(1);
  assert.equal(attempt.status, "succeeded");
  assert.equal(attempt.failureCode, "SECOND_CAPTURE_AFTER_SUCCESS");
  assert.equal((await db.select().from(orders).where(eq(orders.email, "post-success-double-capture@example.com"))).length, 1);
});

test("second-capture flag keeps the post-success flow intact for duplicates and refunds", async () => {
  const { processPaymobTransaction } = await createPaidSession({
    email: "post-success-flag-continues@example.com",
    idempotencyKey: "1a1a1a1a-1a1a-4a1a-8a1a-1a1a1a1a1a1a",
    intentionId: "pi_post_success_flag", orderId: 9307, txnId: 8310
  });

  const secondCapture = await processPaymobTransaction(paidTransaction(9307, 8311));
  assert.equal(secondCapture.outcome, "reconciliation_required");

  const duplicate = await processPaymobTransaction(paidTransaction(9307, 8310));
  assert.equal(duplicate.outcome, "succeeded");

  const refund = await processPaymobTransaction({
    ...paidTransaction(9307, 8310), is_refunded: true, refunded_amount_cents: 3500
  }, { verified: { is_refunded: true, refunded_amount_cents: 3500 } });
  assert.equal(refund.outcome, "refunded");

  const [attempt] = await db.select().from(paymentAttempts)
    .where(eq(paymentAttempts.paymobOrderId, "9307")).limit(1);
  assert.equal(attempt.status, "succeeded");
  assert.equal(attempt.failureCode, "SECOND_CAPTURE_AFTER_SUCCESS");
  const [order] = await db.select().from(orders)
    .where(eq(orders.email, "post-success-flag-continues@example.com")).limit(1);
  assert.equal(order.providerPaymentStatus, "refunded");
  assert.equal(order.refundedAmountCents, 3500);
});

test("processPaymobTransaction rejects a failed refund callback after the payment already succeeded", async () => {
  const { processPaymobTransaction } = await createPaidSession({
    email: "post-success-failed-refund@example.com",
    idempotencyKey: "e6e6e6e6-e6e6-4e6e-8e6e-e6e6e6e6e6e6",
    intentionId: "pi_post_success_failed_refund", orderId: 9305, txnId: 8308
  });

  const result = await processPaymobTransaction({
    ...paidTransaction(9305, 8308), is_refunded: true, refunded_amount_cents: 3500, success: false
  }, { verified: { is_refunded: true, refunded_amount_cents: 3500 } });

  assert.equal(result.outcome, "rejected");
  const [order] = await db.select().from(orders)
    .where(eq(orders.email, "post-success-failed-refund@example.com")).limit(1);
  assert.equal(order.providerPaymentStatus, "succeeded");
});

test("processPaymobTransaction still acknowledges a duplicate delivery of the original success", async () => {
  const { processPaymobTransaction } = await createPaidSession({
    email: "post-success-duplicate@example.com",
    idempotencyKey: "f7f7f7f7-f7f7-4f7f-8f7f-f7f7f7f7f7f7",
    intentionId: "pi_post_success_duplicate", orderId: 9306, txnId: 8309
  });

  const duplicate = await processPaymobTransaction(paidTransaction(9306, 8309));

  assert.equal(duplicate.outcome, "succeeded");
});

test("initiatePaymobCheckout uses the validated checkout context instead of re-pricing and re-quoting", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js").catch(() => null);
  const ids = await getBaselineIds();
  // The provided context prices one unit at 12.50, which differs from the seeded 35.00; re-pricing would compute 35.00 and mismatch expectedAmountCents — honouring the validated context is what lets this succeed with a single pricing pass.
  const priced = { items: [{ itemType: "product_variant", variantId: ids.firstVariantId, offerId: null,
    qty: 1, unitPrice: 12.5, lineTotal: 12.5 }], totalAmount: 12.5,
    reservations: [{ variantId: ids.firstVariantId, qty: 1 }] };
  const shippingService = { listDestinations: async () => { throw new Error("must not re-quote"); },
    quoteCheckout: async () => { throw new Error("must not re-quote"); },
    resolve: async () => { throw new Error("must not re-quote"); } };
  const result = await module?.initiatePaymobCheckout({
    payload: { fullName: "Context Buyer", phone: "01012345678", email: "context@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
      paymentMethod: "paymob", items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }],
      expectedAmountCents: 1250 },
    idempotencyKey: crypto.randomUUID(), now: new Date("2026-09-11T12:00:00Z"),
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://example.invalid/webhook", redirectionUrl: "https://example.invalid/result",
    createIntention: async () => ({ intentionId: "pi_context", orderId: 9010, clientSecret: "s",
      checkoutUrl: "https://eg.checkout.paymob.com/?publicKey=public&clientSecret=s" }),
    priced, shipping: null, shippingService
  });
  assert.equal(result?.kind, "paymob_redirect");
  const [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.paymobOrderId, "9010")).limit(1);
  const [session] = await db.select().from(checkoutSessions)
    .where(eq(checkoutSessions.id, attempt?.checkoutSessionId ?? -1)).limit(1);
  assert.equal(session?.amountCents, 1250, "the session must record the validated amount, not a re-priced one");
});

test("a paid bundle order keeps the components it was sold with after the offer changes", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: {
      fullName: "Bundle Buyer", phone: "01012345678", email: "bundle@capella.test", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "offer", offerId: ids.offerId, qty: 2 }]
    },
    idempotencyKey: "bundle-history", config, notificationUrl, redirectionUrl,
    createIntention: async () => ({ intentionId: "pi_bundle", orderId: 9300, clientSecret: "secret", checkoutUrl: "https://checkout" })
  });
  const [session] = await db.select().from(checkoutSessions);
  const result = await processPaymobTransaction({ ...paidTransaction(9300, 99_300), amount_cents: session!.amountCents });
  assert.equal(result.outcome, "succeeded");

  // After the sale the offer loses one of its products. Reports must still see what was actually sold.
  await db.delete(offerItems).where(eq(offerItems.variantId, ids.secondVariantId));

  const [line] = await db.select().from(orderItems).where(eq(orderItems.orderId, result.orderId!));
  assert.equal(line!.itemType, "offer");
  assert.deepEqual(JSON.parse(line!.snapshotComponents ?? "null"), [
    { variantId: ids.firstVariantId, qty: 1, unitPrice: 35, sizeLabel: "100ml" },
    { variantId: ids.secondVariantId, qty: 1, unitPrice: 55, sizeLabel: "200ml" }
  ]);
});
