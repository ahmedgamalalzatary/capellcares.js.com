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

test("initiatePaymobCheckout reserves stock and persists provider IDs without creating an order", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js").catch(() => null);
  const ids = await getBaselineIds();
  const now = new Date("2026-09-11T12:00:00Z");
  const result = await module?.initiatePaymobCheckout({
    payload: {
      fullName: "Test Customer", phone: "01012345678", email: "test@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1",
      buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 2 }]
    },
    idempotencyKey: "11111111-1111-4111-8111-111111111111",
    now,
    config: {
      mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800
    },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({
      intentionId: "pi_test_abc", orderId: 9001, clientSecret: "client_secret",
      checkoutUrl: "https://eg.checkout.paymob.com/?publicKey=public&clientSecret=client_secret"
    })
  });

  const [attempt] = await db.select().from(paymentAttempts)
    .where(eq(paymentAttempts.paymobIntentionId, "pi_test_abc")).limit(1);
  const [session] = await db.select().from(checkoutSessions)
    .where(eq(checkoutSessions.id, attempt?.checkoutSessionId ?? -1)).limit(1);
  const [variant] = await db.select({ stockQty: productVariants.stockQty }).from(productVariants)
    .where(eq(productVariants.id, ids.firstVariantId)).limit(1);

  assert.equal(result?.kind, "paymob_redirect");
  assert.equal(result?.checkoutUrl, "https://eg.checkout.paymob.com/?publicKey=public&clientSecret=client_secret");
  assert.equal(attempt?.paymobOrderId, "9001");
  assert.equal(attempt?.status, "pending");
  assert.equal(session?.shippingAmountCents, 0);
  assert.equal(session?.reservationExpiresAt.toISOString(), "2026-09-11T12:30:00.000Z");
  assert.equal(variant?.stockQty, 8);
  assert.equal((await db.select().from(orders)).length, 0);
});

test("initiatePaymobCheckout reuses a completed initiation for the same idempotency key", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js").catch(() => null);
  const ids = await getBaselineIds();
  let networkCalls = 0;
  const input = {
    payload: {
      fullName: "Replay Customer", phone: "01012345678", email: "replay@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
      paymentMethod: "paymob" as const, items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 2 }]
    },
    idempotencyKey: "22222222-2222-4222-8222-222222222222",
    now: new Date("2026-09-11T12:00:00Z"),
    config: {
      mode: "test" as const, baseUrl: "https://accept.paymob.com" as const, secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card" as const, integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 as const
    },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => {
      networkCalls += 1;
      return { intentionId: "pi_test_replay", orderId: 9002, clientSecret: "replay_secret",
        checkoutUrl: "https://eg.checkout.paymob.com/?publicKey=public&clientSecret=replay_secret" };
    }
  };

  const first = await module?.initiatePaymobCheckout(input);
  const second = await module?.initiatePaymobCheckout(input);
  const [variant] = await db.select({ stockQty: productVariants.stockQty }).from(productVariants)
    .where(eq(productVariants.id, ids.firstVariantId)).limit(1);

  assert.deepEqual(second, first);
  assert.equal(networkCalls, 1);
  assert.equal(variant?.stockQty, 8);
  assert.equal((await db.select().from(checkoutSessions)).length, 1);
});

test("processPaymobTransaction creates one paid order and finalizes reserved stock", async () => {
  const checkoutModule = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const webhookModule = await import("../../src/modules/payments/paymob/paymob-transaction.service.js").catch(() => null);
  const ids = await getBaselineIds();
  await checkoutModule.initiatePaymobCheckout({
    payload: {
      fullName: "Paid Customer", phone: "01012345678", email: "paid@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 2 }]
    },
    idempotencyKey: "33333333-3333-4333-8333-333333333333",
    config: {
      mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
      enabledMethods: [{ method: "card", integrationId: 123 }], canInitiatePayments: true, intentionExpirationSeconds: 1800
    },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_test_paid", orderId: 9003, clientSecret: "paid_secret", checkoutUrl: "https://checkout" })
  });
  const transaction = {
    id: 7001, order: { id: 9003 }, amount_cents: 7000, currency: "EGP", integration_id: 123,
    success: true, pending: false, is_live: false, is_auth: false, is_capture: false,
    is_refunded: false, is_voided: false, has_parent_transaction: false, is_standalone_payment: true,
    source_data: { type: "card", pan: "1234", sub_type: "MasterCard" }
  };

  const first = await webhookModule?.processPaymobTransaction(transaction);
  const second = await webhookModule?.processPaymobTransaction(transaction);
  const createdOrders = await db.select().from(orders).where(eq(orders.paymentAttemptId, first?.paymentAttemptId ?? -1));
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, first?.orderId ?? -1));
  const [reservation] = await db.select().from(checkoutReservations)
    .where(eq(checkoutReservations.checkoutSessionId, first?.checkoutSessionId ?? -1)).limit(1);
  const [variant] = await db.select({ stockQty: productVariants.stockQty }).from(productVariants)
    .where(eq(productVariants.id, ids.firstVariantId)).limit(1);

  assert.equal(first?.outcome, "succeeded");
  assert.equal(second?.orderId, first?.orderId);
  assert.equal(createdOrders.length, 1);
  assert.equal(createdOrders[0]?.providerPaymentStatus, "succeeded");
  assert.equal(createdOrders[0]?.paymentStatus, "accepted");
  assert.equal(items.length, 1);
  assert.equal(reservation?.state, "finalized");
  assert.equal(variant?.stockQty, 8);
});

