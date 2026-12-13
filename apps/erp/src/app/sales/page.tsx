"use client";

import { BarChart3 } from "lucide-react";
import { ForbiddenPage } from "@/components/admin/permission-gate";
import { useAdminAuth } from "@/components/providers/admin-auth";
import { AdminShell } from "@/components/shell/admin-shell";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/shared/components/ui/card";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { SortableTH, Table, TableState, TBody, TD, TH, THead, TR } from "@/shared/components/ui/table";
import { canReadErpModule } from "@/infrastructure/session/erp-permissions";
import { formatDate, formatMoney, formatNumber } from "@/shared/lib/format";
import { paymentStatusLabel, paymentStatusTone } from "@/shared/lib/payment-status";
import { useStore } from "@/infrastructure/store";
import { SmartPagination } from "@/shared/components/admin/smart-pagination";
import { useLocalList, usePaginatedList } from "@/shared/hooks/use-paginated-list";
import { useServerPage } from "@/shared/hooks/use-server-page";
import type { ListSchema } from "@/shared/lib/pagination";
import type { SalesAnalytics } from "@/infrastructure/store/types";

const productAccessors = {
  name: (item: SalesAnalytics["productTotals"][number]) => item.productName,
  units: (item: SalesAnalytics["productTotals"][number]) => item.unitsSold,
  revenue: (item: SalesAnalytics["productTotals"][number]) => item.revenue
};
const variantAccessors = {
  name: (item: SalesAnalytics["variantTotals"][number]) => `${item.productName} ${item.variantLabel}`,
  units: (item: SalesAnalytics["variantTotals"][number]) => item.unitsSold,
  revenue: (item: SalesAnalytics["variantTotals"][number]) => item.revenue
};
type OrderSort = "code" | "status" | "total" | "units" | "date";

const TOTALS_LIST = { filters: {}, sortKeys: ["name", "units", "revenue"] } satisfies ListSchema<never, keyof typeof productAccessors>;
const ORDERS_LIST = { filters: {}, sortKeys: ["code", "status", "total", "units", "date"] } satisfies ListSchema<never, OrderSort>;


export default function SalesPage() {
  const { user } = useAdminAuth();

  if (!canReadErpModule(user, "sales")) {
    return (
      <ForbiddenPage title="المبيعات" crumbs={[{ label: "المبيعات" }]} message="لا تملكين صلاحية الوصول إلى المبيعات." />
    );
  }

  return <SalesPageContent />;
}

