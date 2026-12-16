import assert from "node:assert/strict";
import test from "node:test";
import { orderMatchesPaymentStatusFilter, PAYMOB_REVERSED_STATUSES } from "../src/constants/payment-filter.js";

const cod = (paymentStatus: "pending" | "accepted" | "denied") => ({ paymentMethod: "cod" as const, paymentStatus, providerPaymentStatus: null });
const paymob = (providerPaymentStatus: "pending" | "succeeded" | "failed" | "partially_refunded" | "refunded" | "voided" | null) =>
  ({ paymentMethod: "paymob" as const, paymentStatus: "accepted" as const, providerPaymentStatus });

test("cash on delivery orders match by the staff-set status", () => {
  assert.equal(orderMatchesPaymentStatusFilter(cod("accepted"), "accepted"), true);
  assert.equal(orderMatchesPaymentStatusFilter(cod("accepted"), "pending"), false);
});

test("each Paymob status lands in exactly one filter, written out here rather than read from the shared list", () => {
  // The SQL filter reads the same shared list, so a status dropped from it would move in both places at once.
  const expected = [
    ["succeeded", "accepted"],
    ["failed", "denied"],
    ["voided", "denied"],
    ["refunded", "denied"],
    ["partially_refunded", "denied"],
    ["pending", "pending"],
    [null, "pending"]
  ] as const;
  for (const [status, bucket] of expected) {
    const matches = (["accepted", "denied", "pending"] as const).filter((filter) => orderMatchesPaymentStatusFilter(paymob(status), filter));
    assert.deepEqual(matches, [bucket], `Paymob status ${status}`);
  }
  // Paymob orders follow the provider even when the staff status says otherwise.
  const contradicted = { paymentMethod: "paymob" as const, paymentStatus: "denied" as const, providerPaymentStatus: "succeeded" as const };
  assert.equal(orderMatchesPaymentStatusFilter(contradicted, "accepted"), true);
  assert.equal(orderMatchesPaymentStatusFilter(contradicted, "denied"), false);
});

test("Paymob orders match by the provider's status", () => {
  assert.equal(orderMatchesPaymentStatusFilter(paymob("succeeded"), "accepted"), true);
  for (const status of PAYMOB_REVERSED_STATUSES) assert.equal(orderMatchesPaymentStatusFilter(paymob(status), "denied"), true);
  assert.equal(orderMatchesPaymentStatusFilter(paymob("pending"), "pending"), true);
  assert.equal(orderMatchesPaymentStatusFilter(paymob(null), "pending"), true);
  assert.equal(orderMatchesPaymentStatusFilter(paymob("succeeded"), "pending"), false);
});
