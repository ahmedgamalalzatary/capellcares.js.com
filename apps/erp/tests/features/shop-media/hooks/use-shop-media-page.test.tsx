import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const replaceAnnouncements = vi.fn().mockResolvedValue(undefined);
const state = {
  shopPageBlocks: [],
  announcements: [{ id: 1, arText: "a", enText: "b", status: "active" }],
  announcementBarStatus: "active",
  products: [
    { id: 1, name: { ar: "حي" }, deletedAt: null },
    { id: 2, name: { ar: "محذوف" }, deletedAt: "2026-01-01" }
  ],
  categories: [],
  offers: [],
  collections: []
};

vi.mock("@/infrastructure/store", () => ({
  useStore: (selector: (value: typeof state) => unknown) => selector(state),
  getStore: () => ({ replaceAnnouncements })
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/shared/lib/errors", () => ({ showErrorToast: vi.fn() }));

import { useShopMediaPage } from "@/features/shop-media/hooks/use-shop-media-page";

describe("useShopMediaPage", () => {
  it("keeps live target options, flags deleted targets, and tracks announcement edits", async () => {
    const { result } = renderHook(() => useShopMediaPage());

    await waitFor(() => expect(result.current.announcementItems).toHaveLength(1));
    expect(result.current.targetOptionsByType.product.map((option) => option.id)).toEqual([1]);
    expect(result.current.hasMissingTarget({ targetType: "product", targetId: 1 } as never)).toBe(false);
    expect(result.current.hasMissingTarget({ targetType: "product", targetId: 2 } as never)).toBe(true);

    act(() => result.current.addAnnouncement());
    expect(result.current.announcementItems).toHaveLength(2);
    expect(result.current.announcementsDirty).toBe(true);
  });
});