function SalesPageContent() {
  const sales = useStore((s) => s.sales);
  const loaded = useStore((s) => s.loaded);

  const products = useLocalList(sales.productTotals, productAccessors, { listId: "sales-products", schema: TOTALS_LIST, paramPrefix: "products_" });
  const variants = useLocalList(sales.variantTotals, variantAccessors, { listId: "sales-variants", schema: TOTALS_LIST, paramPrefix: "variants_" });
  const list = usePaginatedList<never, OrderSort>({ listId: "sales-orders", schema: ORDERS_LIST });
  const firstPage = list.state.page === 1 && !list.state.sort;
  const remote = useServerPage<SalesAnalytics["orders"][number]>(
    list.ready && !firstPage ? `/api/erp/sales/orders?${list.requestQuery}` : null
  );
  const orderRows = firstPage ? sales.orders : remote.items;
  const orderLoading = !loaded || (!firstPage && remote.loading);

  return (
    <AdminShell
      title="المبيعات"
      crumbs={[{ label: "المبيعات" }]}
      description="ملخّص مبيعات المتجر وأفضل العناصر."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {loaded ? (
          <>
            <Metric label="إجمالي الطلبات" value={formatNumber(sales.summary.totalOrders)} />
            <Metric label="إجمالي الوحدات" value={formatNumber(sales.summary.totalUnitsSold)} />
            <Metric label="إجمالي الإيراد" value={formatMoney(sales.summary.totalRevenue)} />
          </>
        ) : (
          Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-24 rounded-well" />)
        )}
      </div>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-2">
        <div className="min-w-0">
        <Card className="overflow-hidden">
          <CardHeader title="أفضل المنتجات" />
          <Table>
            <THead>
              <tr>
                <SortableTH direction={products.sort?.key === "name" ? products.sort.direction : null} onSort={() => products.toggleSort("name")}>المنتج</SortableTH>
                <SortableTH direction={products.sort?.key === "units" ? products.sort.direction : null} onSort={() => products.toggleSort("units")}>الوحدات</SortableTH>
                <SortableTH direction={products.sort?.key === "revenue" ? products.sort.direction : null} onSort={() => products.toggleSort("revenue")}>الإيراد</SortableTH>
              </tr>
            </THead>
            <TBody>
              {products.sortedRows.map((item) => (
                <TR key={item.productId}>
                  <TD data-cell="lead" className="text-text-strong">{item.productName}</TD>
                  <TD data-label="الوحدات" className="num whitespace-nowrap text-text-2">{formatNumber(item.unitsSold)}</TD>
                  <TD data-label="الإيراد" className="num whitespace-nowrap font-medium text-text-strong">{formatMoney(item.revenue)}</TD>
                </TR>
              ))}
              {products.sortedRows.length === 0 ? <TableState colSpan={3}><TableEmpty label="لا توجد مبيعات منتجات بعد." /></TableState> : null}
            </TBody>
          </Table>
        </Card>
        <SmartPagination {...products.paginationProps(products.total, !loaded)} />
        </div>

        <div className="min-w-0">
        <Card className="overflow-hidden">
          <CardHeader title="أفضل المقاسات" />
          <Table>
            <THead>
              <tr>
                <SortableTH direction={variants.sort?.key === "name" ? variants.sort.direction : null} onSort={() => variants.toggleSort("name")}>المقاس</SortableTH>
                <SortableTH direction={variants.sort?.key === "units" ? variants.sort.direction : null} onSort={() => variants.toggleSort("units")}>الوحدات</SortableTH>
                <SortableTH direction={variants.sort?.key === "revenue" ? variants.sort.direction : null} onSort={() => variants.toggleSort("revenue")}>الإيراد</SortableTH>
              </tr>
            </THead>
            <TBody>
              {variants.sortedRows.map((item) => (
                <TR key={item.variantId}>
                  <TD data-cell="lead" className="text-text-strong">{item.productName} / {item.variantLabel}</TD>
                  <TD data-label="الوحدات" className="num whitespace-nowrap text-text-2">{formatNumber(item.unitsSold)}</TD>
                  <TD data-label="الإيراد" className="num whitespace-nowrap font-medium text-text-strong">{formatMoney(item.revenue)}</TD>
                </TR>
              ))}
              {variants.sortedRows.length === 0 ? <TableState colSpan={3}><TableEmpty label="لا توجد مبيعات مقاسات بعد." /></TableState> : null}
            </TBody>
          </Table>
        </Card>
        <SmartPagination {...variants.paginationProps(variants.total, !loaded)} />
        </div>
      </div>

      <Card className="mt-5 overflow-hidden">
        <CardHeader title="تفصيل الطلبات" />
        <Table>
          <THead>
            <tr>
              <SortableTH direction={list.state.sort?.key === "code" ? list.state.sort.direction : null} onSort={() => list.toggleSort("code")}>كود الطلب</SortableTH>
              <SortableTH direction={list.state.sort?.key === "status" ? list.state.sort.direction : null} onSort={() => list.toggleSort("status")}>الحالة</SortableTH>
              <SortableTH direction={list.state.sort?.key === "total" ? list.state.sort.direction : null} onSort={() => list.toggleSort("total")}>الإجمالي</SortableTH>
              <SortableTH direction={list.state.sort?.key === "units" ? list.state.sort.direction : null} onSort={() => list.toggleSort("units")}>الوحدات</SortableTH>
              <TH>العناصر</TH>
              <SortableTH direction={list.state.sort?.key === "date" ? list.state.sort.direction : null} onSort={() => list.toggleSort("date")}>التاريخ</SortableTH>
            </tr>
          </THead>
          <TBody>
            {orderRows.map((order) => (
              <TR key={order.orderId}>
                <TD data-cell="lead" className="text-text-strong"><code className="mono text-sm">{order.orderCode}</code></TD>
                <TD data-label="الحالة"><Badge tone={paymentStatusTone[order.paymentStatus]}>{paymentStatusLabel[order.paymentStatus]}</Badge></TD>
                <TD data-label="الإجمالي" className="num whitespace-nowrap font-medium text-text-strong">{formatMoney(order.totalAmount)}</TD>
                <TD data-label="الوحدات" className="num whitespace-nowrap text-text-2">{formatNumber(order.unitsSold)}</TD>
                <TD data-label="العناصر">
                  <ul className="grid gap-0.5 text-sm text-text-2">
                    {order.items.map((item, index) => (
                      <li key={`${order.orderId}-${index}`}>{item.label} × <span className="num">{formatNumber(item.unitsSold)}</span></li>
                    ))}
                  </ul>
                </TD>
                <TD data-label="التاريخ" className="whitespace-nowrap text-text-2">{formatDate(order.createdAt)}</TD>
              </TR>
            ))}
            {!firstPage && remote.error ? <TableState colSpan={6}><TableEmpty label="تعذّر تحميل الطلبات." /></TableState> :
              !orderLoading && orderRows.length === 0 ? <TableState colSpan={6}><TableEmpty label="لا توجد طلبات بعد." /></TableState> : null}
          </TBody>
        </Table>
      </Card>
      <SmartPagination {...list.paginationProps(firstPage ? sales.summary.totalOrders : remote.total, orderLoading)} />
    </AdminShell>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardBody className="grid gap-1 py-5">
        <span className="text-sm text-text-muted">{label}</span>
        <span className="num text-2xl font-bold text-text-strong">{value}</span>
      </CardBody>
    </Card>
  );
}

function TableEmpty({ label }: { label: string }) {
  return <EmptyState icon={<BarChart3 />} title={label} className="py-8" />;
}
