import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { db } from "@capella/database/src/db";
import { orders, orderItems } from "@capella/database/drizzle/schema";
import { getSalesAnalyticsRepo } from "../../src/modules/orders/order.repository.js";
import { getBaselineIds, resetApiTestDatabase } from "../helpers/database.js";
beforeEach(resetApiTestDatabase);
test("shipping income cannot be assigned to the final product in sales totals", async () => {
  const ids = await getBaselineIds();
  const [order] = await db.insert(orders).values({ orderCode: "SHIP-SALE-1", customerType: "guest",
    fullName: "Buyer", phone: "01012345678", email: "buyer@example.com", governorate: "Cairo", cityArea: "Nasr City",
    addressLine: "Street 1", buildingApartment: "1", paymentMethod: "cod", paymentStatus: "accepted",
    totalAmount: "167.29", shippingAmountCents: 9729 }).$returningId();
  await db.insert(orderItems).values({ orderId: order.id, itemType: "product_variant", variantId: ids.firstVariantId,
    qty: 2, unitPrice: "35.00", lineTotal: "70.00" });
  const sales = await getSalesAnalyticsRepo();
  assert.equal(sales.summary.totalRevenue, 70);
  assert.equal(sales.variantTotals[0].revenue, 70);
});

for (const remaining of [1, 2]) {
  test(`a partial refund allocates ${remaining} cent(s) of remaining revenue to paid lines, never the free add-on`, async () => {
    const ids = await getBaselineIds();
    const [order] = await db.insert(orders).values({
      orderCode: "ROUND-01", customerType: "guest", fullName: "Buyer", phone: "01012345678",
      email: "buyer@example.com", governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1",
      buildingApartment: "1", paymentMethod: "paymob", paymentStatus: "accepted",
      providerPaymentStatus: "partially_refunded", totalAmount: "300.00", refundedAmountCents: 30000 - remaining
    }).$returningId();
    const paid = { orderId: order.id, itemType: "product_variant" as const, variantId: ids.firstVariantId,
      qty: 1, unitPrice: "100.00", lineTotal: "100.00" };
    await db.insert(orderItems).values([paid, paid, paid,
      { ...paid, variantId: ids.secondVariantId, isAddon: true, unitPrice: "0.00", lineTotal: "0.00" }]);

    const sales = await getSalesAnalyticsRepo();
    const revenue = (id: number) => sales.variantTotals.find((row) => row.variantId === id)?.revenue;
    assert.equal(sales.summary.totalRevenue, remaining / 100);
    assert.equal(revenue(ids.secondVariantId), 0);
    assert.equal(revenue(ids.firstVariantId), remaining / 100);
  });
}

test("a zero-price bundle component gets no rounding adjustment after a refund", async () => {
  const ids = await getBaselineIds();
  const [order] = await db.insert(orders).values({
    orderCode: "ROUND-02", customerType: "guest", fullName: "Buyer", phone: "01012345678",
    email: "buyer@example.com", governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1",
    buildingApartment: "1", paymentMethod: "paymob", paymentStatus: "accepted",
    providerPaymentStatus: "partially_refunded", totalAmount: "100.00", refundedAmountCents: 9999
  }).$returningId();
  const part = { variantId: ids.firstVariantId, qty: 1, unitPrice: 50 };
  await db.insert(orderItems).values({
    orderId: order.id, itemType: "offer", offerId: ids.offerId, qty: 1, unitPrice: "100.00", lineTotal: "100.00",
    snapshotComponents: JSON.stringify([part, part, { variantId: ids.secondVariantId, qty: 1, unitPrice: 0 }])
  });
  const sales = await getSalesAnalyticsRepo();
  assert.equal(sales.variantTotals.find((row) => row.variantId === ids.secondVariantId)?.revenue, 0);
  assert.equal(sales.variantTotals.find((row) => row.variantId === ids.firstVariantId)?.revenue, 0.01);
});
