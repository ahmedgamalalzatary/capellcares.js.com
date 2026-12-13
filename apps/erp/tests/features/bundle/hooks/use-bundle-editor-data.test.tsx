import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/infrastructure/api/client", () => ({
  api: { get: () => Promise.resolve({ relatedItems: [{ kind: "product", id: 3 }] }) }
}));

import { useBundleEditorData } from "@/features/bundles/hooks/use-bundle-editor-data";

describe("useBundleEditorData", () => {
  it("loads related items for an entity", async () => {
    const { result } = renderHook(() => useBundleEditorData("/api/erp/offers/7"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.relatedItems).toEqual([{ kind: "product", id: 3 }]);
    expect(result.current.error).toBeNull();
  });
});
