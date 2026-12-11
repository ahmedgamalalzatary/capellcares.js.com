import { db } from "@capella/database/src/db";
import { pageMeta, PAGE_SIZE } from "@capella/shared";
import { sql, type SQL } from "drizzle-orm";
import { pagedQuerySchema } from "../../../lib/pagination.js";
import { mergeProductTotal, mergeVariantTotal } from "./shared.js";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function rows<T>(tx: Transaction, statement: SQL) {
  const [result] = await tx.execute(statement);
  return result as unknown as T[];
}

// Keep two 30-day dashboard periods plus a margin for local midnight and DST.
// Older sales share one bucket, but still contribute to every lifetime total.
const recognized = sql`
  eligible AS (
    SELECT id, order_code, payment_status, created_at,
      CASE WHEN created_at >= NOW() - INTERVAL 62 DAY
        THEN UNIX_TIMESTAMP(created_at) DIV 3600 ELSE 0 END AS hour_id,
      total_amount * 100 AS gross,
      GREATEST(0, total_amount * 100 - shipping_amount_cents) AS merchandise,
      GREATEST(0, total_amount * 100 - IF(payment_method = 'paymob', refunded_amount_cents, 0)) AS paid
    FROM orders
    WHERE (payment_method = 'cod' AND payment_status = 'accepted')
       OR (payment_method = 'paymob' AND payment_status <> 'denied'
          AND provider_payment_status IN ('succeeded', 'partially_refunded'))
  ), sales AS (
    SELECT *, COALESCE(ROUND(merchandise * paid / NULLIF(gross, 0)), 0) AS net FROM eligible
  )`;

// Both the detailed page and the totals use the sold composition. Only legacy
// bundles without a snapshot fall back to today's catalogue.
const components = sql`
  sold_lines AS (
    SELECT i.id, i.order_id, i.item_type, i.variant_id, i.qty, i.offer_id, i.collection_id, i.snapshot_components
    FROM selected s JOIN order_items i ON i.order_id = s.id
  ), expanded AS (
    SELECT order_id, id AS line_id, 1 AS position_id, variant_id, qty AS units, NULL AS price
    FROM sold_lines WHERE item_type = 'product_variant'
    UNION ALL
    SELECT i.order_id, i.id, j.position_id, j.variant_id, i.qty * j.qty, j.price
    FROM sold_lines i JOIN JSON_TABLE(COALESCE(i.snapshot_components, '[]'), '$[*]' COLUMNS (
      position_id FOR ORDINALITY, variant_id INT PATH '$.variantId',
      qty INT PATH '$.qty', price DECIMAL(16,6) PATH '$.unitPrice'
    )) j ON TRUE WHERE i.item_type <> 'product_variant'
    UNION ALL
    SELECT i.order_id, i.id, b.id, b.variant_id, i.qty * b.qty, NULL
    FROM sold_lines i JOIN offer_items b ON b.offer_id = i.offer_id
    WHERE i.item_type = 'offer' AND i.snapshot_components IS NULL
    UNION ALL
    SELECT i.order_id, i.id, b.id, b.variant_id, i.qty * b.qty, NULL
    FROM sold_lines i JOIN collection_items b ON b.collection_id = i.collection_id
    WHERE i.item_type = 'collection' AND i.snapshot_components IS NULL
  ), components AS (
    SELECT e.*, e.units * COALESCE(e.price, v.selling_price) AS weight
    FROM expanded e JOIN product_variants v ON v.id = e.variant_id
  )`;

