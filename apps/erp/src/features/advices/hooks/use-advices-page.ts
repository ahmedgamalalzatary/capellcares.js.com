"use client";

import { useMemo, useState } from "react";
import type { Advice } from "@capella/shared";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { canUpdateErpModule } from "@/infrastructure/session/erp-permissions";
import { showErrorToast } from "@/shared/lib/errors";
import { getStore, useStore } from "@/infrastructure/store";
import { sortByIdOrder, useListReorder } from "@/shared/hooks/use-list-reorder";
import { usePaginatedList } from "@/shared/hooks/use-paginated-list";
import { sortRows } from "@/shared/lib/table-sort";
import type { ListSchema } from "@/shared/lib/pagination";
import { ADVICE_SORT_COLUMNS } from "@/features/advices/components/advices-table";

const ADVICES_LIST = {
  filters: { status: { default: "all", values: ["all", "active", "inactive"] } },
  sortKeys: ADVICE_SORT_COLUMNS.map((column) => column.key)
} satisfies ListSchema<"status", (typeof ADVICE_SORT_COLUMNS)[number]["key"]>;

export const ADVICE_TOGGLE_ERROR = "تعذر تحديث حالة النصيحة. حاولي مرة أخرى.";

const adviceSortAccessors = {
  title: (advice: Advice) => advice.title.ar,
  video: (advice: Advice) => advice.videoUrl,
  status: (advice: Advice) => (advice.status === "active" ? 0 : 1)
};

export function useAdvicesPage() {
  const { user } = useAdminAuth();
  const advices = useStore((s) => s.advices);
  const loaded = useStore((s) => s.loaded);
  const list = usePaginatedList({ listId: "advices", schema: ADVICES_LIST });
  const search = list.state.q;
  const statusFilter = list.state.filters.status;
  const sort = list.state.sort;
  const [pendingToggle, setPendingToggle] = useState<Advice | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Advice | null>(null);
  const [isToggling, setIsToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const reorder = useListReorder({
    persistedIds: useMemo(() => advices.map((advice) => advice.id), [advices]),
    save: (ids) => getStore().reorderAdvices({ ids }),
    successMessage: "تم حفظ ترتيب النصائح.",
    errorMessage: "تعذر حفظ ترتيب النصائح. حاولي مرة أخرى."
  });
  const canReorder = canUpdateErpModule(user, "advices") && !search.trim() && statusFilter === "all";

  const filtered = useMemo(() => {
    const ordered = sortByIdOrder(advices, reorder.orderedIds)
      .filter((advice) => statusFilter === "all" || advice.status === statusFilter);
    if (!search.trim()) return ordered;
    const term = search.trim().toLowerCase();
    return ordered.filter((advice) => advice.title.ar.toLowerCase().includes(term) || advice.title.en.toLowerCase().includes(term));
  }, [advices, reorder.orderedIds, search, statusFilter]);

  const sortedRows = useMemo(() => sortRows(filtered, adviceSortAccessors, sort), [filtered, sort]);
  const showReorder = canReorder && filtered.length > 1 && !sort;

  const closeToggleModal = () => {
    if (isToggling) return;
    setPendingToggle(null);
    setToggleError(null);
  };

  const confirmToggle = async () => {
    if (!pendingToggle) return;
    try {
      setIsToggling(true);
      setToggleError(null);
      await getStore().toggleAdviceStatus(pendingToggle.id);
      setPendingToggle(null);
    } catch (error) {
      showErrorToast(error, ADVICE_TOGGLE_ERROR);
      setToggleError(ADVICE_TOGGLE_ERROR);
    } finally {
      setIsToggling(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      await getStore().deleteAdvice(pendingDelete.id);
      setPendingDelete(null);
    } catch (error) {
      showErrorToast(error, "تعذر حذف النصيحة. حاولي مرة أخرى.");
    }
  };

  return {
    user,
    advices,
    loaded,
    list,
    search,
    statusFilter,
    sort,
    filtered,
    sortedRows,
    showReorder,
    pendingToggle,
    setPendingToggle,
    pendingDelete,
    setPendingDelete,
    isToggling,
    toggleError,
    closeToggleModal,
    confirmToggle,
    confirmDelete,
    reorder
  };
}
