import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { app } from "../../src/app.js";
import { db } from "@capella/database/src/db";
import { getBaselineIds, resetApiTestDatabase } from "../helpers/database.js";
import { withTestServer } from "../helpers/request.js";
import { getAdminAuthHeaders } from "../helpers/admin-auth.js";
import { collectionItems, collections, offerItems, orderItems, orders, productVariants } from "@capella/database/drizzle/schema";
import { eq } from "drizzle-orm";
import { createOrderFromCheckout } from "../../src/modules/orders/orders.service.js";

beforeEach(async () => {
  await resetApiTestDatabase();
});

test("erp sales uses the sold bundle composition after the catalog changes", async () => {
  const ids = await getBaselineIds();
  const created = await createOrderFromCheckout({
    fullName: "Historical bundle", phone: "01012345678", email: "history@example.com",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1",
    buildingApartment: "1", paymentMethod: "cod",
    items: [{ type: "offer", offerId: ids.offerId, qty: 1 }]
  });
  await db.update(orders).set({ paymentStatus: "accepted" }).where(eq(orders.id, created.id));
  await db.update(offerItems).set({ qty: 3 }).where(eq(offerItems.offerId, ids.offerId));
  await db.update(productVariants).set({ sellingPrice: "90.00" }).where(eq(productVariants.id, ids.firstVariantId));
  await withTestServer(app, async (request) => {
    const response = await request("/api/erp/sales", { headers: await getAdminAuthHeaders(request) });
    assert.equal(response.status, 200);
    assert.equal(response.json.summary.totalUnitsSold, 2);
    assert.equal(response.json.variantTotals.find((row: any) => row.variantId === ids.firstVariantId)?.unitsSold, 1);
    assert.equal(response.json.variantTotals.find((row: any) => row.variantId === ids.secondVariantId)?.unitsSold, 1);
    assert.equal(response.json.variantTotals.find((row: any) => row.variantId === ids.firstVariantId)?.revenue, 27.22);
    assert.equal(response.json.variantTotals.find((row: any) => row.variantId === ids.secondVariantId)?.revenue, 42.78);
  });
});

test("erp sales recognizes only the remaining paid amount after a partial Paymob refund", async () => {
  const ids = await getBaselineIds();
  const [order] = await db.insert(orders).values({
    orderCode: "PART-001", customerType: "registered", customerId: ids.customerId,
    fullName: "Partially Refunded", phone: "01011111111", email: "partial-sales@capella.test",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 1", buildingApartment: "1",
    paymentMethod: "paymob", paymentStatus: "pending", providerPaymentStatus: "partially_refunded",
    refundedAmountCents: 1200, totalAmount: "35.00"
  }).$returningId();
  await db.insert(orderItems).values({ orderId: order.id, itemType: "product_variant",
    variantId: ids.firstVariantId, qty: 1, unitPrice: "35.00", lineTotal: "35.00",
    snapshotNameEn: "Baseline Product 1", snapshotNameAr: "منتج تجريبي", snapshotSizeLabel: "100ml" });
  await withTestServer(app, async (request) => {
    const response = await request("/api/erp/sales", { headers: await getAdminAuthHeaders(request) });
    assert.equal(response.status, 200);
    assert.equal(response.json.summary.totalRevenue, 23);
    assert.equal(response.json.variantTotals[0]?.revenue, 23);
  });
});

test("erp sales expands collection lines into the variants actually sold", async () => {
  const ids = await getBaselineIds();
  const [collection] = await db.insert(collections).values({ slug: `sales-${crypto.randomUUID()}`,
    arName: "مجموعة", enName: "Sales collection", fixedPrice: "90.00",
    categoryId: ids.leafCategoryId, status: "active", visibility: "visible" }).$returningId();
  await db.insert(collectionItems).values({ collectionId: collection.id, variantId: ids.firstVariantId, qty: 2 });
  const [order] = await db.insert(orders).values({ orderCode: "COLL-SALE-1", customerType: "registered",
    customerId: ids.customerId, fullName: "Collection Buyer", phone: "01011111111",
    email: "collection-sales@capella.test", governorate: "Cairo", cityArea: "Nasr City",
    addressLine: "Street 1", buildingApartment: "1", paymentMethod: "cod",
    paymentStatus: "accepted", totalAmount: "90.00" }).$returningId();
  await db.insert(orderItems).values({ orderId: order.id, itemType: "collection", collectionId: collection.id,
    qty: 1, unitPrice: "90.00", lineTotal: "90.00", snapshotNameEn: "Sales collection" });
  await withTestServer(app, async (request) => {
    const response = await request("/api/erp/sales", { headers: await getAdminAuthHeaders(request) });
    assert.equal(response.status, 200);
    assert.equal(response.json.summary.totalUnitsSold, 2);
    assert.equal(response.json.variantTotals.find((row: any) => row.variantId === ids.firstVariantId)?.revenue, 90);
  });
});

