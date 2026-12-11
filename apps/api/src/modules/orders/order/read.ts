import { db } from "@capella/database/src/db";
import { orderItems, orders, paymentAttempts } from "@capella/database/drizzle/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getOrderShippingState } from "../../shipping/shipping-state.repository.js";
import { customerShippingStates } from "../../shipping/customer-shipping.repository.js";
import { toNumber } from "./shared.js";

function customerOrderFields(row: typeof orders.$inferSelect) {
  const { manualShippingState: _manual, shippingProcessingAtMs: _processing,
    shippingPickupAtMs: _pickup, shippingAddressBlockedAtMs: _blocked, cancellationStatus: _cancellation,
    cancellationRequestedAtMs: _requested, cancellationCompletedAtMs: _completed, stockRestoredAtMs: _restocked,
    shippingSnapshot: _shippingSnapshot, promoSnapshot: _promoSnapshot, ...customer } = row;
  return customer;
}

/** A customer's own orders, newest first. The storefront renders a card per order with item thumbnails and a unit count, so line items come in one extra query rather than N per-order detail requests. (The ERP list is paged in `admin-list.ts`.) */
export async function listCustomerOrdersRepo(customerId: number) {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.customerId, customerId))
    .orderBy(desc(orders.createdAt));

  const fulfillment = await customerShippingStates(rows);
  const summaries = rows.map((row) => ({
    ...customerOrderFields(row),
    fulfillment: fulfillment.get(row.id) ?? null,
    totalAmount: toNumber(row.totalAmount)
  }));

  if (summaries.length === 0) return [];

  const rawItems = await db
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, summaries.map((row) => row.id)));

  const itemsByOrder = new Map<number, typeof rawItems>();
  for (const item of rawItems) {
    const bucket = itemsByOrder.get(item.orderId);
    if (bucket) bucket.push(item);
    else itemsByOrder.set(item.orderId, [item]);
  }

  return summaries.map((row) => ({
    ...row,
    items: (itemsByOrder.get(row.id) ?? []).map((item) => ({
      ...item,
      unitPrice: toNumber(item.unitPrice),
      lineTotal: toNumber(item.lineTotal)
    }))
  }));
}

export async function findOrderByIdRepo(id: number, filters?: { customerId?: number }) {
  const [order] = await db
    .select()
    .from(orders)
    .where(
      filters?.customerId != null
        ? and(eq(orders.id, id), eq(orders.customerId, filters.customerId))
        : eq(orders.id, id)
    )
    .limit(1);

  if (!order) {
    return null;
  }

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  return {
    ...(filters?.customerId != null ? customerOrderFields(order) : order),
    ...(filters?.customerId != null ? { fulfillment: (await customerShippingStates([order])).get(order.id) ?? null } : {}),
    totalAmount: toNumber(order.totalAmount),
    items: items.map((item) => ({
      ...item,
      unitPrice: toNumber(item.unitPrice),
      lineTotal: toNumber(item.lineTotal),
      snapshotBaseUnitPrice: item.snapshotBaseUnitPrice == null ? null : toNumber(item.snapshotBaseUnitPrice),
      promoDiscountAmount: item.promoDiscountAmount == null ? null : toNumber(item.promoDiscountAmount),
      snapshotDiscountValue: item.snapshotDiscountValue == null ? null : toNumber(item.snapshotDiscountValue),
      snapshotDiscountStartsAt: item.snapshotDiscountStartsAt?.toISOString() ?? null,
      snapshotDiscountEndsAt: item.snapshotDiscountEndsAt?.toISOString() ?? null
    }))
  };
}

export async function findAdminOrderByIdRepo(id: number) {
  const order = await findOrderByIdRepo(id);
  if (!order) return null;
  const [payment] = order.paymentMethod === "paymob" && order.paymentAttemptId != null
    ? await db.select({
      attemptNumber: paymentAttempts.attemptNumber,
      merchantReference: paymentAttempts.merchantReference,
      environment: paymentAttempts.environment,
      paymentMethod: paymentAttempts.paymentMethod,
      integrationId: paymentAttempts.integrationId,
      paymobOrderId: paymentAttempts.paymobOrderId,
      paymobTransactionId: paymentAttempts.paymobTransactionId,
      createdAt: paymentAttempts.createdAt
    }).from(paymentAttempts).where(eq(paymentAttempts.id, order.paymentAttemptId)).limit(1)
    : [];
  return { ...order, payment: payment ?? null, shipping: await getOrderShippingState({ id: order.id,
    shippingSnapshot: "shippingSnapshot" in order && typeof order.shippingSnapshot === "string" ? order.shippingSnapshot : null }) };
}
