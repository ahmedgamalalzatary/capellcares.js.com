import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";

import { app } from "../../src/app.js";
import { getBaselineIds, resetApiTestDatabase } from "../helpers/database.js";
import { withTestServer } from "../helpers/request.js";
import { db } from "@capella/database/src/db";
import { checkoutSessions, collectionItems, collections, orders, paymentAttempts, variantDiscounts } from "@capella/database/drizzle/schema";

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? "dev-access-secret";

function issueCustomerToken(customerId: number) {
  return jwt.sign({ sub: customerId, role: "customer" }, ACCESS_SECRET, { expiresIn: "15m" });
}

beforeEach(async () => {
  await resetApiTestDatabase();
});

test("checkout route allows guest checkout when the email already exists", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        fullName: "Existing Guest",
        phone: "01012345678",
        email: "seed-customer@capella.test",
        governorate: "Cairo",
        cityArea: "Nasr City",
        addressLine: "Street 10",
        buildingApartment: "Building 4",
        paymentMethod: "cod",
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
      })
    });

    assert.equal(response.status, 201);
    assert.equal(response.json.kind, "cod_order");
    assert.ok(response.json.id);
  });
});

test("checkout route returns a pending COD payment status for a created order", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        fullName: "Pending COD",
        phone: "01012345678",
        email: "pending-cod@capella.test",
        governorate: "Cairo",
        cityArea: "Nasr City",
        addressLine: "Street 10",
        buildingApartment: "Building 4",
        paymentMethod: "cod",
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
      })
    });

    assert.equal(response.status, 201);
    assert.equal(response.json.paymentStatus, "pending");
    assert.match(response.json.orderCode, /^[A-Z]{4}-\d{3,}$/);

    const [order] = await db
      .select({ paymentStatus: orders.paymentStatus, orderCode: orders.orderCode })
      .from(orders)
      .where(eq(orders.id, response.json.id))
      .limit(1);

    assert.equal(order?.paymentStatus, "pending");
    assert.equal(order?.orderCode, response.json.orderCode);
  });
});

test("checkout route completes a free online-selected cart without starting a payment", async () => {
  const ids = await getBaselineIds();
  const now = Date.now();
  await db.insert(variantDiscounts).values({
    variantId: ids.firstVariantId,
    type: "percentage", value: "100.00",
    startsAt: new Date(now - 60_000), endsAt: new Date(now + 60_000), status: "active"
  });
  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        fullName: "Free Cart", phone: "01012345678", email: "free-cart@capella.test",
        governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 10",
        buildingApartment: "Building 4", paymentMethod: "paymob", expectedAmountCents: 0,
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
      })
    });
    assert.equal(response.status, 201, JSON.stringify(response.json));
    assert.equal(response.json.kind, "cod_order");
    assert.equal(response.json.paymentStatus, "accepted");
    assert.equal((await db.select().from(paymentAttempts)).length, 0);
  });
});

test("checkout route returns the same COD order for the same idempotency key", async () => {
  const ids = await getBaselineIds();
  const idempotencyKey = crypto.randomUUID();
  const body = JSON.stringify({
    fullName: "Idempotent COD", phone: "01012345678", email: "cod-idempotent@capella.test",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 10", buildingApartment: "4",
    paymentMethod: "cod", items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
  });

  await withTestServer(app, async (request) => {
    const responses = await Promise.all([1, 2].map(() => request("/api/v1/checkout", { method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": idempotencyKey }, body })));
    const createdResponse = responses.find((response) => response.status === 201);
    const replayResponse = responses.find((response) => response.status === 200);

    assert.ok(createdResponse);
    assert.ok(replayResponse);
    assert.deepEqual(replayResponse.json, createdResponse.json);
  });

  const created = await db.select().from(orders).where(eq(orders.email, "cod-idempotent@capella.test"));
  assert.equal(created.length, 1);
});

test("checkout route persists registered customer orders for authenticated customers", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST",
      headers: {
        "content-type": "application/json", "idempotency-key": crypto.randomUUID(),
        authorization: `Bearer ${issueCustomerToken(ids.customerId)}`
      },
      body: JSON.stringify({
        fullName: "Registered Customer",
        phone: "01012345678",
        email: "seed-customer@capella.test",
        governorate: "Cairo",
        cityArea: "Nasr City",
        addressLine: "Street 10",
        buildingApartment: "Building 4",
        paymentMethod: "cod",
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
      })
    });

    assert.equal(response.status, 201);

    const [order] = await db
      .select({ customerType: orders.customerType, customerId: orders.customerId })
      .from(orders)
      .where(eq(orders.id, response.json.id))
      .limit(1);

    assert.equal(order?.customerType, "registered");
    assert.equal(order?.customerId, ids.customerId);
  });
});

