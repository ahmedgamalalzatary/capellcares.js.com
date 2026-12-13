"use client";

import { useEffect, useState } from "react";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { hasErpPermission } from "@/infrastructure/session/erp-permissions";
import { getStore } from "@/infrastructure/store";
import { useLocalList } from "@/shared/hooks/use-paginated-list";
import type { ListSchema } from "@/shared/lib/pagination";
import type { PaymobCallbackProblem as CallbackProblem, PaymobReconciliationItem as ReconciliationItem } from "@/infrastructure/store/types";

const QUEUE_LIST = { filters: {}, sortKeys: [] } satisfies ListSchema<never, never>;
const NO_SORT = {};

export function useReconciliation() {
  const { user } = useAdminAuth();
  const [items, setItems] = useState<ReconciliationItem[]>([]);
  const [problems, setProblems] = useState<CallbackProblem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const allowed = hasErpPermission(user, "orders.read");
  const canRequeue = hasErpPermission(user, "orders.update_payment_status");
  const payments = useLocalList(items, NO_SORT, { listId: "reconciliation-payments", schema: QUEUE_LIST, paramPrefix: "payments_" });
  const notices = useLocalList(problems, NO_SORT, { listId: "reconciliation-notices", schema: QUEUE_LIST, paramPrefix: "notices_" });

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    setLoading(true);
    void getStore().fetchPaymobReconciliation()
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setProblems(result.callbackProblems);
        setError(false);
      })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [allowed, reloadKey]);

  const requeue = async (callbackId: number) => {
    try {
      await getStore().requeuePaymobCallback(callbackId);
      setReloadKey((key) => key + 1);
    } catch {
      setError(true);
    }
  };

  return { user, allowed, canRequeue, items, problems, loading, error, payments, notices, requeue };
}
