"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Announcement } from "@capella/shared";
import { showErrorToast } from "@/shared/lib/errors";
import { getStore, useStore } from "@/infrastructure/store";
import { buildCategoryTreeOptions } from "@/shared/catalog/category-tree";
import { useCollapsedShopMedia } from "@/features/shop-media/hooks/use-collapsed-shop-media";
import { useCollapsedShopMediaItems } from "@/features/shop-media/hooks/use-collapsed-shop-media-items";
import type { EditableAnnouncement, EditableItem } from "@/features/shop-media/types";
import { isDetailTargetType } from "@/features/shop-media/lib/editable-section";

export function useShopMediaPage() {
  const shopPageBlocks = useStore((store) => store.shopPageBlocks);
  const storedAnnouncements = useStore((store) => store.announcements);
  const storedBarStatus = useStore((store) => store.announcementBarStatus);
  const products = useStore((store) => store.products);
  const categories = useStore((store) => store.categories);
  const offers = useStore((store) => store.offers);
  const collections = useStore((store) => store.collections);
  const [tab, setTab] = useState<"layout" | "announcements">("layout");
  const [announcementItems, setAnnouncementItems] = useState<EditableAnnouncement[]>([]);
  const [barStatus, setBarStatus] = useState<"active" | "inactive">("active");
  const [savingAnnouncements, setSavingAnnouncements] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const announcementsDirtyRef = useRef(false);
  const [announcementsDirty, setAnnouncementsDirty] = useState(false);
  const { collapsed: collapsedSections, toggle: toggleCollapsed } = useCollapsedShopMedia();
  const { collapsed: collapsedItems, toggle: toggleCollapsedItem } = useCollapsedShopMediaItems();

  useEffect(() => {
    if (announcementsDirtyRef.current) {
      return;
    }
    setAnnouncementItems((storedAnnouncements ?? []).map((item: Announcement) => ({
      id: String(item.id),
      arText: item.arText,
      enText: item.enText,
      status: item.status
    })));
    setBarStatus(storedBarStatus ?? "active");
  }, [storedAnnouncements, storedBarStatus]);

  // Soft-deleted entities still live in the store (the trash page reads them from these same slices), so every target picker has to exclude them itself.
  const targetOptionsByType = useMemo(() => ({
    product: products.filter((product) => !product.deletedAt).map((product) => ({ id: product.id, label: product.name.ar, depth: 0 })),
    offer: offers.filter((offer) => !offer.deletedAt).map((offer) => ({ id: offer.id, label: offer.name.ar, depth: 0 })),
    collection: collections.filter((collection) => !collection.deletedAt).map((collection) => ({ id: collection.id, label: collection.name.ar, depth: 0 })),
    category: buildCategoryTreeOptions(categories)
  }), [categories, collections, offers, products]);

  // A target deleted after the banner was set no longer resolves to an option: the storefront falls back to the home page, and the API refuses a deleted target, so saving stays blocked until a live one is chosen.
  const hasMissingTarget = (item: EditableItem) =>
    isDetailTargetType(item.targetType)
    && item.targetId !== null
    && !targetOptionsByType[item.targetType].some((option) => option.id === item.targetId);

  const markAnnouncementsDirty = (updater: (current: EditableAnnouncement[]) => EditableAnnouncement[]) => {
    announcementsDirtyRef.current = true;
    setAnnouncementsDirty(true);
    setAnnouncementItems(updater);
  };

  const setBarStatusDirty = (status: "active" | "inactive") => {
    announcementsDirtyRef.current = true;
    setAnnouncementsDirty(true);
    setBarStatus(status);
  };

  const addAnnouncement = () => markAnnouncementsDirty((current) => [
    ...current,
    { id: crypto.randomUUID(), arText: "", enText: "", status: "active" }
  ]);

  const saveAnnouncements = async () => {
    if (announcementItems.some((item) => !item.arText.trim() || !item.enText.trim())) {
      const validationError = new Error("أضيفي النص العربي والإنجليزي لكل إعلان قبل الحفظ.");
      setError(validationError.message);
      showErrorToast(validationError, validationError.message);
      return;
    }
    try {
      setSavingAnnouncements(true);
      setError(null);
      await getStore().replaceAnnouncements({
        barStatus,
        items: announcementItems.map((item, index) => ({
          arText: item.arText.trim(),
          enText: item.enText.trim(),
          status: item.status,
          sortOrder: index + 1
        }))
      });
      announcementsDirtyRef.current = false;
      setAnnouncementsDirty(false);
      toast.success("تم حفظ الإعلانات بنجاح.");
    } catch {
      const saveError = new Error("تعذر حفظ الإعلانات. حاولي مرة أخرى.");
      setError(saveError.message);
      showErrorToast(saveError, saveError.message);
    } finally {
      setSavingAnnouncements(false);
    }
  };

  return {
    shopPageBlocks,
    categories,
    tab,
    setTab,
    announcementItems,
    barStatus,
    savingAnnouncements,
    error,
    announcementsDirty,
    collapsedSections,
    toggleCollapsed,
    collapsedItems,
    toggleCollapsedItem,
    targetOptionsByType,
    hasMissingTarget,
    markAnnouncementsDirty,
    setBarStatusDirty,
    addAnnouncement,
    saveAnnouncements
  };
}