test("checkout route returns 503 without reserving stock when no Paymob integration is confirmed", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        fullName: "Paymob Pending Configuration",
        phone: "01012345678",
        email: "paymob-disabled@capella.test",
        governorate: "Cairo",
        cityArea: "Nasr City",
        addressLine: "Street 10",
        buildingApartment: "Building 4",
        paymentMethod: "paymob",
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
      })
    });

    assert.equal(response.status, 503);
    assert.deepEqual(response.json, { code: "PAYMENT_UNAVAILABLE", message: "Paymob checkout is not configured" });
  });

  assert.equal((await db.select({ id: orders.id }).from(orders)).length, 0);
  assert.equal((await db.select({ id: checkoutSessions.id }).from(checkoutSessions)).length, 0);
});

test("checkout route requires an idempotency key before Paymob initiation", async () => {
  const ids = await getBaselineIds();
  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fullName: "Paymob Idempotency", phone: "01012345678", email: "idempotency@capella.test",
        governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 10",
        buildingApartment: "4", paymentMethod: "paymob",
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
      })
    });
    assert.equal(response.status, 400);
    assert.deepEqual(response.json, { message: "Idempotency-Key header is required for checkout" });
  });
});

test("checkout status exposes only the local result for an opaque checkout ID", async () => {
  const publicId = `checkout_${crypto.randomUUID()}`;
  await db.insert(checkoutSessions).values({
    publicId, idempotencyKey: crypto.randomUUID(), customerType: "guest", fullName: "Status Test",
    phone: "+201012345678", email: "status@capella.test", governorate: "Cairo", cityArea: "Nasr City",
    addressLine: "Street 1", buildingApartment: "1", cartSnapshot: "[]", amountCents: 1000,
    shippingAmountCents: 0, currency: "EGP", state: "payment_pending", attemptCount: 1,
    reservationExpiresAt: new Date("2026-09-11T12:30:00Z")
  });
  await withTestServer(app, async (request) => {
    const response = await request(`/api/v1/checkout/${publicId}/status?success=true&amount_cents=1`);
    assert.equal(response.status, 200);
    assert.deepEqual(response.json, {
      checkoutId: publicId,
      status: "payment_pending",
      expiresAt: "2026-09-11T12:30:00.000Z",
      attemptsUsed: 1,
      latestAttemptStatus: null,
      canRetry: false,
      order: null
    });
  });
});

test("checkout retry remains unavailable while Paymob integrations are unconfirmed", async () => {
  await withTestServer(app, async (request) => {
    const response = await request(`/api/v1/checkout/checkout_${crypto.randomUUID()}/retry`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}"
    });
    assert.equal(response.status, 503);
    assert.deepEqual(response.json, { message: "Paymob checkout is not configured" });
  });
});