// Round each line, then assign the outstanding cents to the final line.
// Repeat for the components of a bundle, using their relative catalogue values.
const allocation = sql`
  line_shares AS (
    SELECT i.id, i.order_id, s.hour_id, s.net,
      COALESCE(ROUND(i.line_total * 100 * s.net / NULLIF(s.merchandise, 0)), 0) AS share,
      MAX(i.id) OVER (PARTITION BY i.order_id) AS last_id
    FROM selected s JOIN order_items i ON i.order_id = s.id
  ), paid_lines AS (
    SELECT id, hour_id, CASE WHEN id = last_id THEN
      net - SUM(IF(id = last_id, 0, share)) OVER (PARTITION BY order_id)
      ELSE share END AS cents FROM line_shares
  ), weighted AS (
    SELECT c.*, l.hour_id, l.cents, MAX(position_id) OVER w AS last_pos,
      SUM(weight) OVER w AS total_weight, COUNT(*) OVER w AS parts
    FROM components c JOIN paid_lines l ON l.id = c.line_id
    WINDOW w AS (PARTITION BY line_id)
  ), shares AS (
    SELECT *, ROUND(IF(total_weight > 0, cents * weight / total_weight, cents / parts)) AS portion
    FROM weighted
  ), amounts AS (
    SELECT variant_id, hour_id, units, CASE WHEN position_id = last_pos THEN
      cents - SUM(IF(position_id = last_pos, 0, portion)) OVER (PARTITION BY line_id)
      ELSE portion END AS revenue FROM shares
  )`;

const sortColumns = {
  code: sql`s.order_code`, status: sql`CAST(s.payment_status AS CHAR)`, total: sql`s.net`,
  units: sql`sold`, date: sql`s.created_at`
};
export const salesQuery = pagedQuerySchema(Object.keys(sortColumns) as (keyof typeof sortColumns)[], {});
type Query = ReturnType<typeof salesQuery.parse>;
type Item = { label: string; productId: number; variantId: number; unitsSold: number };
type Order = { orderId: number; orderCode: string; paymentStatus: string; totalAmount: number;
  unitsSold: number; createdAt: string; items: Item[] };

async function orderPage(tx: Transaction, query: Query) {
  const column = sortColumns[query.sort ?? "date"];
  const direction = query.sort && query.dir === "asc" ? sql`ASC` : sql`DESC`;
  const paging = sql`ORDER BY ${column} ${direction}, s.id DESC LIMIT ${PAGE_SIZE} OFFSET ${(query.page - 1) * PAGE_SIZE}`;
  // Only sorting by units requires expanding bundles before paging.
  const byUnits = query.sort === "units";
  const result = await rows<{
    id: number; order_code: string; payment_status: string; created_sec: number; net: string;
    variant_id: number | null; product_id: number; label: string; units: number;
  }>(tx, sql`WITH ${recognized},
    selected AS (SELECT * FROM sales s ${byUnits ? sql`` : paging}), ${components},
    page_rows AS (${byUnits ? sql`
      SELECT s.*, COALESCE(t.sold, 0) AS sold FROM selected s
      LEFT JOIN (SELECT order_id, SUM(units) sold FROM components GROUP BY order_id) t ON t.order_id = s.id
      ${paging}` : sql`SELECT * FROM selected`})
    SELECT s.*, UNIX_TIMESTAMP(s.created_at) AS created_sec, c.variant_id, c.units, v.product_id, CONCAT(p.en_name, ' / ', v.size_label) AS label
    FROM page_rows s LEFT JOIN components c ON c.order_id = s.id
    LEFT JOIN product_variants v ON v.id = c.variant_id LEFT JOIN products p ON p.id = v.product_id
    ORDER BY ${column} ${direction}, s.id DESC, c.line_id, c.position_id`);
  const orders = new Map<number, Order>();
  for (const row of result) {
    let order = orders.get(row.id);
    if (!order) {
      order = { orderId: row.id, orderCode: row.order_code, paymentStatus: row.payment_status,
        totalAmount: Number(row.net) / 100, createdAt: new Date(Number(row.created_sec) * 1000).toISOString(), unitsSold: 0, items: [] };
      orders.set(row.id, order);
    }
    if (row.variant_id == null) continue;
    order.unitsSold += Number(row.units);
    order.items.push({ variantId: row.variant_id, productId: row.product_id, label: row.label, unitsSold: Number(row.units) });
  }
  return [...orders.values()];
}