test("processPaymobTransaction clears a registered customer's stored cart after a successful payment", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  const oldLine = { type: "product" as const, productId: ids.productOneId, variantId: ids.firstVariantId, qty: 1 };
  await db.insert(carts).values({ customerId: ids.customerId, lines: [oldLine] });
  await initiatePaymobCheckout({
    payload: {
      customerId: ids.customerId, fullName: "Paid Customer", phone: "01012345678", email: "paid@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
      paymentMethod: "paymob", items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
    },
    idempotencyKey: "34343434-3434-4434-8434-343434343434",
    config: {
      mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800
    },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_cart_clear", orderId: 9034, clientSecret: "secret_34", checkoutUrl: "https://checkout" })
  });

  const result = await processPaymobTransaction({
    id: 7034, order: { id: 9034 }, amount_cents: 3500, currency: "EGP", integration_id: 123,
    success: true, pending: false, is_live: false, is_auth: false, is_capture: false,
    is_refunded: false, is_voided: false, has_parent_transaction: false, source_data: { type: "card" }
  });
  const [storedCart] = await db.select({ lines: carts.lines }).from(carts).where(eq(carts.customerId, ids.customerId));

  assert.equal(result.outcome, "succeeded");
  assert.deepEqual(storedCart?.lines, []);
});

test("initiatePaymobCheckout rejects reusing an idempotency key for a different cart", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const ids = await getBaselineIds();
  const base = {
    payload: { fullName: "Conflict", phone: "01012345678", email: "conflict@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob" as const,
      items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "55555555-5555-4555-8555-555555555555",
    config: { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const, secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card" as const, integrationId: 123 }], canInitiatePayments: true,
      intentionExpirationSeconds: 1800 as const },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_conflict", orderId: 9004, clientSecret: "conflict_secret", checkoutUrl: "https://checkout" })
  };
  await module.initiatePaymobCheckout(base);
  await assert.rejects(module.initiatePaymobCheckout({
    ...base,
    payload: { ...base.payload, items: [{ type: "product", variantId: ids.firstVariantId, qty: 2 }] }
  }), /idempotency key belongs to a different checkout/i);
});

test("initiatePaymobCheckout never reopens a completed payment on idempotent replay", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  const input = {
    payload: { fullName: "Completed", phone: "01012345678", email: "completed@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob" as const,
      items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 2 }] },
    idempotencyKey: "66666666-6666-4666-8666-666666666666",
    config: { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const, secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card" as const, integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 as const },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_completed", orderId: 9010, clientSecret: "completed_secret", checkoutUrl: "https://checkout" })
  };
  await initiatePaymobCheckout(input);
  await processPaymobTransaction({ id: 7010, order: { id: 9010 }, amount_cents: 7000, currency: "EGP",
    integration_id: 123, success: true, pending: false, is_live: false, is_auth: false, is_capture: false,
    is_refunded: false, is_voided: false, has_parent_transaction: false, source_data: { type: "card" } });

  await assert.rejects(initiatePaymobCheckout(input), /checkout already completed/i);
});

test("initiatePaymobCheckout never reopens an expired reservation on idempotent replay", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const ids = await getBaselineIds();
  const input = {
    payload: { fullName: "Expired", phone: "01012345678", email: "expired@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob" as const,
      items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "77777777-7777-4777-8777-777777777777",
    config: { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const, secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card" as const, integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 as const },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_expired", orderId: 9011, clientSecret: "expired_secret", checkoutUrl: "https://checkout" })
  };
  await initiatePaymobCheckout(input);
  await db.update(checkoutSessions).set({ state: "expired" }).where(eq(checkoutSessions.idempotencyKey, input.idempotencyKey));

  await assert.rejects(initiatePaymobCheckout(input), /checkout is no longer payable/i);
});