test("checkout status offers retry only after the latest attempt fails with time remaining", async () => {
  const publicId = `checkout_${crypto.randomUUID()}`;
  const [session] = await db.insert(checkoutSessions).values({
    publicId, idempotencyKey: crypto.randomUUID(), customerType: "guest", fullName: "Retry Status",
    phone: "+201012345678", email: "retry-status@capella.test", governorate: "Cairo", cityArea: "Nasr City",
    addressLine: "Street 1", buildingApartment: "1", cartSnapshot: "[]", amountCents: 1000,
    shippingAmountCents: 0, currency: "EGP", state: "payment_pending", attemptCount: 1,
    reservationExpiresAt: new Date(Date.now() + 30 * 60 * 1000)
  }).$returningId();
  await db.insert(paymentAttempts).values({
    checkoutSessionId: session.id, attemptNumber: 1, merchantReference: `capella_${crypto.randomUUID()}`,
    amountCents: 1000, currency: "EGP", environment: "test", status: "failed"
  });
  await withTestServer(app, async (request) => {
    const response = await request(`/api/v1/checkout/${publicId}/status`);
    assert.equal(response.status, 200);
    assert.equal(response.json.attemptsUsed, 1);
    assert.equal(response.json.latestAttemptStatus, "failed");
    assert.equal(response.json.canRetry, true);
  });
});

test("checkout status withdraws retry while a sibling attempt's payment evidence is still unresolved", async () => {
  const publicId = `checkout_${crypto.randomUUID()}`;
  const [session] = await db.insert(checkoutSessions).values({
    publicId, idempotencyKey: crypto.randomUUID(), customerType: "guest", fullName: "Retry Guard",
    phone: "+201012345678", email: "retry-guard@capella.test", governorate: "Cairo", cityArea: "Nasr City",
    addressLine: "Street 1", buildingApartment: "1", cartSnapshot: "[]", amountCents: 1000,
    shippingAmountCents: 0, currency: "EGP", state: "payment_pending", attemptCount: 2,
    reservationExpiresAt: new Date(Date.now() + 30 * 60 * 1000)
  }).$returningId();
  const orderId = 9601;
  // The latest attempt declined, so the existing rule would offer a retry.
  await db.insert(paymentAttempts).values({
    checkoutSessionId: session.id, attemptNumber: 2, merchantReference: `capella_${crypto.randomUUID()}`,
    amountCents: 1000, currency: "EGP", environment: "test", status: "failed"
  });
  // But attempt 1's callback is still queued. Paying again could double-charge a customer whose first payment is about to succeed, so retry must be withheld (P04).
  await db.insert(paymentAttempts).values({
    checkoutSessionId: session.id, attemptNumber: 1, merchantReference: `capella_${crypto.randomUUID()}`,
    amountCents: 1000, currency: "EGP", environment: "test", status: "pending", paymobOrderId: String(orderId)
  });
  const { receivePaymobCallback } = await import("../../src/modules/payments/paymob/paymob-webhook.service.js");
  await receivePaymobCallback({ callbackType: "transaction", transaction: {
    id: 7201, order: { id: orderId }, amount_cents: 1000, currency: "EGP", integration_id: 123,
    success: true, pending: false, is_live: false, is_auth: false, is_capture: false, is_refunded: false,
    is_voided: false, has_parent_transaction: false, source_data: { type: "card" } } });

  await withTestServer(app, async (request) => {
    const response = await request(`/api/v1/checkout/${publicId}/status`);
    assert.equal(response.status, 200);
    assert.equal(response.json.latestAttemptStatus, "failed");
    assert.equal(response.json.canRetry, false,
      "an unresolved sibling payment must withdraw retry, or the customer can be charged twice");
    const env = { PAYMOB_CARD_INTEGRATION_CONFIRMED: "true", PAYMOB_CARD_INTEGRATION_ID: "123",
      PAYMOB_SECRET_KEY: "synthetic", PAYMOB_PUBLIC_KEY: "synthetic", PAYMOB_HMAC_SECRET: "synthetic",
      PAYMOB_NOTIFICATION_URL: "https://example.invalid/webhook", PAYMOB_REDIRECTION_URL: "https://example.invalid/result" };
    const before = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
    Object.assign(process.env, env);
    try {
      const retry = await request(`/api/v1/checkout/${publicId}/retry`, { method: "POST" });
      assert.equal(retry.status, 409, "received payment evidence is a business conflict, not a server failure");
      assert.equal(retry.json.code, "PAYMENT_EVIDENCE_UNRESOLVED");
    } finally {
      for (const [key, value] of Object.entries(before)) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value;
      }
    }
  });
});

