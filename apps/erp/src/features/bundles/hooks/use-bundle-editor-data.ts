"use client";

import { useEffect, useState } from "react";
import type { RelatedItemRef } from "@capella/shared";
import { api } from "@/infrastructure/api/client";
import { getErrorMessage } from "@/shared/lib/errors";

export function useBundleEditorData(endpoint: string) {
  const [relatedItems, setRelatedItems] = useState<RelatedItemRef[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setRelatedItems(null);
    setError(null);
    api
      .get<{ relatedItems?: RelatedItemRef[] }>(endpoint)
      .then((detail) => {
        if (active) setRelatedItems(detail.relatedItems ?? []);
      })
      .catch((failure) => {
        if (active) setError(getErrorMessage(failure, "تعذر تحميل العناصر المرتبطة."));
      });
    return () => {
      active = false;
    };
  }, [endpoint]);

  return { relatedItems, error, loading: relatedItems === null && !error };
}
