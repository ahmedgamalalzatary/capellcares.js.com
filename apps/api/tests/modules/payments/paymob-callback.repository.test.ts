import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { eq } from "drizzle-orm";

import { db } from "@capella/database/src/db";
import { paymobCallbackInbox } from "@capella/database/drizzle/schema";
import {
  claimPaymobCallback,
  deferPaymobCallback,
  requeuePaymobCallback
} from "../../../src/modules/payments/paymob/paymob-callback.repository.js";
import { resetApiTestDatabase } from "../../helpers/database.js";

beforeEach(resetApiTestDatabase);

// Expected policy, written here rather than read from the code: a receipt goes to staff review on its 8th failed try,
// or, when it cannot be matched to a payment, once it is 15 minutes old.
const MAX_TRIES = 8;
const BINDING_WINDOW_MS = 15 * 60_000;

async function inboxRow(values: { status?: "received" | "review_required"; attempts?: number; receivedAt?: Date } = {}) {
  const [row] = await db.insert(paymobCallbackInbox).values({
    eventFingerprint: crypto.randomUUID().replaceAll("-", "").repeat(2),
    fingerprintVersion: 3,
    normalizedPayload: { order: { id: "9500" } },
    signedOrderId: "9500",
    callbackType: "transaction",
    processingStatus: values.status ?? "received",
    lastError: values.status === "review_required" ? "REFUND_VERIFICATION_UNRESOLVED" : null,
    attempts: values.attempts ?? 0,
    receivedAt: values.receivedAt ?? new Date()
  }).$returningId();
  return row!.id;
}

const read = async (id: number) => (await db.select().from(paymobCallbackInbox).where(eq(paymobCallbackInbox.id, id)))[0]!;

async function failOnce(id: number, now: Date, reason = "REFUND_VERIFICATION_UNRESOLVED") {
  const claim = await claimPaymobCallback({ id, now });
  assert.ok(claim, "the receipt should be claimable");
  await deferPaymobCallback(claim, reason, now);
  return read(id);
}

test("a receipt keeps retrying through its 7th failure and goes to staff review on its 8th", async () => {
  const id = await inboxRow({ attempts: MAX_TRIES - 2 });
  const now = new Date();

  const seventh = await failOnce(id, now);
  assert.equal(seventh.attempts, MAX_TRIES - 1);
  assert.equal(seventh.processingStatus, "failed");

  const eighth = await failOnce(id, new Date(seventh.nextAttemptAt.getTime() + 1));
  assert.equal(eighth.attempts, MAX_TRIES);
  assert.equal(eighth.processingStatus, "review_required");
  assert.equal(await claimPaymobCallback({ id, now: new Date(Date.now() + 24 * 60 * 60_000) }), null,
    "a receipt in review is never claimed again automatically");
});

test("staff requeue of an exhausted receipt gives it a fresh set of tries instead of parking it on the next failure", async () => {
  const id = await inboxRow({ status: "review_required", attempts: MAX_TRIES });
  const now = new Date();

  assert.equal(await requeuePaymobCallback(id, now), "requeued");
  const requeued = await read(id);
  assert.deepEqual([requeued.processingStatus, requeued.attempts, requeued.lastError, requeued.claimedBy],
    ["received", 0, null, null]);

  const afterRetry = await failOnce(id, now);
  assert.equal(afterRetry.attempts, 1, "one new try, counted from zero");
  assert.equal(afterRetry.processingStatus, "failed", "still retrying, not straight back to review");
  assert.ok(afterRetry.nextAttemptAt.getTime() > now.getTime(), "the next try is scheduled later");
});

test("an unmatched receipt keeps retrying just under 15 minutes old and goes to review at 15 minutes", async () => {
  // Whole seconds: received_at has no fractional part, so a time with milliseconds would be rounded by MySQL.
  const receivedAt = new Date(Math.floor((Date.now() - 60 * 60_000) / 1000) * 1000);
  const young = await inboxRow({ receivedAt });
  const old = await inboxRow({ receivedAt });

  const justUnder = await failOnce(young, new Date(receivedAt.getTime() + BINDING_WINDOW_MS - 1000), "PAYMENT_BINDING_UNRESOLVED");
  assert.equal(justUnder.processingStatus, "failed");

  const atWindow = await failOnce(old, new Date(receivedAt.getTime() + BINDING_WINDOW_MS), "PAYMENT_BINDING_UNRESOLVED");
  assert.equal(atWindow.processingStatus, "review_required");
});