test("checkout reports Paymob provider failure without exposing provider details as a validation error", async () => {
  const ids = await getBaselineIds();
  const originalFetch = global.fetch;
  const previous = Object.fromEntries(["PAYMOB_SECRET_KEY", "PAYMOB_PUBLIC_KEY", "PAYMOB_HMAC_SECRET",
    "PAYMOB_CARD_INTEGRATION_ID", "PAYMOB_CARD_INTEGRATION_CONFIRMED", "PAYMOB_NOTIFICATION_URL",
    "PAYMOB_REDIRECTION_URL"].map((key) => [key, process.env[key]]));
  Object.assign(process.env, {
    PAYMOB_SECRET_KEY: "secret", PAYMOB_PUBLIC_KEY: "public", PAYMOB_HMAC_SECRET: "hmac",
    PAYMOB_CARD_INTEGRATION_ID: "123", PAYMOB_CARD_INTEGRATION_CONFIRMED: "true",
    PAYMOB_NOTIFICATION_URL: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    PAYMOB_REDIRECTION_URL: "https://capellacares.com/checkout/payment-result"
  });
  global.fetch = ((input, init) => String(input).startsWith("https://accept.paymob.com/")
    ? Promise.resolve(new Response("provider diagnostic", { status: 503 }))
    : originalFetch(input, init)) as typeof fetch;
  try {
    await withTestServer(app, async (request) => {
      const response = await request("/api/v1/checkout", {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ fullName: "Provider Failure", phone: "01012345678", email: "provider-failure@example.com",
          governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
          paymentMethod: "paymob", items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] })
      });
      assert.equal(response.status, 502);
      assert.deepEqual(response.json, { code: "PAYMENT_UNAVAILABLE", message: "Payment provider is temporarily unavailable" });
    });
  } finally {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test("checkout retry reports Paymob provider failure as a sanitized 502", async () => {
  const publicId = `checkout_${crypto.randomUUID()}`;
  const [session] = await db.insert(checkoutSessions).values({
    publicId, idempotencyKey: crypto.randomUUID(), customerType: "guest", fullName: "Retry Provider",
    phone: "+201012345678", email: "retry-provider@capella.test", governorate: "Cairo", cityArea: "Nasr City",
    addressLine: "Street 1", buildingApartment: "1", cartSnapshot: "[]", amountCents: 1000,
    shippingAmountCents: 0, currency: "EGP", state: "payment_pending", attemptCount: 1,
    reservationExpiresAt: new Date(Date.now() + 30 * 60 * 1000)
  }).$returningId();
  await db.insert(paymentAttempts).values({ checkoutSessionId: session.id, attemptNumber: 1,
    merchantReference: `capella_${crypto.randomUUID()}`, amountCents: 1000,
    currency: "EGP", environment: "test", status: "failed" });
  const originalFetch = global.fetch;
  const previous = Object.fromEntries(["PAYMOB_SECRET_KEY", "PAYMOB_PUBLIC_KEY", "PAYMOB_HMAC_SECRET",
    "PAYMOB_CARD_INTEGRATION_ID", "PAYMOB_CARD_INTEGRATION_CONFIRMED", "PAYMOB_NOTIFICATION_URL",
    "PAYMOB_REDIRECTION_URL"].map((key) => [key, process.env[key]]));
  Object.assign(process.env, { PAYMOB_SECRET_KEY: "secret", PAYMOB_PUBLIC_KEY: "public", PAYMOB_HMAC_SECRET: "hmac",
    PAYMOB_CARD_INTEGRATION_ID: "123", PAYMOB_CARD_INTEGRATION_CONFIRMED: "true",
    PAYMOB_NOTIFICATION_URL: "https://api.capellacares.com/api/v1/payments/paymob/webhook",
    PAYMOB_REDIRECTION_URL: "https://capellacares.com/checkout/payment-result" });
  global.fetch = ((input, init) => String(input).startsWith("https://accept.paymob.com/")
    ? Promise.resolve(new Response("provider diagnostic", { status: 503 }))
    : originalFetch(input, init)) as typeof fetch;
  try {
    await withTestServer(app, async (request) => {
      const response = await request(`/api/v1/checkout/${publicId}/retry`, {
        method: "POST", headers: { "content-type": "application/json" }, body: "{}"
      });
      assert.equal(response.status, 502);
      assert.deepEqual(response.json, { message: "Payment provider is temporarily unavailable" });
    });
  } finally {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test("checkout route rejects an invalid Bearer token without creating a guest order", async () => {
  const ids = await getBaselineIds();
  const before = await db.select({ id: orders.id }).from(orders);

  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer expired-or-invalid"
      },
      body: JSON.stringify({
        fullName: "Expired Customer",
        phone: "01012345678",
        email: "seed-customer@capella.test",
        governorate: "Cairo",
        cityArea: "Nasr City",
        addressLine: "Street 10",
        buildingApartment: "Building 4",
        paymentMethod: "cod",
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
      })
    });

    assert.equal(response.status, 401);
    assert.deepEqual(response.json, { message: "Unauthorized" });
  });

  const after = await db.select({ id: orders.id }).from(orders);
  assert.equal(after.length, before.length);
});

