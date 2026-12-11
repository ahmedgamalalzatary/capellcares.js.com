import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@capella/database/src/db";
import { checkoutReservations, checkoutSessions, paymentAttempts, productVariants } from "@capella/database/drizzle/schema";
import type { CheckoutPayload } from "../../types/domain.js";
import { normalizeEgyptianPhone, normalizePromoCode, type CheckoutShippingQuote } from "@capella/shared";
import { createReservedCheckout } from "./checkout-reservation.repository.js";
import { hasUnresolvedFinancialEvidence, sessionPaymobOrderIds, unresolvedInboxOrderIds } from "./financial-evidence.repository.js";
import { CheckoutAmountChangedError, priceCheckout, requireConfirmedPromo, shippingWaivedCents } from "../orders/orders.service.js";
import { releasePromoReservation } from "../promos/promo-checkout.js";
import { resolveShippingForCheckout } from "../shipping/checkout-shipping-runtime.js";
import type { CheckoutShippingService } from "../shipping/checkout-shipping.service.js";
import { resolvePaymobConfig, type PaymobConfig } from "../payments/paymob/paymob-config.js";
import {
  createPaymobIntention,
  PaymobProviderError,
  type CreatePaymobIntentionInput
} from "../payments/paymob/paymob-client.js";

type PaymobIntention = {
  intentionId: string; orderId: number; clientSecret: string; checkoutUrl: string;
};

type IntentionCreator = (input: CreatePaymobIntentionInput) => Promise<PaymobIntention>;

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class PaymentEvidenceUnresolvedError extends Error {
  readonly code = "PAYMENT_EVIDENCE_UNRESOLVED";
  constructor() {
    super("A payment for this checkout is already received and awaiting confirmation; retry is not available yet");
  }
}

async function paymentEvidenceUnresolved(tx: DbTransaction, sessionId: number) {
  return hasUnresolvedFinancialEvidence(tx, sessionId,
    await unresolvedInboxOrderIds(await sessionPaymobOrderIds(tx, sessionId), { tx }));
}

/** Returns the stock held by a checkout's still-reserved lines and marks those lines released. Used when the provider rejects an initiation and when recycling an abandoned checkout. */
async function releaseReservedStock(tx: DbTransaction, sessionId: number) {
  const reservations = await tx.select().from(checkoutReservations)
    .where(and(eq(checkoutReservations.checkoutSessionId, sessionId),
      eq(checkoutReservations.state, "reserved"))).for("update");
  for (const reservation of reservations) {
    await tx.update(productVariants)
      .set({ stockQty: sql`${productVariants.stockQty} + ${reservation.qty}` })
      .where(eq(productVariants.id, reservation.variantId));
    await tx.update(checkoutReservations).set({ state: "released" })
      .where(eq(checkoutReservations.id, reservation.id));
  }
}

function isDefinitivePaymobRejection(error: unknown): boolean {
  if (!(error instanceof PaymobProviderError) || error.status == null) return false;
  return error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 409 &&
    error.status !== 429;
}

function isTransientPaymobRejection(error: unknown): boolean {
  if (!(error instanceof PaymobProviderError) || error.status == null) return false;
  return error.status === 429;
}

function isDuplicateEntryError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: string; cause?: { code?: string; cause?: { code?: string } } };
  return candidate.code === "ER_DUP_ENTRY" || candidate.cause?.code === "ER_DUP_ENTRY" ||
    candidate.cause?.cause?.code === "ER_DUP_ENTRY";
}

/** Records a confirmed provider rejection as a failed attempt and frees the stock it held. */
async function failPaymobInitiation(sessionId: number, attemptId: number) {
  await db.transaction(async (tx) => {
    const [session] = await tx.select().from(checkoutSessions).where(eq(checkoutSessions.id, sessionId)).for("update");
    if (!session) return;
    await tx.update(paymentAttempts)
      .set({ status: "failed", failureCode: "INTENTION_CREATION_FAILED" })
      .where(eq(paymentAttempts.id, attemptId));
    if (session.state === "completed" || await paymentEvidenceUnresolved(tx, sessionId)) return;
    await releaseReservedStock(tx, sessionId);
    await releasePromoReservation(tx, sessionId, "payment_failed");
    await tx.update(checkoutSessions).set({ state: "failed" })
      .where(eq(checkoutSessions.id, sessionId));
  });
}

