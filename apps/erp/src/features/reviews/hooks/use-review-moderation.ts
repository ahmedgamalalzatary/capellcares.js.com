"use client";

import { useState } from "react";
import { api } from "@/infrastructure/api/client";
import { showErrorToast } from "@/shared/lib/errors";

export function useReviewModeration(reload: () => Promise<unknown>) {
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);

  const mutate = async (action: "toggle" | "delete", id: number) => {
    try {
      if (action === "toggle") await api.post(`/api/erp/reviews/${id}/toggle-status`);
      else await api.del(`/api/erp/reviews/${id}`);
      await reload();
    } catch (mutationError) {
      showErrorToast(mutationError, "تعذر تحديث التقييم. حاولي مرة أخرى.");
    }
  };

  return { pendingDelete, setPendingDelete, mutate };
}
