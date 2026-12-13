"use client";

import { ForbiddenPage } from "@/shell/permission-gate";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { AdminShell } from "@/shell/admin-shell";
import { OfferForm } from "@/features/offers/components/offer-form";
import { buildRelatedOptions } from "@/shared/catalog/related-options";
import { canCreateErpModule } from "@/infrastructure/session/erp-permissions";
import { useStore } from "@/infrastructure/store";

export default function NewOfferPage() {
  const { user } = useAdminAuth();
  const products = useStore((s) => s.products);
  const categories = useStore((s) => s.categories);
  const offers = useStore((s) => s.offers);
  const collections = useStore((s) => s.collections);
  if (!canCreateErpModule(user, "offers")) {
    return (
      <ForbiddenPage title="عرض جديد" crumbs={[{ label: "العروض", href: "/offers" }, { label: "غير مصرح" }]} message="لا تملكين صلاحية إنشاء العروض." />
    );
  }
  return (
    <AdminShell title="عرض جديد" crumbs={[{ label: "العروض", href: "/offers" }, { label: "عرض جديد" }]}>
      <OfferForm mode="new" products={products} categories={categories} relatedOptions={buildRelatedOptions(products, offers, collections)} />
    </AdminShell>
  );
}