/** A throttled (429) request never created an intention, but it is retryable: fail only the attempt so the session stays payable and keeps its stock hold. */
async function failThrottledPaymobAttempt(attemptId: number) {
  await db.update(paymentAttempts)
    .set({ status: "failed", failureCode: "INTENTION_CREATION_THROTTLED" })
    .where(eq(paymentAttempts.id, attemptId));
}

async function handleIntentionFailure(input: {
  error: unknown;
  sessionId: number;
  attemptId: number;
}): Promise<never> {
  if (isDefinitivePaymobRejection(input.error)) {
    await failPaymobInitiation(input.sessionId, input.attemptId);
  } else if (isTransientPaymobRejection(input.error)) {
    await failThrottledPaymobAttempt(input.attemptId);
  } else {
    await db.update(paymentAttempts)
      .set({ status: "reconciliation_required", failureCode: "INTENTION_CREATION_AMBIGUOUS" })
      .where(and(eq(paymentAttempts.id, input.attemptId), eq(paymentAttempts.status, "created")));
  }
  throw input.error;
}

function checkoutReturnUrl(redirectionUrl: string, checkoutId: string): string {
  const url = new URL(redirectionUrl);
  url.searchParams.set("checkoutId", checkoutId);
  return url.toString();
}

export async function initiatePaymobCheckout(input: {
  payload: CheckoutPayload;
  idempotencyKey: string;
  now?: Date;
  config: PaymobConfig;
  notificationUrl: string;
  redirectionUrl: string;
  createIntention?: IntentionCreator;
  shippingService?: CheckoutShippingService;
  priced?: Awaited<ReturnType<typeof priceCheckout>>;
  shipping?: CheckoutShippingQuote | null;
}) {
  if (!input.config.canInitiatePayments || !input.config.secretKey || !input.config.publicKey) {
    throw new Error("Paymob checkout is not configured");
  }
  // A repeat of a checkout that is still payable gets its payment link back before anything is re-priced, so a code paused
  // or used up since then cannot refuse the customer's own open payment.
  const replay = await replayPaymobCheckout(input.payload, input.idempotencyKey, input.config, input.now);
  if (replay) return replay;
  // A caller that already priced and quoted (e.g. submitCheckout) passes the validated context so it is never recomputed. Absent context, resolve it exactly as before.
  const priced = input.priced ?? await priceCheckout(input.payload, { idempotencyKey: input.idempotencyKey,
    ...(input.shippingService ? { shippingAvailable: true } : {}) });
  const promo = requireConfirmedPromo(priced, input.payload.promoAcceptedSales);
  const shipping = input.shipping !== undefined
    ? input.shipping
    : await resolveShippingForCheckout(input.payload, priced, input.shippingService);
  const cartSnapshot = JSON.stringify(priced.items);
  const amountCents = Math.round(priced.totalAmount * 100) + (shipping?.shippingAmountCents ?? 0);
  const shippingSnapshot = shipping ? JSON.stringify(shipping) : null;
  if (input.payload.expectedAmountCents != null && amountCents !== input.payload.expectedAmountCents) {
    throw new CheckoutAmountChangedError();
  }
  const now = input.now ?? new Date();
  const publicKey = input.config.publicKey;
  const findExistingCheckout = () => db.select({
    checkout: checkoutSessions,
    sessionId: checkoutSessions.id,
    checkoutId: checkoutSessions.publicId,
    expiresAt: checkoutSessions.reservationExpiresAt,
    clientSecret: paymentAttempts.clientSecret,
    attemptStatus: paymentAttempts.status,
    failureCode: paymentAttempts.failureCode,
    cartSnapshot: checkoutSessions.cartSnapshot,
    amountCents: checkoutSessions.amountCents,
    state: checkoutSessions.state
  }).from(checkoutSessions)
    .innerJoin(paymentAttempts, eq(paymentAttempts.checkoutSessionId, checkoutSessions.id))
    .where(eq(checkoutSessions.idempotencyKey, input.idempotencyKey))
    .orderBy(desc(paymentAttempts.attemptNumber))
    .limit(1)
    .then((rows) => rows[0]);
  type ExistingCheckout = NonNullable<Awaited<ReturnType<typeof findExistingCheckout>>>;
  const resolveReuse = (existing: ExistingCheckout):
    { kind: "paymob_redirect"; checkoutId: string; checkoutUrl: string; expiresAt: string } | null => {
    const session = existing.checkout;
    if (session.customerId !== (input.payload.customerId ?? null) || session.fullName !== input.payload.fullName ||
      session.phone !== normalizeEgyptianPhone(input.payload.phone) || session.email !== input.payload.email ||
      session.governorate !== (shipping?.address.cityName.en ?? input.payload.governorate) ||
      session.cityArea !== (shipping ? `${shipping.address.zoneName.en} / ${shipping.address.districtName.en}`.slice(0, 120) : input.payload.cityArea) ||
      session.addressLine !== input.payload.addressLine || session.buildingApartment !== input.payload.buildingApartment ||
      (session.notes ?? "") !== (input.payload.notes ?? "") || session.shippingSnapshot !== shippingSnapshot ||
      // The code itself, not only its effect: the same key with another code is another checkout (spec section 7, case 34).
      (session.promoCodeId ?? null) !== (promo?.codeId ?? null)) {
      throw new Error("Idempotency key belongs to a different checkout");
    }
    if (existing.clientSecret && (existing.attemptStatus === "created" || existing.attemptStatus === "pending" || existing.state !== "payment_pending")) {
      if (existing.state === "completed") throw new Error("Checkout already completed");
      if (existing.state !== "payment_pending") throw new Error("Checkout is no longer payable");
      if (existing.expiresAt <= now) throw new Error("Checkout is no longer payable");
      if (existing.cartSnapshot !== cartSnapshot || existing.amountCents !== amountCents) {
        throw new Error("Idempotency key belongs to a different checkout");
      }
      return {
        kind: "paymob_redirect" as const,
        checkoutId: existing.checkoutId,
        checkoutUrl: `https://eg.checkout.paymob.com/?publicKey=${encodeURIComponent(publicKey)}&clientSecret=${encodeURIComponent(existing.clientSecret)}`,
        expiresAt: existing.expiresAt.toISOString()
      };
    }
    if (existing.attemptStatus === "pending" ||
      (existing.attemptStatus === "created" && existing.state === "payment_pending")) {
      throw new Error("Paymob checkout initiation is still in progress");
    }
    if (existing.cartSnapshot !== cartSnapshot || existing.amountCents !== amountCents) {
      throw new Error("Idempotency key belongs to a different checkout");
    }
    return null;
  };
  const merchantReference = `capella_${randomUUID()}`;
  type CheckoutPlan = { sessionId: number; checkoutId: string; expiresAt: Date; paymentAttemptId: number };
  let plan: CheckoutPlan | undefined = undefined;
  const existing = await findExistingCheckout();
  if (existing) {
    const reused = resolveReuse(existing);
    if (reused) return reused;
    // The same checkout after a declined payment: the customer pays again on a fresh attempt of that session, never on the declined link.
    if (existing.attemptStatus === "failed" && existing.clientSecret && existing.state === "payment_pending" && existing.expiresAt > now) {
      return retryPaymobCheckout({ checkoutId: existing.checkoutId, config: input.config, notificationUrl: input.notificationUrl,
        redirectionUrl: input.redirectionUrl, createIntention: input.createIntention, now });
    }
    if (existing.attemptStatus === "reconciliation_required" &&
      existing.failureCode === "INTENTION_CREATION_AMBIGUOUS") {
      return retryPaymobCheckout({ checkoutId: existing.checkoutId, config: input.config,
        notificationUrl: input.notificationUrl, redirectionUrl: input.redirectionUrl,
        createIntention: input.createIntention, now });
    }
    // A throttled (429) initiation left the session payable with its stock still held and no client secret; allocate the next attempt on that session in place so the reservation is never released — releasing first would let competing checkouts take the held stock before this retry re-reserves it.
    const throttledRetry = await db.transaction(async (tx): Promise<CheckoutPlan | null> => {
      const [session] = await tx.select().from(checkoutSessions)
        .where(eq(checkoutSessions.id, existing.sessionId)).limit(1).for("update");
      if (!session || session.state !== "payment_pending" || session.reservationExpiresAt <= now) return null;
      const [latest] = await tx.select().from(paymentAttempts)
        .where(eq(paymentAttempts.checkoutSessionId, session.id))
        .orderBy(desc(paymentAttempts.attemptNumber)).limit(1).for("update");
      if (!latest || latest.status !== "failed" || latest.clientSecret !== null ||
        latest.failureCode !== "INTENTION_CREATION_THROTTLED") return null;
      if (await paymentEvidenceUnresolved(tx, session.id)) throw new PaymentEvidenceUnresolvedError();
      if (session.attemptCount >= 3) throw new Error("Payment attempt limit reached");
      const [attempt] = await tx.insert(paymentAttempts).values({
        checkoutSessionId: session.id,
        attemptNumber: session.attemptCount + 1,
        merchantReference,
        amountCents: session.amountCents,
        currency: session.currency,
        environment: input.config.mode,
        allowedIntegrationIds: JSON.stringify(input.config.enabledMethods.map((method) => method.integrationId)),
        status: "created",
        expiresAt: session.reservationExpiresAt
      }).$returningId();
      await tx.update(checkoutSessions).set({ attemptCount: session.attemptCount + 1 })
        .where(eq(checkoutSessions.id, session.id));
      return { sessionId: session.id, checkoutId: session.publicId,
        expiresAt: session.reservationExpiresAt, paymentAttemptId: attempt.id };
    });
    if (throttledRetry) {
      plan = throttledRetry;
    } else {
      // A previous initiation never produced a client secret (a crash after reserving, or a confirmed provider rejection); release anything it still holds and recycle the idempotency key so a retry of the same cart starts clean.
      await db.transaction(async (tx) => {
        const [session] = await tx.select().from(checkoutSessions)
          .where(eq(checkoutSessions.id, existing.sessionId)).limit(1).for("update");
        if (!session) return;
        if (session.state === "completed") throw new Error("Checkout already completed");
        const [latest] = await tx.select().from(paymentAttempts)
          .where(eq(paymentAttempts.checkoutSessionId, session.id))
          .orderBy(desc(paymentAttempts.attemptNumber)).limit(1).for("update");
        if (latest?.status === "created" || latest?.status === "pending" ||
          latest?.status === "succeeded" ||
          latest?.status === "reconciliation_required") {
          throw new Error("Paymob checkout initiation is still in progress");
        }
        if (await paymentEvidenceUnresolved(tx, session.id)) throw new PaymentEvidenceUnresolvedError();
        await releaseReservedStock(tx, existing.sessionId);
        await releasePromoReservation(tx, existing.sessionId, "payment_failed");
        await tx.delete(checkoutSessions).where(eq(checkoutSessions.id, existing.sessionId));
      });
    }
  }
  if (!plan) {
    const expiresAt = new Date(now.getTime() + input.config.intentionExpirationSeconds * 1000);
    const publicId = `checkout_${randomUUID()}`;
    let reserved: Awaited<ReturnType<typeof createReservedCheckout>>;
    try {
      reserved = await createReservedCheckout({
        publicId,
        idempotencyKey: input.idempotencyKey,
        customerType: input.payload.customerId ? "registered" : "guest",
        customerId: input.payload.customerId ?? null,
        fullName: input.payload.fullName,
        phone: normalizeEgyptianPhone(input.payload.phone),
        email: input.payload.email,
        governorate: shipping?.address.cityName.en ?? input.payload.governorate,
        cityArea: shipping ? `${shipping.address.zoneName.en} / ${shipping.address.districtName.en}`.slice(0, 120) : input.payload.cityArea,
        addressLine: input.payload.addressLine,
        buildingApartment: input.payload.buildingApartment,
        notes: input.payload.notes ?? "",
        cartSnapshot,
        amountCents,
        shippingAmountCents: shipping?.shippingAmountCents ?? 0,
        shippingSnapshot,
        promoShippingWaivedCents: shippingWaivedCents(promo, shipping ?? null),
        reservationExpiresAt: expiresAt,
        reservations: priced.reservations,
        promo,
        initialAttempt: { merchantReference, environment: input.config.mode,
          allowedIntegrationIds: input.config.enabledMethods.map((method) => method.integrationId), expiresAt }
      });
    } catch (error) {
      if (!isDuplicateEntryError(error)) throw error;
      // A concurrent request with the same idempotency key won the insert race; behave like an idempotent replay instead of surfacing the database error.
      const winner = await findExistingCheckout();
      if (!winner) throw error;
      const reused = resolveReuse(winner);
      if (reused) return reused;
      throw new Error("Paymob checkout initiation is still in progress");
    }
    if (reserved.paymentAttemptId === null) throw new Error("Payment attempt allocation failed");
    plan = { sessionId: reserved.id, checkoutId: publicId, expiresAt, paymentAttemptId: reserved.paymentAttemptId };
  }
  const { sessionId, checkoutId, expiresAt, paymentAttemptId } = plan;

  const names = input.payload.fullName.trim().split(/\s+/);
  const intentionInput = {
    baseUrl: input.config.baseUrl,
    secretKey: input.config.secretKey,
    publicKey: input.config.publicKey,
    amountCents,
    integrationIds: input.config.enabledMethods.map((method) => method.integrationId),
    specialReference: merchantReference,
    expirationSeconds: Math.min(
      Math.floor((expiresAt.getTime() - now.getTime()) / 1000),
      input.config.intentionExpirationSeconds
    ),
    notificationUrl: input.notificationUrl,
    redirectionUrl: checkoutReturnUrl(input.redirectionUrl, checkoutId),
    billingData: {
      first_name: names[0] ?? input.payload.fullName,
      last_name: names.slice(1).join(" ") || names[0] || input.payload.fullName,
      email: input.payload.email,
      phone_number: normalizeEgyptianPhone(input.payload.phone)
    },
    items: []
  };
  let intention: PaymobIntention;
  try {
    intention = await (input.createIntention ?? createPaymobIntention)(intentionInput);
  } catch (error) {
    intention = await handleIntentionFailure({
      error,
      sessionId,
      attemptId: paymentAttemptId
    });
  }
  const stillPayable = await db.transaction(async (tx) => {
    const [current] = await tx.select({ state: checkoutSessions.state, expiresAt: checkoutSessions.reservationExpiresAt })
      .from(checkoutSessions).where(eq(checkoutSessions.id, sessionId)).limit(1).for("update");
    await tx.update(paymentAttempts).set({
      paymobIntentionId: intention.intentionId,
      paymobOrderId: String(intention.orderId),
      clientSecret: intention.clientSecret,
      integrationId: input.config.enabledMethods.length === 1 ? input.config.enabledMethods[0]!.integrationId : null,
      paymentMethod: input.config.enabledMethods.length === 1 ? input.config.enabledMethods[0]!.method : null
    }).where(eq(paymentAttempts.id, paymentAttemptId));
    await tx.update(paymentAttempts).set({ status: "pending" })
      .where(and(eq(paymentAttempts.id, paymentAttemptId), eq(paymentAttempts.status, "created")));
    return (current?.state === "payment_pending" || current?.state === "completed") &&
      current.expiresAt > (input.now ?? new Date());
  });
  if (!stillPayable) throw new Error("Checkout is no longer payable");

  return { kind: "paymob_redirect" as const, checkoutId, checkoutUrl: intention.checkoutUrl, expiresAt: expiresAt.toISOString() };
}

