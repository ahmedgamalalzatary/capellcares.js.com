"use client";

import { use, useEffect, useState } from "react";
import { notFound } from "next/navigation";
import type { RelatedItemRef } from "@capella/shared";
import { ForbiddenPage } from "@/components/admin/permission-gate";
import { useAdminAuth } from "@/components/providers/admin-auth";
import { CollectionForm } from "@/features/collections/components/collection-form";
import { ItemAddonsPanel } from "@/features/addons/components/item-addons-panel";
import { buildRelatedOptions } from "@/shared/catalog/related-options";
import { Alert } from "@/shared/components/ui/alert";
import { Card } from "@/shared/components/ui/card";
import { FormSkeleton } from "@/shared/components/ui/skeleton";
import { AdminShell } from "@/components/shell/admin-shell";
import { api } from "@/infrastructure/api/client";
import { getErrorMessage } from "@/shared/lib/errors";
import { canReadErpModule, canUpdateErpModule } from "@/infrastructure/session/erp-permissions";
import { useStore } from "@/infrastructure/store";

export default function EditCollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = useAdminAuth();
  const { id } = use(params);
  const collections = useStore((s) => s.collections);
  const products = useStore((s) => s.products);
  const categories = useStore((s) => s.categories);
  const offers = useStore((s) => s.offers);
  const loaded = useStore((s) => s.loaded);
  const error = useStore((s) => s.error);
  const collection = collections.find((item) => item.id === Number(id));

  const [relatedItems, setRelatedItems] = useState<RelatedItemRef[] | null>(null);
  const [relatedItemsError, setRelatedItemsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setRelatedItems(null);
    setRelatedItemsError(null);
    api
      .get<{ relatedItems?: RelatedItemRef[] }>(`/api/erp/collections/${id}`)
      .then((detail) => {
        if (active) setRelatedItems(detail.relatedItems ?? []);
      })
      .catch((fetchError) => {
        if (active) {
          setRelatedItemsError(getErrorMessage(fetchError, "تعذر تحميل العناصر المرتبطة."));
        }
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (!canReadErpModule(user, "collections")) {
    return (
      <ForbiddenPage title="المجموعات" crumbs={[{ label: "المجموعات", href: "/collections" }, { label: "غير مصرح" }]} message="لا تملكين صلاحية الوصول إلى المجموعات." />
    );
  }

  if (!canUpdateErpModule(user, "collections")) {
    return (
      <ForbiddenPage title="تعديل المجموعة" crumbs={[{ label: "المجموعات", href: "/collections" }, { label: "غير مصرح" }]} message="لا تملكين صلاحية تعديل المجموعات." />
    );
  }

  if (!loaded) {
    return (
      <AdminShell title="تحميل المجموعة…" crumbs={[{ label: "المجموعات", href: "/collections" }, { label: "تحميل" }]}>
        <FormSkeleton />
      </AdminShell>
    );
  }

  if (error && !collection) {
    return (
      <AdminShell title="تعذر تحميل المجموعة" crumbs={[{ label: "المجموعات", href: "/collections" }, { label: "خطأ" }]}>
        <Card>
          <div className="p-5 sm:p-6">
            <Alert tone="danger" title="تعذر تحميل بيانات المجموعة">{error}</Alert>
          </div>
        </Card>
      </AdminShell>
    );
  }

  if (!collection) return notFound();

  if (relatedItems === null && !relatedItemsError) {
    return (
      <AdminShell title={`تعديل: ${collection.name.ar}`} crumbs={[{ label: "المجموعات", href: "/collections" }, { label: "تعديل" }]}>
        <FormSkeleton />
      </AdminShell>
    );
  }

  return (
    <AdminShell title={`تعديل: ${collection.name.ar}`} crumbs={[{ label: "المجموعات", href: "/collections" }, { label: "تعديل" }]}>
      {relatedItemsError ? (
        <div className="mb-5">
          <Alert tone="warning">
            تعذر تحميل العناصر المرتبطة الحالية. يمكنك تعديل باقي بيانات المجموعة، لكن تم تعطيل هذا القسم لتجنب حذف العلاقات الحالية. {relatedItemsError}
          </Alert>
        </div>
      ) : null}
      <CollectionForm
        mode="edit"
        initial={relatedItems === null ? collection : { ...collection, relatedItems }}
        products={products}
        categories={categories}
        relatedOptions={buildRelatedOptions(products, offers, collections)}
        relatedItemsAvailable={!relatedItemsError}
      />
      <ItemAddonsPanel ownerType="collection" ownerId={collection.id} />
    </AdminShell>
  );
}
