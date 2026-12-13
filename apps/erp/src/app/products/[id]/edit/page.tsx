"use client";

import { use } from "react";
import { notFound } from "next/navigation";
import { ForbiddenPage } from "@/shell/permission-gate";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { AdminShell } from "@/shell/admin-shell";
import { Alert } from "@/shared/components/ui/alert";
import { FormSkeleton } from "@/shared/components/ui/skeleton";
import { ProductForm } from "@/features/products/components/product-form";
import { ItemAddonsPanel } from "@/features/addons/components/item-addons-panel";
import { buildRelatedOptions } from "@/shared/catalog/related-options";
import { canReadErpModule, canUpdateErpModule } from "@/infrastructure/session/erp-permissions";
import { useStore } from "@/infrastructure/store";
import { useProductEditor } from "@/features/products/hooks/use-product-editor";

export default function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = useAdminAuth();
  if (!canReadErpModule(user, "products")) {
    return (
      <ForbiddenPage title="المنتجات" crumbs={[{ label: "المنتجات", href: "/products" }, { label: "غير مصرح" }]} message="لا تملكين صلاحية الوصول إلى المنتجات." />
    );
  }

  if (!canUpdateErpModule(user, "products")) {
    return (
      <ForbiddenPage title="تعديل المنتج" crumbs={[{ label: "المنتجات", href: "/products" }, { label: "غير مصرح" }]} message="لا تملكين صلاحية تعديل المنتجات." />
    );
  }

  return <EditProductPageContent params={params} />;
}

function EditProductPageContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const products = useStore((s) => s.products);
  const offers = useStore((s) => s.offers);
  const collections = useStore((s) => s.collections);
  const categories = useStore((s) => s.categories);
  const loaded = useStore((s) => s.loaded);
  const error = useStore((s) => s.error);
  const product = products.find((p) => p.id === Number(id));
  const { relatedItems, error: relatedItemsError, loading: relatedItemsLoading } = useProductEditor(id);

  if (!loaded) {
    return (
      <AdminShell title="تعديل المنتج" crumbs={[{ label: "المنتجات", href: "/products" }, { label: "تعديل" }]}>
        <FormSkeleton />
      </AdminShell>
    );
  }

  if (error && !product) {
    return (
      <AdminShell title="تعذر تحميل المنتج" crumbs={[{ label: "المنتجات", href: "/products" }, { label: "خطأ" }]}>
        <Alert tone="danger" title="تعذر تحميل بيانات المنتج">{error}</Alert>
      </AdminShell>
    );
  }

  if (!product) return notFound();

  if (relatedItemsLoading) {
    return (
      <AdminShell title={`تعديل: ${product.name.ar}`} crumbs={[{ label: "المنتجات", href: "/products" }, { label: "تعديل" }]}>
        <FormSkeleton />
      </AdminShell>
    );
  }

  return (
    <AdminShell
      title={`تعديل: ${product.name.ar}`}
      crumbs={[{ label: "المنتجات", href: "/products" }, { label: "تعديل" }]}
    >
      <ProductForm
        mode="edit"
        initial={relatedItems === null ? product : { ...product, relatedItems }}
        categories={categories}
        relatedOptions={buildRelatedOptions(products, offers, collections)}
        relatedItemsAvailable={!relatedItemsError}
      />
      <ItemAddonsPanel ownerType="product" ownerId={product.id} product={product} />
    </AdminShell>
  );
}