test("erp sales excludes denied orders from recognized revenue and units", async () => {
  const ids = await getBaselineIds();

  const [deniedOrder] = await db.insert(orders).values({
    orderCode: "SALE-001",
    customerType: "registered",
    customerId: ids.customerId,
    fullName: "Denied Customer",
    phone: "01011111111",
    email: "denied@capella.test",
    governorate: "Cairo",
    cityArea: "Nasr City",
    addressLine: "Street 1",
    buildingApartment: "Building 1",
    notes: "",
    paymentMethod: "cod",
    paymentStatus: "denied",
    totalAmount: "70.00"
  }).$returningId();

  await db.insert(orderItems).values({
    orderId: deniedOrder.id,
    itemType: "product_variant",
    variantId: ids.firstVariantId,
    offerId: null,
    qty: 2,
    unitPrice: "35.00",
    lineTotal: "70.00",
    snapshotNameAr: "منتج تجريبي 1",
    snapshotNameEn: "Baseline Product 1",
    snapshotSizeLabel: "100ml"
  });

  const [acceptedOrder] = await db.insert(orders).values({
    orderCode: "SALE-002",
    customerType: "registered",
    customerId: ids.customerId,
    fullName: "Accepted Customer",
    phone: "01022222222",
    email: "accepted@capella.test",
    governorate: "Cairo",
    cityArea: "Maadi",
    addressLine: "Street 2",
    buildingApartment: "Building 2",
    notes: "",
    paymentMethod: "cod",
    paymentStatus: "accepted",
    totalAmount: "70.00"
  }).$returningId();

  await db.insert(orderItems).values({
    orderId: acceptedOrder.id,
    itemType: "offer",
    variantId: null,
    offerId: ids.offerId,
    qty: 1,
    unitPrice: "70.00",
    lineTotal: "70.00",
    snapshotNameAr: "عرض تجريبي",
    snapshotNameEn: "Baseline Offer",
    snapshotSizeLabel: null
  });

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/sales", {
      headers: { ...authHeaders }
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.summary.totalOrders, 1);
    assert.equal(response.json.summary.totalUnitsSold, 2);
    assert.equal(response.json.summary.totalRevenue, 70);

    const productOne = response.json.productTotals.find((item: any) => item.productId === ids.productOneId);
    const productTwo = response.json.productTotals.find((item: any) => item.productId === ids.productTwoId);
    assert.ok(productOne);
    assert.ok(productTwo);
    assert.equal(productOne.unitsSold, 1);
    assert.equal(productTwo.unitsSold, 1);

    // Offer revenue is the actual paid bundle price (lineTotal), allocated across components, so per-variant revenue reconciles with totalRevenue rather than summing catalog prices.
    const variantRevenueSum = response.json.variantTotals.reduce((sum: number, item: any) => sum + item.revenue, 0);
    assert.ok(
      Math.abs(variantRevenueSum - response.json.summary.totalRevenue) < 0.01,
      `variant revenue ${variantRevenueSum} should reconcile with totalRevenue ${response.json.summary.totalRevenue}`
    );

    const firstVariant = response.json.variantTotals.find((item: any) => item.variantId === ids.firstVariantId);
    const secondVariant = response.json.variantTotals.find((item: any) => item.variantId === ids.secondVariantId);
    assert.ok(firstVariant);
    assert.ok(secondVariant);
    assert.equal(firstVariant.unitsSold, 1);
    assert.equal(secondVariant.unitsSold, 1);

    const denied = response.json.orders.find((item: any) => item.orderId === deniedOrder.id);
    const accepted = response.json.orders.find((item: any) => item.orderId === acceptedOrder.id);
    assert.equal(denied, undefined);
    assert.equal(accepted.paymentStatus, "accepted");
    assert.equal(accepted.unitsSold, 2);
  });
});

test("erp sales expands offer quantities using underlying offer item quantities", async () => {
  const ids = await getBaselineIds();

  await db.update(offerItems).set({ qty: 2 }).where(eq(offerItems.offerId, ids.offerId));
  await db.update(productVariants).set({ stockQty: 20 }).where(eq(productVariants.id, ids.firstVariantId));
  await db.update(productVariants).set({ stockQty: 20 }).where(eq(productVariants.id, ids.secondVariantId));

  const [pendingOrder] = await db.insert(orders).values({
    orderCode: "SALE-003",
    customerType: "registered",
    customerId: ids.customerId,
    fullName: "Pending Customer",
    phone: "01033333333",
    email: "pending@capella.test",
    governorate: "Giza",
    cityArea: "Dokki",
    addressLine: "Street 3",
    buildingApartment: "Building 3",
    notes: "",
    paymentMethod: "cod",
    paymentStatus: "accepted",
    totalAmount: "140.00"
  }).$returningId();

  await db.insert(orderItems).values({
    orderId: pendingOrder.id,
    itemType: "offer",
    variantId: null,
    offerId: ids.offerId,
    qty: 2,
    unitPrice: "70.00",
    lineTotal: "140.00",
    snapshotNameAr: "عرض تجريبي",
    snapshotNameEn: "Baseline Offer",
    snapshotSizeLabel: null
  });

  await withTestServer(app, async (request) => {
    const authHeaders = await getAdminAuthHeaders(request);
    const response = await request("/api/erp/sales", {
      headers: { ...authHeaders }
    });

    assert.equal(response.status, 200);
    assert.equal(response.json.summary.totalOrders, 1);
    assert.equal(response.json.summary.totalUnitsSold, 8);

    const firstVariant = response.json.variantTotals.find((item: any) => item.variantId === ids.firstVariantId);
    const secondVariant = response.json.variantTotals.find((item: any) => item.variantId === ids.secondVariantId);
    assert.equal(firstVariant.unitsSold, 4);
    assert.equal(secondVariant.unitsSold, 4);

    const orderBreakdown = response.json.orders.find((item: any) => item.orderId === pendingOrder.id);
    assert.equal(orderBreakdown.unitsSold, 8);
  });
});

