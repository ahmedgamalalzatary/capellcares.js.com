"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { compareByScopedOrdering, type Category } from "@capella/shared";
import { showErrorToast } from "@/shared/lib/errors";
import { moveItem } from "@/shared/lib/array";
import { getStore, useStore } from "@/infrastructure/store";
import { useCollapsedCategories } from "@/features/categories/hooks/use-collapsed-categories";
import { buildPersistedCategoryOrders, categoryParentKey } from "@/features/categories/lib/category-order";

export type LevelFilter = "all" | "root" | "child";

export const LEVEL_FILTER_OPTIONS = [
  { value: "all", label: "كل الأقسام" },
  { value: "root", label: "أقسام رئيسية" },
  { value: "child", label: "أقسام فرعية" }
];

export function useCategoriesPage() {
  const categories = useStore((s) => s.categories);
  const products = useStore((s) => s.products);
  const loaded = useStore((s) => s.loaded);
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState<LevelFilter>("all");
  const [pendingDelete, setPendingDelete] = useState<{ id: number; blocked: boolean } | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const { collapsed, toggle: toggleCollapsed } = useCollapsedCategories();
  const [draftOrders, setDraftOrders] = useState<Record<string, number[]>>(() =>
    Object.fromEntries(buildPersistedCategoryOrders(categories.filter((category) => !category.deletedAt)).entries())
  );

  const activeCategories = useMemo(() => categories.filter((category) => !category.deletedAt), [categories]);
  const persistedOrders = useMemo(() => buildPersistedCategoryOrders(activeCategories), [activeCategories]);

  useEffect(() => {
    setDraftOrders(Object.fromEntries(buildPersistedCategoryOrders(categories.filter((category) => !category.deletedAt)).entries()));
  }, [categories]);

  const filtering = search.trim().length > 0 || level !== "all";

  const matches = useMemo(() => {
    const query = search.trim().toLowerCase();
    return activeCategories.filter((category) => {
      if (level === "root" && category.parentId != null) return false;
      if (level === "child" && category.parentId == null) return false;
      if (!query) return true;
      return category.name.ar.toLowerCase().includes(query) || category.name.en.toLowerCase().includes(query);
    });
  }, [activeCategories, level, search]);

  // Every match keeps its whole ancestor chain, so the tree shows where it lives.
  const visibleIds = useMemo(() => {
    const ids = new Set<number>();
    const byId = new Map(activeCategories.map((category) => [category.id, category]));
    for (const category of matches) {
      ids.add(category.id);
      let parentId = category.parentId;
      const guard = new Set<number>();
      while (parentId != null && !guard.has(parentId)) {
        guard.add(parentId);
        ids.add(parentId);
        parentId = byId.get(parentId)?.parentId ?? null;
      }
    }
    return ids;
  }, [activeCategories, matches]);

  const tree = useMemo(() => {
    const children = new Map<number | null, Category[]>();
    for (const category of activeCategories) {
      if (filtering && !visibleIds.has(category.id)) continue;
      const list = children.get(category.parentId) ?? [];
      list.push(category);
      children.set(category.parentId, list);
    }
    for (const [parentId, list] of children.entries()) {
      const orderedIds = draftOrders[categoryParentKey(parentId)];
      if (orderedIds?.length) {
        const ordered = orderedIds
          .map((id) => list.find((item) => item.id === id))
          .filter((item): item is Category => Boolean(item));
        const seen = new Set(ordered.map((item) => item.id));
        children.set(parentId, [...ordered, ...list.filter((item) => !seen.has(item.id))]);
        continue;
      }
      list.sort(compareByScopedOrdering.bind(null, "erp"));
    }
    return children;
  }, [activeCategories, draftOrders, filtering, visibleIds]);

  const productCount = useMemo(() => {
    const map = new Map<number, number>();
    for (const product of products) {
      if (product.deletedAt) continue;
      map.set(product.categoryId, (map.get(product.categoryId) ?? 0) + 1);
    }
    return map;
  }, [products]);

  const dirtyGroups = useMemo(() => {
    return Object.entries(draftOrders).filter(([groupKey, ids]) => {
      const persisted = persistedOrders.get(groupKey) ?? [];
      return ids.length > 0 && (ids.length !== persisted.length || ids.some((id, index) => id !== persisted[index]));
    });
  }, [draftOrders, persistedOrders]);
  const isDirty = dirtyGroups.length > 0;

  const moveCategory = (parentId: number | null, id: number, direction: -1 | 1) => {
    const groupKey = categoryParentKey(parentId);
    setDraftOrders((current) => {
      const source = current[groupKey] ?? persistedOrders.get(groupKey) ?? [];
      const index = source.indexOf(id);
      if (index === -1) {
        return current;
      }
      const next = moveItem(source, index, direction);
      return next === source ? current : { ...current, [groupKey]: next };
    });
  };

  const saveRootOrder = async () => {
    if (!isDirty || savingOrder) {
      return;
    }
    setSavingOrder(true);
    try {
      for (const [groupKey, ids] of dirtyGroups) {
        const parentId = groupKey === categoryParentKey(null) ? null : Number(groupKey.replace("parent:", ""));
        await getStore().reorderCategories({ parentId, ids });
      }
      toast.success("تم حفظ ترتيب الأقسام.");
    } catch (error) {
      showErrorToast(error, "تعذر حفظ ترتيب الأقسام. حاولي مرة أخرى.");
    } finally {
      setSavingOrder(false);
    }
  };

  const onAskDelete = (id: number) => {
    const linked = products.some((product) => !product.deletedAt && product.categoryId === id);
    setPendingDelete({ id, blocked: linked });
  };

  const doDelete = async () => {
    if (!pendingDelete || pendingDelete.blocked) {
      return;
    }
    const { id } = pendingDelete;
    try {
      const result = await getStore().softDeleteCategory(id);
      if (!result.ok) {
        setPendingDelete({ id, blocked: true });
        return;
      }
      setPendingDelete(null);
    } catch (error) {
      showErrorToast(error, "تعذر حذف القسم. حاولي مرة أخرى.");
    }
  };

  return {
    loaded,
    search,
    setSearch,
    level,
    setLevel,
    filtering,
    matches,
    tree,
    roots: tree.get(null) ?? [],
    productCount,
    dirtyGroups,
    isDirty,
    savingOrder,
    moveCategory,
    saveRootOrder,
    pendingDelete,
    setPendingDelete,
    onAskDelete,
    doDelete,
    collapsed,
    toggleCollapsed
  };
}
