import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchPaymobReconciliation = vi.fn();
const requeuePaymobCallback = vi.fn().mockResolvedValue(undefined);

vi.mock("@/features/auth/admin-auth", () => ({
  useAdminAuth: () => ({ user: { permissionKeys: ["orders.read", "orders.update_payment_status"] } })
}));
vi.mock("@/infrastructure/store", () => ({
  getStore: () => ({ fetchPaymobReconciliation, requeuePaymobCallback })
}));
vi.mock("@/shared/hooks/use-paginated-list", () => ({
  useLocalList: (rows: unknown[]) => ({
    sortedRows: rows,
    total: rows.length,
    paginationProps: () => ({})
  })
}));

import { useReconciliation } from "@/features/orders/hooks/use-reconciliation";

beforeEach(() => {
  fetchPaymobReconciliation.mockReset();
  requeuePaymobCallback.mockClear();
});

describe("useReconciliation", () => {
  it("loads payments and surfaces a failed refresh", async () => {
    fetchPaymobReconciliation.mockRejectedValueOnce(new Error("boom"));
    const { result } = renderHook(() => useReconciliation());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(true);
  });

  it("requeues a callback and loads the queue again", async () => {
    fetchPaymobReconciliation.mockResolvedValue({
      items: [{ checkoutId: "c1" }],
      callbackProblems: [{ callbackId: 9 }]
    });
    const { result } = renderHook(() => useReconciliation());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items).toHaveLength(1);
    expect(result.current.problems).toHaveLength(1);

    await act(async () => { await result.current.requeue(9); });
    expect(requeuePaymobCallback).toHaveBeenCalledWith(9);
    expect(fetchPaymobReconciliation).toHaveBeenCalledTimes(2);
  });
});
