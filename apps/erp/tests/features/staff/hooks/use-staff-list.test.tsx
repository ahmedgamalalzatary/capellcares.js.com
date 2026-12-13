import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiGet = vi.fn();
const apiDel = vi.fn().mockResolvedValue(undefined);

vi.mock("@/features/auth/admin-auth", () => ({
  useAdminAuth: () => ({ hydrated: true, user: { role: "admin", name: "Admin", permissionKeys: [] } })
}));
vi.mock("@/infrastructure/api/client", () => ({
  api: { get: (...args: unknown[]) => apiGet(...args), del: (...args: unknown[]) => apiDel(...args) }
}));

import { useStaffList } from "@/features/staff/hooks/use-staff-list";

beforeEach(() => {
  apiGet.mockReset();
  apiDel.mockClear();
});

describe("useStaffList", () => {
  it("loads staff and removes a deleted member", async () => {
    apiGet.mockResolvedValue({ items: [{ id: 1, name: "A" }, { id: 2, name: "B" }] });
    const { result } = renderHook(() => useStaffList());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.staffUsers).toHaveLength(2);

    await act(async () => { await result.current.confirmDelete({ id: 1, name: "A" } as never); });
    expect(apiDel).toHaveBeenCalledWith("/api/erp/staff/1");
    expect(result.current.staffUsers.map((user) => user.id)).toEqual([2]);
  });

  it("keeps the dialog open when deletion fails", async () => {
    apiGet.mockResolvedValue({ items: [{ id: 1, name: "A" }] });
    apiDel.mockRejectedValueOnce(new Error("nope"));
    const { result } = renderHook(() => useStaffList());
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.setPendingDelete({ id: 1, name: "A" } as never));
    await act(async () => { await result.current.confirmDelete(); });
    expect(result.current.pendingDelete?.id).toBe(1);
  });
});
