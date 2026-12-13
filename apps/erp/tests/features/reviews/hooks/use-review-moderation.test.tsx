import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn().mockResolvedValue(undefined);
const del = vi.fn().mockResolvedValue(undefined);
const { showErrorToast } = vi.hoisted(() => ({ showErrorToast: vi.fn() }));

vi.mock("@/infrastructure/api/client", () => ({ api: { post: (...a: unknown[]) => post(...a), del: (...a: unknown[]) => del(...a) } }));
vi.mock("@/shared/lib/errors", () => ({ showErrorToast }));

import { useReviewModeration } from "@/features/reviews/hooks/use-review-moderation";

beforeEach(() => { post.mockClear(); del.mockClear(); showErrorToast.mockClear(); });

describe("useReviewModeration", () => {
  it("toggles a review and reloads the page", async () => {
    const reload = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() => useReviewModeration(reload));

    await act(async () => { await result.current.mutate("toggle", 5); });
    expect(post).toHaveBeenCalledWith("/api/erp/reviews/5/toggle-status");
    expect(reload).toHaveBeenCalled();
  });

  it("deletes a review and reports a failed delete", async () => {
    const reload = vi.fn().mockResolvedValue(true);
    del.mockRejectedValueOnce(new Error("no"));
    const { result } = renderHook(() => useReviewModeration(reload));

    await act(async () => { await result.current.mutate("delete", 6); });
    expect(del).toHaveBeenCalledWith("/api/erp/reviews/6");
    expect(reload).not.toHaveBeenCalled();
    expect(showErrorToast).toHaveBeenCalled();
  });
});