test("processPaymobTransaction accepts the wallet integration offered alongside cards", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Wallet Customer", phone: "01012345678", email: "wallet@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "88888888-8888-4888-8888-888888888888",
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }, { method: "wallet", integrationId: 456 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_wallet", orderId: 9012, clientSecret: "wallet_secret", checkoutUrl: "https://checkout" })
  });
  const result = await processPaymobTransaction({ id: 7012, order: { id: 9012 }, amount_cents: 3500,
    currency: "EGP", integration_id: 456, success: true, pending: false, is_live: false,
    is_auth: false, is_capture: false, is_refunded: false, is_voided: false,
    has_parent_transaction: false, source_data: { type: "wallet" } });
  assert.equal(result.outcome, "succeeded");
});

test("initiatePaymobCheckout sends the processed callback when wallets are offered", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const ids = await getBaselineIds();
  let notificationUrl: string | undefined;
  await initiatePaymobCheckout({
    payload: { fullName: "Mixed Methods", phone: "01012345678", email: "mixed@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "99999999-9999-4999-8999-999999999999",
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }, { method: "wallet", integrationId: 456 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async (request) => {
      notificationUrl = request.notificationUrl;
      return { intentionId: "pi_mixed", orderId: 9013, clientSecret: "mixed_secret", checkoutUrl: "https://checkout" };
    }
  });
  assert.equal(notificationUrl, "https://api.capellacares.com/api/v1/payments/paymob/webhook");
});

test("initiatePaymobCheckout gives Paymob a return URL that identifies the checkout", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const ids = await getBaselineIds();
  let providerReturnUrl: string | undefined;
  const result = await initiatePaymobCheckout({
    payload: { fullName: "Return Customer", phone: "01012345678", email: "return@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "19191919-1919-4919-8919-191919191919",
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result?campaign=fall",
    createIntention: async (request) => {
      providerReturnUrl = request.redirectionUrl;
      return { intentionId: "pi_return", orderId: 9019, clientSecret: "return_secret", checkoutUrl: "https://checkout" };
    }
  });

  assert.equal(providerReturnUrl,
    `https://capellacares.com/checkout/payment-result?campaign=fall&checkoutId=${encodeURIComponent(result.checkoutId)}`);
});

test("an early callback cannot settle by an unsigned reference before signed order binding", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  let earlyOutcome: string | undefined;

  await initiatePaymobCheckout({
    payload: { fullName: "Fast payer", phone: "01012345678", email: "fast@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "12121212-1212-4212-8212-121212121212",
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async (request) => {
      const result = await processPaymobTransaction({ id: 7112, order: { id: 9112, merchant_order_id: request.specialReference },
        amount_cents: 3500, currency: "EGP", integration_id: 123, success: true, pending: false, is_live: false,
        is_auth: false, is_capture: false, is_refunded: false, is_voided: false, has_parent_transaction: false,
        source_data: { type: "card" } });
      earlyOutcome = result.outcome;
      return { intentionId: "pi_fast", orderId: 9112, clientSecret: "fast_secret", checkoutUrl: "https://checkout" };
    }
  });

  assert.notEqual(earlyOutcome, "succeeded",
    "a callback whose signed order id is not yet recorded must NOT be settled via the unsigned reference");
  assert.equal((await db.select().from(orders).where(eq(orders.email, "fast@example.com"))).length, 0,
    "no order may be created while the signed provider order id is unknown");
  // Durable intake is the controller's job (verified in paymob-webhook.routes.test.ts): a real callback always lands in the inbox before processing, so this early notification is retained and reprocessed rather than lost; what must never happen is settling it here on the strength of an unsigned field.
  const [stored] = await db.select().from(paymentAttempts)
    .where(eq(paymentAttempts.paymobOrderId, "9112"));
  assert.ok(stored, "the attempt is recorded and will match this callback once its id is saved");
});

