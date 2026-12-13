"use client";

import type { OrderSummary } from "@capella/shared";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { canReadErpModule } from "@/infrastructure/session/erp-permissions";
import { usePaginatedList } from "@/shared/hooks/use-paginated-list";
import { useServerPage } from "@/shared/hooks/use-server-page";
import { isDateKey, localDayEnd, localDayStart } from "@/shared/lib/format";
import { paymentStatusLabel } from "@/shared/lib/payment-status";
import type { ListSchema } from "@/shared/lib/pagination";
import { ORDER_SORT_KEYS, type OrderSortKey } from "@/features/orders/components/orders-table";

const ORDERS_LIST = {
  filters: {
    payment: { default: "all", values: ["all", ...Object.keys(paymentStatusLabel)] },
    from: { default: "", accepts: isDateKey },
    to: { default: "", accepts: isDateKey }
  },
  sortKeys: ORDER_SORT_KEYS
} satisfies ListSchema<"payment" | "from" | "to", OrderSortKey>;

// The address keeps calendar days; the server compares exact instants, so send the viewer's own day bounds.
const ordersRequest = (filters: Record<"payment" | "from" | "to", string>) => ({
  payment: filters.payment === "all" ? undefined : filters.payment,
  from: filters.from ? localDayStart(filters.from) : undefined,
  to: filters.to ? localDayEnd(filters.to) : undefined
});

export function useOrdersPage() {
  const { user } = useAdminAuth();
  const allowed = canReadErpModule(user, "orders");
  const list = usePaginatedList({ listId: "orders", schema: ORDERS_LIST, searchDelay: 300, toRequest: ordersRequest });
  const server = useServerPage<OrderSummary>(allowed && list.ready ? `/api/erp/orders?${list.requestQuery}` : null);
  const { payment, from, to } = list.state.filters;
  const narrowed = Boolean(list.state.q) || payment !== "all" || Boolean(from) || Boolean(to);

  return { user, allowed, list, server, payment, from, to, narrowed };
}