export async function retryPaymobCheckout(input: {
  checkoutId: string;
  config: PaymobConfig;
  notificationUrl: string;
  redirectionUrl: string;
  createIntention?: IntentionCreator;
  now?: Date;
}) {
  if (!input.config.canInitiatePayments || !input.config.secretKey || !input.config.publicKey) {
    throw new Error("Paymob checkout is not configured");
  }
  const now = input.now ?? new Date();
  const merchantReference = `capella_${randomUUID()}`;
  const allocated = await db.transaction(async (tx) => {
    const [session] = await tx.select().from(checkoutSessions)
      .where(eq(checkoutSessions.publicId, input.checkoutId)).limit(1).for("update");
    if (!session) throw new Error("Checkout not found");
    if (session.state !== "payment_pending" || session.reservationExpiresAt <= now) {
      throw new Error("Checkout is no longer payable");
    }
    if (session.attemptCount >= 3) throw new Error("Payment attempt limit reached");
    const [latest] = await tx.select().from(paymentAttempts)
      .where(eq(paymentAttempts.checkoutSessionId, session.id))
      .orderBy(desc(paymentAttempts.attemptNumber)).limit(1).for("update");
    if (!latest || (latest.status !== "failed" &&
      !(latest.status === "reconciliation_required" &&
        latest.failureCode === "INTENTION_CREATION_AMBIGUOUS" && !latest.clientSecret))) {
      throw new Error("Previous payment attempt has not failed");
    }
    // W06 P04: hiding the retry button is not the guard — the mutation itself must refuse, because a direct request can otherwise create a SECOND intention while the first attempt's success callback is durably received but not yet applied (the customer pays twice and the second wins with stock reserved for only one).
    // Read inside the existing session lock; the inbox lookup is deliberately lock-free, so this adds no new lock edge and cannot form the session/order cycle W06 problem 2 documents.
    if (await paymentEvidenceUnresolved(tx, session.id)) {
      throw new PaymentEvidenceUnresolvedError();
    }
    const [attempt] = await tx.insert(paymentAttempts).values({
      checkoutSessionId: session.id,
      attemptNumber: session.attemptCount + 1,
      merchantReference,
      amountCents: session.amountCents,
      currency: session.currency,
      environment: input.config.mode,
      allowedIntegrationIds: JSON.stringify(input.config.enabledMethods.map((method) => method.integrationId)),
      status: "created",
      expiresAt: session.reservationExpiresAt
    }).$returningId();
    await tx.update(checkoutSessions).set({ attemptCount: session.attemptCount + 1 })
      .where(eq(checkoutSessions.id, session.id));
    return { session, attemptId: attempt.id };
  });
  const names = allocated.session.fullName.trim().split(/\s+/);
  const remainingSeconds = Math.floor((allocated.session.reservationExpiresAt.getTime() - now.getTime()) / 1000);
  const intentionInput = {
    baseUrl: input.config.baseUrl,
    secretKey: input.config.secretKey,
    publicKey: input.config.publicKey,
    amountCents: allocated.session.amountCents,
    integrationIds: input.config.enabledMethods.map((method) => method.integrationId),
    specialReference: merchantReference,
    expirationSeconds: Math.min(remainingSeconds, input.config.intentionExpirationSeconds),
    notificationUrl: input.notificationUrl,
    redirectionUrl: checkoutReturnUrl(input.redirectionUrl, input.checkoutId),
    billingData: {
      first_name: names[0] ?? allocated.session.fullName,
      last_name: names.slice(1).join(" ") || names[0] || allocated.session.fullName,
      email: allocated.session.email,
      phone_number: allocated.session.phone
    },
    items: []
  };
  let intention: PaymobIntention;
  try {
    intention = await (input.createIntention ?? createPaymobIntention)(intentionInput);
  } catch (error) {
    intention = await handleIntentionFailure({
      error,
      sessionId: allocated.session.id,
      attemptId: allocated.attemptId
    });
  }
  const stillPayable = await db.transaction(async (tx) => {
    const [current] = await tx.select({ state: checkoutSessions.state, expiresAt: checkoutSessions.reservationExpiresAt })
      .from(checkoutSessions).where(eq(checkoutSessions.id, allocated.session.id)).limit(1).for("update");
    await tx.update(paymentAttempts).set({
      paymobIntentionId: intention.intentionId,
      paymobOrderId: String(intention.orderId),
      clientSecret: intention.clientSecret,
      integrationId: input.config.enabledMethods.length === 1 ? input.config.enabledMethods[0]!.integrationId : null,
      paymentMethod: input.config.enabledMethods.length === 1 ? input.config.enabledMethods[0]!.method : null
    }).where(eq(paymentAttempts.id, allocated.attemptId));
    await tx.update(paymentAttempts).set({ status: "pending" })
      .where(and(eq(paymentAttempts.id, allocated.attemptId), eq(paymentAttempts.status, "created")));
    return (current?.state === "payment_pending" || current?.state === "completed") &&
      current.expiresAt > (input.now ?? new Date());
  });
  if (!stillPayable) throw new Error("Checkout is no longer payable");
  return { kind: "paymob_redirect" as const, checkoutId: input.checkoutId,
    checkoutUrl: intention.checkoutUrl, expiresAt: allocated.session.reservationExpiresAt.toISOString() };
}

