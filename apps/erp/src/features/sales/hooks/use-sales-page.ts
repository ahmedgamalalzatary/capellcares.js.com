"use client";

import { useAdminAuth } from "@/features/auth/admin-auth";
import { useStore } from "@/infrastructure/store";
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
export type SalesOrderSort = "code" | "status" | "total" | "units" | "date";

const TOTALS_LIST = { filters: {}, sortKeys: ["name", "units", "revenue"] } satisfies ListSchema<never, keyof typeof productAccessors>;
const ORDERS_LIST = { filters: {}, sortKeys: ["code", "status", "total", "units", "date"] } satisfies ListSchema<never, SalesOrderSort>;

export function useSalesPage() {
  const { user } = useAdminAuth();
  const sales = useStore((s) => s.sales);
  const loaded = useStore((s) => s.loaded);

  const products = useLocalList(sales.productTotals, productAccessors, { listId: "sales-products", schema: TOTALS_LIST, paramPrefix: "products_" });
  const variants = useLocalList(sales.variantTotals, variantAccessors, { listId: "sales-variants", schema: TOTALS_LIST, paramPrefix: "variants_" });
  const list = usePaginatedList<never, SalesOrderSort>({ listId: "sales-orders", schema: ORDERS_LIST });
  const firstPage = list.state.page === 1 && !list.state.sort;
  const remote = useServerPage<SalesAnalytics["orders"][number]>(
    list.ready && !firstPage ? `/api/erp/sales/orders?${list.requestQuery}` : null
  );
  const orderRows = firstPage ? sales.orders : remote.items;
  const orderLoading = !loaded || (!firstPage && remote.loading);

  return { user, sales, loaded, products, variants, list, firstPage, remote, orderRows, orderLoading };
}
