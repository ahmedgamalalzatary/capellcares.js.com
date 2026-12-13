import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const pageState = { page: 1, sort: null as unknown };
const requested: (string | null)[] = [];
const sales = {
  productTotals: [],
  variantTotals: [],
  orders: [{ orderId: 1, orderCode: "A" }],
  summary: { totalOrders: 1, totalUnitsSold: 1, totalRevenue: 10 }
};

vi.mock("@/features/auth/admin-auth", () => ({ useAdminAuth: () => ({ user: { role: "admin", permissionKeys: [] } }) }));
vi.mock("@/infrastructure/store", () => ({ useStore: (selector: (state: unknown) => unknown) => selector({ sales, loaded: true }) }));
vi.mock("@/shared/hooks/use-paginated-list", () => ({
  useLocalList: (rows: unknown[]) => ({ sortedRows: rows, total: rows.length, paginationProps: () => ({}), sort: null, toggleSort: vi.fn() }),
  usePaginatedList: () => ({
    ready: true,
    requestQuery: "page=1",
    state: pageState,
    setFilter: vi.fn(),
    setSearch: vi.fn(),
    setSort: vi.fn(),
    toggleSort: vi.fn(),
    paginationProps: () => ({})
  })
}));
vi.mock("@/shared/hooks/use-server-page", () => ({
  useServerPage: (url: string | null) => {
    requested.push(url);
    return { items: [{ orderId: 9, orderCode: "REMOTE" }], total: 2, loading: false, error: null };
  }
}));

import { useSalesPage } from "@/features/sales/hooks/use-sales-page";

describe("useSalesPage", () => {
  it("uses the store's first page and keeps remote orders out of it", () => {
    const { result } = renderHook(() => useSalesPage());
    expect(requested.at(-1)).toBeNull();
    expect(result.current.firstPage).toBe(true);
    expect(result.current.orderRows).toEqual(sales.orders);
  });
});
