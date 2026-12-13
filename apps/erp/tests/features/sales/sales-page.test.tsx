import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/infrastructure/api/client";
import { formatMoney } from "@/shared/lib/format";

vi.mock("@/infrastructure/api/client", () => ({ api: { get: vi.fn() } }));

vi.mock("@/components/shell/admin-shell", () => ({
  AdminShell: ({ children }: any) => createElement("div", null, children)
}));

const allowedUser = { name: "Admin User", email: "admin@capella.test", role: "admin", permissionKeys: ["sales.read"] };
const mockedUseAdminAuth = vi.fn(() => ({ user: allowedUser, hydrated: true, logout: vi.fn() }));

vi.mock("@/components/providers/admin-auth", () => ({
  useAdminAuth: () => mockedUseAdminAuth()
}));

vi.mock("@/infrastructure/store", () => ({
  useStore: (selector: any) => selector({
    loaded: true,
    sales: {
      summary: {
        totalOrders: 2,
        totalUnitsSold: 4,
        totalRevenue: 140
      },
      productTotals: [
        { productId: 1, productName: "Baseline Product 1", unitsSold: 3, revenue: 105 },
        { productId: 2, productName: "Baseline Product 2", unitsSold: 1, revenue: 35 }
      ],
      variantTotals: [
        { variantId: 11, productId: 1, productName: "Baseline Product 1", variantLabel: "100ml", unitsSold: 3, revenue: 105 },
        { variantId: 12, productId: 2, productName: "Baseline Product 2", variantLabel: "200ml", unitsSold: 1, revenue: 35 }
      ],
      orders: [
        { orderId: 5, orderCode: "SALE-001", paymentStatus: "denied", totalAmount: 70, unitsSold: 2, createdAt: "2026-05-19T00:00:00.000Z", items: [{ label: "Baseline Product 1 / 100ml", unitsSold: 2 }] },
        { orderId: 6, orderCode: "SALE-002", paymentStatus: "accepted", totalAmount: 70, unitsSold: 2, createdAt: "2026-05-20T00:00:00.000Z", items: [{ label: "Baseline Product 1 / 100ml", unitsSold: 1 }, { label: "Baseline Product 2 / 200ml", unitsSold: 1 }] }
      ]
    }
  })
}));

import SalesPage from "@/app/sales/page";

// formatMoney may emit a non-breaking space that testing-library normalizes away on the DOM side only, so compare with all whitespace stripped from both sides.
function money(value: number) {
  const expected = formatMoney(value).replace(/\s+/gu, "");
  return (_content: string, element: Element | null) =>
    element?.textContent?.replace(/\s+/gu, "") === expected;
}

// Item rows split the label and the quantity across elements, so match on the whole text content instead of a direct text node.
const exactly = (expected: string) => (_content: string, element: Element | null) => element?.textContent === expected;

describe("SalesPage", () => {
  afterEach(() => {
    cleanup();
    window.history.replaceState({}, "", "/sales");
    sessionStorage.clear();
    vi.mocked(api.get).mockReset();
    mockedUseAdminAuth.mockReset();
    mockedUseAdminAuth.mockReturnValue({ user: allowedUser, hydrated: true, logout: vi.fn() });
  });

  it("shows a 403 state for staff without sales.read", () => {
    mockedUseAdminAuth.mockReturnValue({
      user: { name: "Staff User", email: "staff@capella.test", role: "staff", permissionKeys: [] },
      hydrated: true,
      logout: vi.fn()
    });

    render(createElement(SalesPage));

    expect(screen.getByText("غير مصرح")).toBeInTheDocument();
    expect(screen.getByText("لا تملكين صلاحية الوصول إلى المبيعات.")).toBeInTheDocument();
  });

  it("formats every money figure with the shared price formatter", () => {
    render(createElement(SalesPage));

    expect(screen.getAllByText(money(140)).length).toBe(1);
    expect(screen.getAllByText(money(105)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(money(70)).length).toBe(2);
  });

  it("renders payment status in Arabic instead of the raw enum", () => {
    render(createElement(SalesPage));

    expect(screen.getByText("مرفوض")).toBeInTheDocument();
    expect(screen.getByText("مقبول")).toBeInTheDocument();
    expect(screen.queryByText("denied")).not.toBeInTheDocument();
    expect(screen.queryByText("accepted")).not.toBeInTheDocument();
  });

  it("restores the server order page without changing the summary", async () => {
    window.history.replaceState({}, "", "/sales?page=2&sort=units&dir=desc");
    vi.mocked(api.get).mockResolvedValueOnce({
      items: [{ orderId: 21, orderCode: "SALE-021", paymentStatus: "accepted", totalAmount: 35,
        unitsSold: 1, createdAt: "2026-05-18T00:00:00.000Z", items: [] }],
      pagination: { total: 21 }
    });
    render(createElement(SalesPage));
    expect(await screen.findByText("SALE-021")).toBeInTheDocument();
    expect(screen.queryByText("SALE-001")).toBeNull();
    expect(screen.getByText(money(140))).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/api/erp/sales/orders?page=2&sort=units&dir=desc");
  });

  it("renders summary metrics and per-order breakdown", () => {
    render(createElement(SalesPage));

    expect(screen.getByText("إجمالي الطلبات")).toBeInTheDocument();
    expect(screen.getByText("إجمالي الوحدات")).toBeInTheDocument();
    expect(screen.getByText("إجمالي الإيراد")).toBeInTheDocument();
    expect(screen.getByText("Baseline Product 1")).toBeInTheDocument();
    expect(screen.getByText("SALE-001")).toBeInTheDocument();
    expect(screen.getAllByText("Baseline Product 1 / 100ml").length).toBeGreaterThan(0);
    expect(screen.getAllByText(exactly("Baseline Product 1 / 100ml × 2")).length).toBeGreaterThan(0);
    expect(screen.getAllByText(exactly("Baseline Product 2 / 200ml × 1")).length).toBeGreaterThan(0);
  });
});