test("a callback cannot be re-pointed at another checkout by rewriting an unsigned field", async () => {
  // `order.id` IS covered by Paymob's HMAC while `order.merchant_order_id` is NOT; matching a callback by the merchant reference therefore let anyone holding one validly-signed callback rewrite that field and have it still verify, redirecting the payment at will onto a checkout they do not own — correlation must rest only on signed fields.
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const notificationUrl = "https://api.capellacares.com/api/v1/payments/paymob/webhook";
  const redirectionUrl = "https://capellacares.com/checkout/payment-result";

  const victim = await initiatePaymobCheckout({
    payload: { fullName: "Victim", phone: "01012345678", email: "victim@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
      paymentMethod: "paymob", items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "ccccccc1-2345-4ccc-8ccc-cccccccccccc", now: new Date("2026-09-11T12:00:00Z"),
    config, notificationUrl, redirectionUrl,
    createIntention: async (request) => ({ intentionId: "pi_victim", orderId: 9901,
      clientSecret: "victim_secret", checkoutUrl: "https://checkout/victim",
      specialReference: request.specialReference })
  });
  await initiatePaymobCheckout({
    payload: { fullName: "Attacker", phone: "01012345679", email: "attacker@example.com",
      governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 2", buildingApartment: "2",
      paymentMethod: "paymob", items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "ccccccc2-2345-4ccc-8ccc-cccccccccccc", now: new Date("2026-09-11T12:00:00Z"),
    config, notificationUrl, redirectionUrl,
    createIntention: async (request) => ({ intentionId: "pi_attacker", orderId: 9902,
      clientSecret: "attacker_secret", checkoutUrl: "https://checkout/attacker",
      specialReference: request.specialReference })
  });

  // The attacker holds a genuinely valid callback for their OWN order, then rewrites the unsigned merchant reference to point at the victim's checkout.
  const [attackerAttempt] = await db.select().from(paymentAttempts)
    .where(eq(paymentAttempts.paymobIntentionId, "pi_attacker"));
  // Blanking the SIGNED id is what forces correlation onto the unsigned field; any attempt whose provider order id is unknown (an intention created before it was recorded, a legacy row, or one deliberately cleared) currently falls back to merchant_order_id, and that fallback is attacker-reachable precisely because the field is unsigned.
  await db.update(paymentAttempts).set({ paymobOrderId: null })
    .where(eq(paymentAttempts.checkoutSessionId, victim.sessionId));
  const result = await processPaymobTransaction({
    id: 7901, order: { id: 9999, merchant_order_id: attackerAttempt!.merchantReference },
    amount_cents: 3500, currency: "EGP", integration_id: 123, success: true, pending: false, is_live: false,
    is_auth: false, is_capture: false, is_refunded: false, is_voided: false,
    has_parent_transaction: false, source_data: { type: "card" }
  });

  assert.notEqual(result.outcome, "succeeded",
    "an unsigned merchant reference must never be able to settle a checkout");
  assert.equal((await db.select().from(orders).where(eq(orders.email, "victim@example.com"))).length, 0,
    "a rewritten unsigned reference must never settle someone else's checkout");
  assert.equal((await db.select().from(orders).where(eq(orders.email, "attacker@example.com"))).length, 0,
    "nor may it settle the attacker's own checkout when the signed id does not match");
});

test("processPaymobTransaction records a matching decline without creating an order or releasing the reservation", async () => {
  const { initiatePaymobCheckout } = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  await initiatePaymobCheckout({
    payload: { fullName: "Declined", phone: "01012345678", email: "declined@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    config: { mode: "test", baseUrl: "https://accept.paymob.com", secretKey: "secret", publicKey: "public",
      hmacSecret: "hmac", apiKey: null, enabledMethods: [{ method: "card", integrationId: 123 }],
      canInitiatePayments: true, intentionExpirationSeconds: 1800 },
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_declined", orderId: 9014, clientSecret: "declined_secret", checkoutUrl: "https://checkout" })
  });
  const result = await processPaymobTransaction({ id: 7014, order: { id: 9014 }, amount_cents: 3500,
    currency: "EGP", integration_id: 123, success: false, pending: false, is_live: false,
    is_auth: false, is_capture: false, is_refunded: false, is_voided: false,
    has_parent_transaction: false, source_data: { type: "card" } });
  const [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.paymobOrderId, "9014"));
  const [session] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.id, attempt.checkoutSessionId));
  const [reservation] = await db.select().from(checkoutReservations).where(eq(checkoutReservations.checkoutSessionId, session.id));
  assert.equal(result.outcome, "failed");
  assert.equal(attempt.status, "failed");
  assert.equal(session.state, "payment_pending");
  assert.equal(reservation.state, "reserved");
  assert.equal((await db.select().from(orders)).length, 0);
});

