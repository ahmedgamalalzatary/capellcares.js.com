"use client";

import Link from "next/link";
import { Check, Layers, Plus } from "lucide-react";
import { AdminConfirmModal } from "@/shared/components/admin/admin-confirm-modal";
import { AdminListHeader } from "@/shared/components/admin/admin-list-header";
import { ForbiddenPage } from "@/shell/permission-gate";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { AdminShell } from "@/shell/admin-shell";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { Modal } from "@/shared/components/ui/modal";
import { canCreateErpModule, canReadErpModule, canSoftDeleteErpModule, canUpdateErpModule } from "@/infrastructure/session/erp-permissions";
import { formatNumber } from "@/shared/lib/format";
import { Tree, TreeSkeleton } from "@/features/categories/components/category-tree";
import { LEVEL_FILTER_OPTIONS, type LevelFilter, useCategoriesPage } from "@/features/categories/hooks/use-categories-page";

export default function CategoriesScreen() {
  const { user } = useAdminAuth();
  const page = useCategoriesPage();

  if (!canReadErpModule(user, "categories")) {
    return (
      <ForbiddenPage title="الأقسام" crumbs={[{ label: "الأقسام" }]} message="لا تملكين صلاحية الوصول إلى الأقسام." />
    );
  }

  const canEdit = canUpdateErpModule(user, "categories");
  const canDelete = canSoftDeleteErpModule(user, "categories");
  const reorderEnabled = canEdit && !page.filtering;

  return (
    <AdminShell
      title="الأقسام"
      crumbs={[{ label: "الأقسام" }]}
      description="تنظيم شجرة الأقسام الرئيسية والفرعية وترتيب ظهورها في المتجر."
      actions={
        <>
          {page.isDirty && canEdit ? (
            <Button variant="secondary" onClick={() => { void page.saveRootOrder(); }} disabled={page.savingOrder}>
              <Check /> حفظ ترتيب الأقسام
            </Button>
          ) : null}
          {canCreateErpModule(user, "categories") ? (
            <Button asChild variant="primary">
              <Link href="/categories/new"><Plus /> قسم جديد</Link>
            </Button>
          ) : undefined}
        </>
      }
    >
      <AdminListHeader
        searchPlaceholder="ابحثي باسم القسم…"
        searchValue={page.search}
        onSearchChange={page.setSearch}
        countLabel={page.loaded ? `${formatNumber(page.matches.length)} قسم` : "جارٍ التحميل…"}
        filters={[
          {
            key: "level",
            label: "المستوى",
            icon: Layers,
            value: page.level,
            onChange: (value) => page.setLevel(value as LevelFilter),
            options: LEVEL_FILTER_OPTIONS
          }
        ]}
      />

      <Card className="overflow-hidden">
        {!page.loaded ? (
          <TreeSkeleton />
        ) : page.roots.length === 0 ? (
          <EmptyState
            icon={<Layers />}
            title={page.filtering ? "لا توجد أقسام تطابق البحث" : "لا توجد أقسام بعد"}
            description={page.filtering ? "جرّبي كلمة أخرى أو غيّري فلتر المستوى." : "ابدئي بإنشاء قسم رئيسي، ثم أضيفي الأقسام الفرعية بداخله."}
            action={
              !page.filtering && canCreateErpModule(user, "categories") ? (
                <Button asChild variant="primary">
                  <Link href="/categories/new"><Plus /> قسم جديد</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Tree
            children={page.roots}
            depth={0}
            tree={page.tree}
            productCount={page.productCount}
            canEdit={canEdit}
            canDelete={canDelete}
            reorderEnabled={reorderEnabled}
            filtering={page.filtering}
            onDelete={page.onAskDelete}
            onMoveCategory={page.moveCategory}
            collapsed={page.collapsed}
            onToggleCollapsed={page.toggleCollapsed}
          />
        )}
      </Card>

      {page.pendingDelete?.blocked ? (
        <Modal
          open
          title="لا يمكن حذف القسم"
          onClose={() => page.setPendingDelete(null)}
          footer={<Button variant="ghost" onClick={() => page.setPendingDelete(null)}>تم</Button>}
        >
          <p>هذا القسم يحتوي على منتجات مرتبطة. انقلي المنتجات إلى قسم آخر أولًا ثم أعيدي المحاولة.</p>
        </Modal>
      ) : (
        <AdminConfirmModal
          open={page.pendingDelete != null}
          title="تأكيد الحذف"
          confirmLabel="حذف القسم"
          tone="danger"
          onClose={() => page.setPendingDelete(null)}
          onConfirm={page.doDelete}
        >
          <p>سيُنقل القسم إلى المحذوفات. يمكنك استعادته لاحقًا من قسم المحذوفات.</p>
        </AdminConfirmModal>
      )}
    </AdminShell>
  );
}