export function salesOrdersPage(query: Query) {
  return db.transaction(async (tx) => {
    const [count] = await rows<{ total: number }>(tx, sql`WITH ${recognized} SELECT COUNT(*) total FROM sales`);
    return { items: await orderPage(tx, query), pagination: pageMeta(Number(count.total), query.page) };
  });
}

export function getSalesAnalyticsRepo() {
  return db.transaction(async (tx) => {
    const buckets = await rows<{ hour_id: number; quantity: number; cents: string }>(tx,
      sql`WITH ${recognized} SELECT hour_id, COUNT(*) quantity, SUM(net) cents FROM sales GROUP BY hour_id`);
    const totals = await rows<{ hour_id: number; variant_id: number; product_id: number;
      en_name: string; size_label: string; units: string; cents: string }>(tx, sql`
      WITH ${recognized},
      -- Only bundles and orders needing cent reconciliation require window functions.
      -- A paid order whose line values already agree can be grouped directly.
      reconciliation AS (
        SELECT s.id
        FROM sales s JOIN order_items i ON i.order_id = s.id
        GROUP BY s.id
        HAVING MAX(i.item_type <> 'product_variant') = 1
          OR MAX(s.net) <> MAX(s.merchandise) OR SUM(i.line_total) * 100 <> MAX(s.net)
      ),
      selected AS (SELECT s.* FROM reconciliation r JOIN sales s ON s.id = r.id),
      ${components}, ${allocation},
      grouped AS (
        SELECT s.hour_id, i.variant_id, SUM(i.qty) units, SUM(i.line_total) * 100 cents
        FROM sales s JOIN order_items i ON i.order_id = s.id
        LEFT JOIN reconciliation r ON r.id = s.id WHERE r.id IS NULL
        GROUP BY s.hour_id, i.variant_id
        UNION ALL
        SELECT hour_id, variant_id, SUM(units), SUM(revenue)
        FROM amounts GROUP BY hour_id, variant_id
      )
      SELECT g.*, v.product_id, v.size_label, p.en_name FROM grouped g
      JOIN product_variants v ON v.id = g.variant_id JOIN products p ON p.id = v.product_id`);

    const hourly = new Map<number, { createdAt: string; orderCount: number; totalAmount: number; unitsSold: number; items: Item[] }>();
    let totalOrders = 0;
    let totalCents = 0;
    let totalUnitsSold = 0;
    for (const row of buckets) {
      totalOrders += Number(row.quantity);
      totalCents += Number(row.cents);
      if (Number(row.hour_id)) hourly.set(Number(row.hour_id), {
        createdAt: new Date(Number(row.hour_id) * 3600000).toISOString(),
        orderCount: Number(row.quantity), totalAmount: Number(row.cents) / 100, unitsSold: 0, items: []
      });
    }
    const products: Parameters<typeof mergeProductTotal>[0] = new Map();
    const variants: Parameters<typeof mergeVariantTotal>[0] = new Map();
    for (const row of totals) {
      const units = Number(row.units);
      totalUnitsSold += units;
      mergeProductTotal(products, row.product_id, row.en_name, units, Number(row.cents));
      mergeVariantTotal(variants, row.variant_id, row.product_id, row.en_name, row.size_label, units, Number(row.cents));
      const hour = hourly.get(Number(row.hour_id));
      if (hour) {
        hour.unitsSold += units;
        hour.items.push({ label: row.en_name, variantId: row.variant_id, productId: row.product_id, unitsSold: units });
      }
    }
    const ranked = <T extends { revenue: number; unitsSold: number }>(entries: Iterable<T>) =>
      Array.from(entries, (row) => ({ ...row, revenue: row.revenue / 100 }))
        .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue);
    return {
      summary: { totalOrders, totalUnitsSold, totalRevenue: totalCents / 100 },
      productTotals: ranked(products.values()), variantTotals: ranked(variants.values()),
      orders: await orderPage(tx, salesQuery.parse({})), hourly: [...hourly.values()]
    };
  });
}