test("retryPaymobCheckout allocates one new attempt against the existing reservation after a decline", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const initial = await module.initiatePaymobCheckout({
    payload: { fullName: "Retry Customer", phone: "01012345678", email: "retry@example.com", governorate: "Cairo",
      cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1", paymentMethod: "paymob",
      items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] },
    idempotencyKey: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", config,
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => ({ intentionId: "pi_retry_first", orderId: 9015, clientSecret: "first_secret", checkoutUrl: "https://checkout/first" })
  });
  await processPaymobTransaction({ id: 7015, order: { id: 9015 }, amount_cents: 3500,
    currency: "EGP", integration_id: 123, success: false, pending: false, is_live: false,
    is_auth: false, is_capture: false, is_refunded: false, is_voided: false,
    has_parent_transaction: false, source_data: { type: "card" } });
  let retryReturnUrl: string | undefined;
  const result = await module.retryPaymobCheckout({ checkoutId: initial.checkoutId, config,
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async (request) => {
      retryReturnUrl = request.redirectionUrl;
      return { intentionId: "pi_retry_second", orderId: 9016, clientSecret: "second_secret", checkoutUrl: "https://checkout/second" };
    } });
  const [session] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.publicId, initial.checkoutId));
  const attempts = await db.select().from(paymentAttempts).where(eq(paymentAttempts.checkoutSessionId, session.id));
  const [variant] = await db.select().from(productVariants).where(eq(productVariants.id, ids.firstVariantId));
  assert.equal(result.checkoutUrl, "https://checkout/second");
  assert.equal(retryReturnUrl,
    `https://capellacares.com/checkout/payment-result?checkoutId=${encodeURIComponent(initial.checkoutId)}`);
  assert.equal(session.attemptCount, 2);
  assert.equal(attempts.length, 2);
  assert.equal(variant.stockQty, 9);
  await assert.rejects(module.retryPaymobCheckout({ checkoutId: initial.checkoutId, config,
    notificationUrl: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    redirectionUrl: "https://capellacares.com/checkout/payment-result",
    createIntention: async () => { throw new Error("Should not create a third intention"); } }),
  /previous payment attempt has not failed/i);
});

test("initiatePaymobCheckout replays the latest attempt for an idempotency key", async () => {
  const module = await import("../../src/modules/checkout/paymob-checkout.service.js");
  const { processPaymobTransaction } = await import("../../src/modules/payments/paymob/paymob-transaction.service.js");
  const ids = await getBaselineIds();
  const config = { mode: "test" as const, baseUrl: "https://accept.paymob.com" as const,
    secretKey: "secret", publicKey: "public", hmacSecret: "hmac", apiKey: null,
    enabledMethods: [{ method: "card" as const, integrationId: 123 }],
    canInitiatePayments: true, intentionExpirationSeconds: 1800 as const };
  const notificationUrl = "https://api.capellacares.com/api/v1/payments/paymob/webhook";
  const redirectionUrl = "https://capellacares.com/checkout/payment-result";
  const payload = { fullName: "Replay Latest", phone: "01012345678", email: "replay-latest@example.com",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
    paymentMethod: "paymob" as const, items: [{ type: "product" as const, variantId: ids.firstVariantId, qty: 1 }] };
  const idempotencyKey = "56565656-5656-4656-8656-565656565656";
  const first = await module.initiatePaymobCheckout({
    payload, idempotencyKey, now: new Date("2026-09-11T12:00:00Z"), config, notificationUrl, redirectionUrl,
    createIntention: async () => ({ intentionId: "pi_replay_first", orderId: 9101,
      clientSecret: "first_secret", checkoutUrl: "https://checkout/first" })
  });
  await processPaymobTransaction({ id: 7101, order: { id: 9101 }, amount_cents: 3500,
    currency: "EGP", integration_id: 123, success: false, pending: false, is_live: false,
    is_auth: false, is_capture: false, is_refunded: false, is_voided: false,
    has_parent_transaction: false, source_data: { type: "card" } });
  await module.retryPaymobCheckout({ checkoutId: first.checkoutId, config, notificationUrl, redirectionUrl,
    now: new Date("2026-09-11T12:01:00Z"),
    createIntention: async () => ({ intentionId: "pi_replay_second", orderId: 9102,
      clientSecret: "second_secret", checkoutUrl: "https://checkout/second" }) });

  const replayed = await module.initiatePaymobCheckout({
    payload, idempotencyKey, now: new Date("2026-09-11T12:02:00Z"), config, notificationUrl, redirectionUrl,
    createIntention: async () => { throw new Error("Should not create a new intention for a replay"); }
  });

  assert.ok(replayed.checkoutUrl.includes("second_secret"),
    `expected the latest attempt's secret, got ${replayed.checkoutUrl}`);
});
