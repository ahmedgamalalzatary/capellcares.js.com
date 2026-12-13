"use client";

import { useEffect, useState } from "react";
import type { AdminShipmentListItemDto } from "@capella/shared";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { hasErpPermission } from "@/infrastructure/session/erp-permissions";
import { usePaginatedList } from "@/shared/hooks/use-paginated-list";
import { useServerPage } from "@/shared/hooks/use-server-page";
import { isDateKey, localDayEnd, localDayStart } from "@/shared/lib/format";
import type { ListSchema } from "@/shared/lib/pagination";
import { carrierStateLabels } from "@/features/shipping/lib/labels";
import type { ShippingSortKey } from "@/features/shipping/components/shipments-table";

export const SHIPPING_SECTIONS = [
  { key: "all", label: "كل الشحنات" },
  { key: "needs_attention", label: "تحتاج انتباه" },
  { key: "returns", label: "المرتجعات والاستبدالات" }
] as const;

const SHIPPING_SORT_KEYS: ShippingSortKey[] = ["code", "kind", "tracking", "customer", "carrier", "manual", "custody", "size", "shipping", "payment", "date"];

const SHIPPING_LIST = {
  filters: {
    section: { default: "all", values: SHIPPING_SECTIONS.map((item) => item.key) },
    status: { default: "all", values: ["all", ...Object.keys(carrierStateLabels)] },
    payment: { default: "all", values: ["all", "cod", "paymob"] },
    from: { default: "", accepts: isDateKey },
    to: { default: "", accepts: isDateKey }
  },
  sortKeys: SHIPPING_SORT_KEYS
} satisfies ListSchema<"section" | "status" | "payment" | "from" | "to", ShippingSortKey>;

// "all" means no filter; calendar days go to the server as the viewer's own day bounds.
const shippingRequest = (filters: Record<"section" | "status" | "payment" | "from" | "to", string>) => ({
  section: filters.section === "all" ? undefined : filters.section,
  status: filters.status === "all" ? undefined : filters.status,
  payment: filters.payment === "all" ? undefined : filters.payment,
  from: filters.from ? localDayStart(filters.from) : undefined,
  to: filters.to ? localDayEnd(filters.to) : undefined
});

export function useShippingPage() {
  const { user, hydrated } = useAdminAuth();
  const canRead = hasErpPermission(user, "shipping.read");
  const canModify = hasErpPermission(user, "shipping.update_state");
  const [selected, setSelected] = useState<number[]>([]);
  const [refreshError, setRefreshError] = useState(false);
  const list = usePaginatedList({ listId: "shipping", schema: SHIPPING_LIST, searchDelay: 300, toRequest: shippingRequest });
  const enabled = hydrated && canRead;
  const server = useServerPage<AdminShipmentListItemDto>(enabled && list.ready ? `/api/erp/shipping?${list.requestQuery}` : null);
  const { section, status, payment, from, to } = list.state.filters;
  const narrowed = Boolean(list.state.q) || section !== "all" || status !== "all" || payment !== "all" || Boolean(from) || Boolean(to);
  const firstLoad = server.loading && server.items.length === 0;

  // A selection only makes sense for rows on screen; a different page or filter starts a fresh one.
  useEffect(() => {
    setSelected([]);
  }, [list.requestQuery]);

  const selectable = server.items.filter((item) => item.kind === "outgoing").map((item) => item.orderId);
  const toggle = (orderId: number) => {
    setSelected((prev) => prev.includes(orderId) ? prev.filter((id) => id !== orderId) : prev.length < 50 ? [...prev, orderId] : prev);
  };
  const refresh = async () => {
    setRefreshError(!(await server.reload()));
  };

  return {
    user,
    hydrated,
    canRead,
    canModify,
    selected,
    setSelected,
    refreshError,
    list,
    server,
    section,
    status,
    payment,
    from,
    to,
    narrowed,
    firstLoad,
    selectable,
    toggle,
    refresh
  };
}
