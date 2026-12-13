import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiGet = vi.fn();

vi.mock("@/features/auth/admin-auth", () => ({
  useAdminAuth: () => ({ hydrated: true, user: { role: "admin", name: "Admin", permissionKeys: [] } })
}));
vi.mock("@/infrastructure/api/client", () => ({ api: { get: (...args: unknown[]) => apiGet(...args) } }));

import { useStaffEditor } from "@/features/staff/hooks/use-staff-editor";

beforeEach(() => apiGet.mockReset());

describe("useStaffEditor", () => {
  it("loads a staff member", async () => {
    apiGet.mockResolvedValue({ item: { id: 5, name: "Mona" } });
    const { result } = renderHook(() => useStaffEditor(5));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.staffUser?.name).toBe("Mona");
    expect(result.current.missing).toBe(false);
  });

  it("rejects an invalid id without calling the API", async () => {
    const { result } = renderHook(() => useStaffEditor(0));
    await waitFor(() => expect(result.current.missing).toBe(true));
    expect(apiGet).not.toHaveBeenCalled();
  });
});
