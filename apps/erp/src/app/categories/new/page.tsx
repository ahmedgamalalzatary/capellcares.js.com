"use client";

import { ForbiddenPage } from "@/shell/permission-gate";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { AdminShell } from "@/shell/admin-shell";
import { CategoryForm } from "@/features/categories/components/category-form";
import { canCreateErpModule } from "@/infrastructure/session/erp-permissions";
import { useStore } from "@/infrastructure/store";

export default function NewCategoryPage() {
  const { user } = useAdminAuth();
  const categories = useStore((s) => s.categories);
  if (!canCreateErpModule(user, "categories")) {
    return (
      <ForbiddenPage title="قسم جديد" crumbs={[{ label: "الأقسام", href: "/categories" }, { label: "غير مصرح" }]} message="لا تملكين صلاحية إنشاء الأقسام." />
    );
  }
  return (
    <AdminShell title="قسم جديد" crumbs={[{ label: "الأقسام", href: "/categories" }, { label: "قسم جديد" }]}>
      <CategoryForm mode="new" categories={categories} />
    </AdminShell>
  );
}