type ReplayPayload = Parameters<typeof initiatePaymobCheckout>[0]["payload"];

/** The payment link of a still-payable checkout made earlier with this idempotency key, when the request is that same checkout:
 * same customer, contact, address and delivery quote, same items and the same code. Null otherwise (the full path then decides). */
export async function replayPaymobCheckout(payload: ReplayPayload, idempotencyKey: string, config: PaymobConfig = resolvePaymobConfig(), now = new Date()) {
  if (!config.canInitiatePayments || !config.publicKey) return null;
  const [row] = await db.select({ session: checkoutSessions, clientSecret: paymentAttempts.clientSecret, attemptStatus: paymentAttempts.status }).from(checkoutSessions)
    .innerJoin(paymentAttempts, eq(paymentAttempts.checkoutSessionId, checkoutSessions.id))
    .where(eq(checkoutSessions.idempotencyKey, idempotencyKey))
    .orderBy(desc(paymentAttempts.attemptNumber)).limit(1);
  // Only a link the customer can still pay with: a declined or parked attempt goes through the full path.
  if (!row?.clientSecret || (row.attemptStatus !== "created" && row.attemptStatus !== "pending")) return null;
  const session = row.session;
  if (session.state !== "payment_pending" || session.reservationExpiresAt <= now) return null;

  const shipping = session.shippingSnapshot ? JSON.parse(session.shippingSnapshot) as { quoteId?: string; address?: { cityId: string; zoneId: string; districtId: string } } : null;
  const sameDestination = shipping
    ? shipping.quoteId === payload.shippingQuoteId && shipping.address?.cityId === payload.shippingAddress?.cityId &&
      shipping.address?.zoneId === payload.shippingAddress?.zoneId && shipping.address?.districtId === payload.shippingAddress?.districtId
    : !payload.shippingQuoteId && session.governorate === payload.governorate && session.cityArea === payload.cityArea;
  const saved = JSON.parse(session.cartSnapshot) as Array<{ itemType: string; variantId?: number | null; offerId?: number | null; collectionId?: number | null; qty: number; isPromoGift?: boolean; isAddon?: boolean }>;
  // The code's gift and the add-ons are added by the server, never sent by the customer: compare only the lines they bought.
  const snapshot = Array.isArray(saved) ? saved.filter((line) => line.isPromoGift !== true && line.isAddon !== true) : [];
  const sameItems = snapshot.length === payload.items.length && payload.items.every((item, index) => {
    const line = snapshot[index]!;
    if (line.qty !== item.qty) return false;
    if (item.type === "product") return line.itemType === "product_variant" && line.variantId === item.variantId;
    if (item.type === "offer") return line.itemType === "offer" && line.offerId === item.offerId;
    return line.itemType === "collection" && line.collectionId === item.collectionId;
  });
  const sameCode = normalizePromoCode(session.promoCodeText ?? "") === normalizePromoCode(payload.promoCode ?? "");
  const sameCustomer = session.customerId === (payload.customerId ?? null) && session.fullName === payload.fullName &&
    session.phone === normalizeEgyptianPhone(payload.phone) && session.email === payload.email &&
    session.addressLine === payload.addressLine && session.buildingApartment === payload.buildingApartment &&
    (session.notes ?? "") === (payload.notes ?? "");
  if (!sameDestination || !sameItems || !sameCode || !sameCustomer) return null;
  // The same checkout, but the customer was shown another total: they must review it, not pay the old one blindly.
  if (payload.expectedAmountCents != null && payload.expectedAmountCents !== session.amountCents) throw new CheckoutAmountChangedError();
  return {
    kind: "paymob_redirect" as const,
    checkoutId: session.publicId,
    checkoutUrl: `https://eg.checkout.paymob.com/?publicKey=${encodeURIComponent(config.publicKey)}&clientSecret=${encodeURIComponent(row.clientSecret)}`,
    expiresAt: session.reservationExpiresAt.toISOString()
  };
}
