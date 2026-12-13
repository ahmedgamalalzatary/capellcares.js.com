import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const auth = { hydrated: true, user: { role: "admin", name: "Admin", permissionKeys: ["shipping.read", "shipping.update_state"] } };
const requested: (string | null)[] = [];
const reload = vi.fn().mockResolvedValue(true);

vi.mock("@/features/auth/admin-auth", () => ({ useAdminAuth: () => auth }));
vi.mock("@/shared/hooks/use-paginated-list", () => ({
  usePaginatedList: () => ({
    ready: true,
    requestQuery: "page=1",
    searchInput: "",
    state: { q: "", filters: { section: "all", status: "all", payment: "all", from: "", to: "" } },
    setSearch: vi.fn(),
    setFilter: vi.fn(),
    toggleSort: vi.fn(),
    paginationProps: () => ({})
  })
}));
vi.mock("@/shared/hooks/use-server-page", () => ({
  useServerPage: (url: string | null) => {
    requested.push(url);
    return {
      items: [{ orderId: 1, kind: "outgoing" }, { orderId: 2, kind: "return" }],
      total: 2,
      loading: false,
      error: null,
      reload
    };
  }
}));

import { useShippingPage } from "@/features/shipping/hooks/use-shipping-page";

describe("useShippingPage", () => {
  it("requests the active list and selects outgoing rows only", () => {
    const { result } = renderHook(() => useShippingPage());

    expect(requested.at(-1)).toBe("/api/erp/shipping?page=1");
    expect(result.current.canModify).toBe(true);
    expect(result.current.selectable).toEqual([1]);

    act(() => result.current.toggle(1));
    expect(result.current.selected).toEqual([1]);
    act(() => result.current.toggle(1));
    expect(result.current.selected).toEqual([]);
  });
});
