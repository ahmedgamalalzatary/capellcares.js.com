import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/auth/admin-auth", () => ({
  useAdminAuth: () => ({ user: { role: "admin", name: "Admin", permissionKeys: ["promos.read", "orders.read", "sales.read", "products.read"] } })
}));
vi.mock("@/infrastructure/store", () => ({
  useStore: (selector: (state: unknown) => unknown) => selector({
    products: [],
    offers: [],
    collections: [],
    sales: { hourly: [], orders: [], summary: { totalOrders: 0, totalUnitsSold: 0, totalRevenue: 0 } },
    loaded: true
  })
}));
vi.mock("@/features/dashboard/hooks/use-payment-summary", () => ({
  usePaymentSummary: () => ({ pending: 2, confirmed: 1, failed: 0 })
}));
vi.mock("@/infrastructure/api/client", () => ({
  api: {
    get: () => ({
      then: () => ({ catch: (onRejected: (error: Error) => void) => onRejected(new Error("boom")) })
    })
  }
}));

import { useDashboardData } from "@/features/dashboard/hooks/use-dashboard-data";

describe("useDashboardData", () => {
  it("surfaces a promo read failure separately and exposes payment counts", async () => {
    const { result } = renderHook(() => useDashboardData());

    await waitFor(() => expect(result.current.promoFailed).toBe(true));
    expect(result.current.promoAttention).toBeNull();
    expect(result.current.allTimePayments?.pending).toBe(2);
    expect(result.current.ready).toBe(true);
  });
});