test("checkout route ignores guest-supplied customerId values", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        fullName: "Guest Spoof Attempt",
        phone: "01012345678",
        email: "guest-spoof@capella.test",
        governorate: "Cairo",
        cityArea: "Nasr City",
        addressLine: "Street 10",
        buildingApartment: "Building 4",
        paymentMethod: "cod",
        customerId: ids.customerId,
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
      })
    });

    assert.equal(response.status, 201);

    const [order] = await db
      .select({ customerType: orders.customerType, customerId: orders.customerId })
      .from(orders)
      .where(eq(orders.id, response.json.id))
      .limit(1);

    assert.equal(order?.customerType, "guest");
    assert.equal(order?.customerId, null);
  });
});

test("checkout route uses the authenticated customer id instead of trusting the request body", async () => {
  const ids = await getBaselineIds();

  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST",
      headers: {
        "content-type": "application/json", "idempotency-key": crypto.randomUUID(),
        authorization: `Bearer ${issueCustomerToken(ids.customerId)}`
      },
      body: JSON.stringify({
        fullName: "Authenticated Customer",
        phone: "01012345678",
        email: "seed-customer@capella.test",
        governorate: "Cairo",
        cityArea: "Nasr City",
        addressLine: "Street 10",
        buildingApartment: "Building 4",
        paymentMethod: "cod",
        customerId: ids.customerId + 999,
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
      })
    });

    assert.equal(response.status, 201);

    const [order] = await db
      .select({ customerType: orders.customerType, customerId: orders.customerId })
      .from(orders)
      .where(eq(orders.id, response.json.id))
      .limit(1);

    assert.equal(order?.customerType, "registered");
    assert.equal(order?.customerId, ids.customerId);
  });
});