test("erp sales tags every order item with the product and variant it sold", async () => {
  const ids = await getBaselineIds();
  const [order] = await db.insert(orders).values({
    orderCode: "TAG-001", customerType: "registered", customerId: ids.customerId,
    fullName: "Tagged Items", phone: "01044444444", email: "tagged@capella.test",
    governorate: "Cairo", cityArea: "Nasr City", addressLine: "Street 4", buildingApartment: "4",
    paymentMethod: "cod", paymentStatus: "accepted", totalAmount: "140.00"
  }).$returningId();
  await db.insert(orderItems).values([
    { orderId: order.id, itemType: "product_variant", variantId: ids.firstVariantId, qty: 2, unitPrice: "35.00",
      lineTotal: "70.00", snapshotNameEn: "Baseline Product 1", snapshotNameAr: "منتج تجريبي", snapshotSizeLabel: "100ml" },
    { orderId: order.id, itemType: "offer", variantId: null, offerId: ids.offerId, qty: 1, unitPrice: "70.00",
      lineTotal: "70.00", snapshotNameEn: "Baseline Offer", snapshotNameAr: "عرض تجريبي", snapshotSizeLabel: null }
  ]);

  await withTestServer(app, async (request) => {
    const response = await request("/api/erp/sales", { headers: await getAdminAuthHeaders(request) });
    assert.equal(response.status, 200);
    const breakdown = response.json.orders.find((item: any) => item.orderId === order.id);
    const tagged = breakdown.items
      .map((item: any) => `${item.productId}/${item.variantId}x${item.unitsSold}`)
      .sort();
    assert.deepEqual(tagged, [
      `${ids.productOneId}/${ids.firstVariantId}x1`,
      `${ids.productOneId}/${ids.firstVariantId}x2`,
      `${ids.productTwoId}/${ids.secondVariantId}x1`
    ].sort());
  });
});

test("sales pages keep lifetime and hourly totals including partial refunds and shipping", async () => {
  const ids = await getBaselineIds();
  const inserted = await db.insert(orders).values(Array.from({ length: 21 }, (_, i) => ({
    orderCode: `PAGE-${100 + i}`, customerType: "guest" as const, fullName: "Buyer",
    phone: "01012345678", email: "buyer@example.com", governorate: "Cairo",
    cityArea: "Nasr City", addressLine: "Street", buildingApartment: "1",
    paymentMethod: "paymob" as const, paymentStatus: "accepted" as const,
    providerPaymentStatus: "partially_refunded" as const, refundedAmountCents: 5000,
    shippingAmountCents: 1000, totalAmount: "100.00"
  }))).$returningId();
  await db.insert(orderItems).values(inserted.map(({ id }) => ({
    orderId: id, itemType: "product_variant" as const, variantId: ids.firstVariantId,
    qty: 2, unitPrice: "45.00", lineTotal: "90.00"
  })));
  await withTestServer(app, async (request) => {
    const headers = await getAdminAuthHeaders(request);
    const report = await request("/api/erp/sales", { headers });
    assert.equal(report.status, 200);
    assert.deepEqual(report.json.summary, { totalOrders: 21, totalUnitsSold: 42, totalRevenue: 945 });
    assert.equal(report.json.orders.length, 20);
    assert.equal(report.json.variantTotals[0].revenue, 945);
    assert.equal(report.json.hourly.reduce((sum: number, row: any) => sum + row.orderCount, 0), 21);
    assert.equal(report.json.hourly.flatMap((row: any) => row.items)
      .reduce((sum: number, item: any) => sum + item.unitsSold, 0), 42);
    const second = await request("/api/erp/sales/orders?page=2&sort=code&dir=asc", { headers });
    assert.equal(second.status, 200);
    assert.equal(second.json.pagination.total, 21);
    assert.deepEqual(second.json.items.map((row: any) => row.orderCode), ["PAGE-120"]);
    assert.equal(second.json.items[0].totalAmount, 45);
    const byUnits = await request("/api/erp/sales/orders?page=2&sort=units&dir=desc", { headers });
    assert.equal(byUnits.status, 200);
    assert.equal(byUnits.json.items[0].unitsSold, 2);
    assert.equal((await request("/api/erp/sales/orders?sort=unknown", { headers })).status, 400);
  });
});
