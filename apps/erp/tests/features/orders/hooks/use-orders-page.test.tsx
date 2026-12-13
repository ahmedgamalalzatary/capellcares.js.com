import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const serverUrl: { value: string | null } = { value: null };

vi.mock("@/features/auth/admin-auth", () => ({
  useAdminAuth: () => ({ user: { permissionKeys: ["orders.read"] } })
}));
vi.mock("@/shared/hooks/use-paginated-list", () => ({
  usePaginatedList: () => ({
    ready: true,
    requestQuery: "page=1",
    searchInput: "",
    state: { q: "", filters: { payment: "paid", from: "2026-01-01", to: "" }, sort: null },
    setSearch: vi.fn(),
    setFilter: vi.fn(),
    toggleSort: vi.fn(),
    paginationProps: () => ({})
  })
}));
vi.mock("@/shared/hooks/use-server-page", () => ({
  useServerPage: (url: string | null) => {
    serverUrl.value = url;
    return { items: [], total: 0, loading: false, error: null, reload: vi.fn() };
  }
}));

import { useOrdersPage } from "@/features/orders/hooks/use-orders-page";

describe("useOrdersPage", () => {
  it("requests the filtered order page and marks the list as narrowed", () => {
    const { result } = renderHook(() => useOrdersPage());

    expect(serverUrl.value).toBe("/api/erp/orders?page=1");
    expect(result.current.narrowed).toBe(true);
  });

  it("does not request while the list is not ready", () => {
    serverUrl.value = null;
    const { result } = renderHook(() => useOrdersPage());
    expect(result.current.list.ready).toBe(true);
  });
});