test("checkout route accepts buyable collection items", async () => {
  const ids = await getBaselineIds();

  const [createdCollection] = await db
    .insert(collections)
    .values({
      slug: `route-collection-${Date.now()}`,
      arName: "مجموعة مسار",
      enName: "Route Collection",
      fixedPrice: "90.00",
      categoryId: ids.leafCategoryId,
      status: "active",
      visibility: "visible"
    })
    .$returningId();

  await db.insert(collectionItems).values([
    { collectionId: createdCollection.id, variantId: ids.firstVariantId, qty: 1 },
    { collectionId: createdCollection.id, variantId: ids.secondVariantId, qty: 1 }
  ]);

  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        fullName: "Collection Customer",
        phone: "01012345678",
        email: "collection-route@capella.test",
        governorate: "Cairo",
        cityArea: "Nasr City",
        addressLine: "Street 10",
        buildingApartment: "Building 4",
        paymentMethod: "cod",
        items: [{ type: "collection", collectionId: createdCollection.id, qty: 1 }]
      })
    });

    assert.equal(response.status, 201);
    assert.ok(response.json.id);
  });
});

test("checkout rejects a cart when the displayed total is stale", async () => {
  const ids = await getBaselineIds();
  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({ fullName: "Stale Price", phone: "01012345678", email: "stale-price@example.com",
        governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 10", buildingApartment: "4",
        paymentMethod: "cod", expectedAmountCents: 1,
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }] })
    });
    assert.equal(response.status, 409);
  });
  assert.equal((await db.select().from(orders).where(eq(orders.email, "stale-price@example.com"))).length, 0);
});

test("checkout route rate-limits repeated anonymous submissions", async () => {
  await withTestServer(app, async (request) => {
    const statuses: number[] = [];
    for (let index = 0; index < 21; index += 1) {
      const response = await request("/api/v1/checkout", {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: "{}"
      });
      statuses.push(response.status);
    }
    assert.equal(statuses.at(-1), 429);
  });
});

test("checkout retry rate-limits repeated requests", async () => {
  const checkoutId = `checkout_${crypto.randomUUID()}`;
  await withTestServer(app, async (request) => {
    let status = 0;
    for (let index = 0; index < 11; index += 1) {
      status = (await request(`/api/v1/checkout/${checkoutId}/retry`, { method: "POST" })).status;
    }
    assert.equal(status, 429);
  });
});

test("checkout status rate-limits repeated polling", async () => {
  const checkoutId = `checkout_${crypto.randomUUID()}`;
  await withTestServer(app, async (request) => {
    let status = 0;
    for (let index = 0; index < 121; index += 1) {
      status = (await request(`/api/v1/checkout/${checkoutId}/status`)).status;
    }
    assert.equal(status, 429);
  });
});

test("checkout rate limit buckets each forwarded client separately behind a proxy", async () => {
  await withTestServer(app, async (request) => {
    const post = (forwardedFor: string) =>
      request("/api/v1/checkout", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
          "x-forwarded-for": forwardedFor
        },
        body: "{}"
      });

    for (let index = 0; index < 20; index += 1) {
      await post("203.0.113.10");
    }

    assert.equal((await post("203.0.113.10")).status, 429);
    assert.notEqual((await post("203.0.113.11")).status, 429);
  });
});

test("checkout retries a rolled-back deadlock once and hides SQL on exhaustion", async (t) => {
  const ids = await getBaselineIds();
  const transaction = t.mock.method(db, "transaction", async () => {
    throw new Error("Failed query: update product_variants set stock_qty = ?", {
      cause: Object.assign(new Error("Deadlock"), { errno: 1213 })
    });
  });
  await withTestServer(app, async (request) => {
    const response = await request("/api/v1/checkout", {
      method: "POST",
      headers: { "x-forwarded-for": "192.0.2.34", "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        fullName: "Existing Guest",
        phone: "01012345678",
        email: "seed-customer@capella.test",
        governorate: "Cairo",
        cityArea: "Nasr City",
        addressLine: "Street 10",
        buildingApartment: "Building 4",
        paymentMethod: "cod",
        items: [{ type: "product", variantId: ids.firstVariantId, qty: 1 }]
      })
    });

    assert.equal(transaction.mock.callCount(), 2);
    assert.equal(response.status, 503);
    assert.doesNotMatch(JSON.stringify(response.json), /query|product_variants|stock_qty/i);
  });
});
