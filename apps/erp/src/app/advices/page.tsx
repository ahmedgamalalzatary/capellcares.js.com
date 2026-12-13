"use client";

import Link from "next/link";
import { Check, CircleDot, Plus } from "lucide-react";
import { AdminConfirmModal } from "@/shared/components/admin/admin-confirm-modal";
import { ACTIVE_STATUS_FILTER_OPTIONS, AdminListHeader, tableSortSelect } from "@/shared/components/admin/admin-list-header";
import { ForbiddenPage } from "@/shell/permission-gate";
import { AdminShell } from "@/shell/admin-shell";
import { Button } from "@/shared/components/ui/button";
import { ADVICE_SORT_COLUMNS, AdvicesTable } from "@/features/advices/components/advices-table";
import { canCreateErpModule, canReadErpModule, canToggleErpModule, canUpdateErpModule, hasErpPermission } from "@/infrastructure/session/erp-permissions";
import { formatNumber } from "@/shared/lib/format";
import { SmartPagination } from "@/shared/components/admin/smart-pagination";
import { useAdvicesPage } from "@/features/advices/hooks/use-advices-page";

export default function AdvicesScreen() {
  const page = useAdvicesPage();
  const { user } = page;

  if (!canReadErpModule(user, "advices")) {
    return (
      <ForbiddenPage title="نصائح كابيلا" crumbs={[{ label: "نصائح كابيلا" }]} message="لا تملكين صلاحية الوصول إلى النصائح." />
    );
  }

  const canToggle = canToggleErpModule(user, "advices");
  const canEdit = canUpdateErpModule(user, "advices");
  const canDelete = hasErpPermission(user, "advices.delete");

  return (
    <AdminShell
      title="نصائح كابيلا"
      crumbs={[{ label: "نصائح كابيلا" }]}
      description="نصائح بالفيديو تظهر للعملاء في المتجر."
      actions={
        <>
          {page.reorder.isDirty && canEdit ? (
            <Button variant="secondary" onClick={() => { void page.reorder.saveOrder(); }} disabled={page.reorder.saving}>
              <Check /> حفظ ترتيب النصائح
            </Button>
          ) : null}
          {canCreateErpModule(user, "advices") ? (
            <Button asChild variant="primary">
              <Link href="/advices/new"><Plus /> نصيحة جديدة</Link>
            </Button>
          ) : undefined}
        </>
      }
    >
      <AdminListHeader
        searchPlaceholder="ابحثي باسم النصيحة…"
        searchValue={page.list.searchInput}
        onSearchChange={page.list.setSearch}
        countLabel={page.loaded ? `${formatNumber(page.filtered.length)} نصيحة` : "جارٍ التحميل…"}
        sort={tableSortSelect(ADVICE_SORT_COLUMNS, page.sort, page.list.setSort)}
        filters={[
          {
            key: "status",
            label: "الحالة",
            icon: CircleDot,
            value: page.statusFilter,
            onChange: (value) => page.list.setFilter("status", value),
            options: ACTIVE_STATUS_FILTER_OPTIONS
          }
        ]}
      />

      <AdvicesTable
        loading={!page.loaded}
        advices={page.list.pageOf(page.sortedRows)}
        sort={page.sort}
        onSort={page.list.toggleSort}
        showReorder={page.showReorder}
        canToggle={canToggle}
        canEdit={canEdit}
        canDelete={canDelete}
        onMove={(id, direction) => page.reorder.moveItem(id, direction)}
        onToggle={page.setPendingToggle}
        onDelete={page.setPendingDelete}
        emptyTitle={page.advices.length === 0 ? "لا توجد نصائح بعد" : "لا توجد نصائح تطابق البحث"}
        emptyDescription={page.advices.length === 0 ? "ابدئي بإضافة أول نصيحة للعملاء." : "جرّبي كلمة أخرى أو غيّري فلتر الحالة."}
      />

      <SmartPagination {...page.list.paginationProps(page.sortedRows.length, !page.loaded)} />

      <AdminConfirmModal
        open={page.pendingToggle != null}
        title={page.pendingToggle?.status === "active" ? "تأكيد الإيقاف" : "تأكيد التفعيل"}
        onClose={page.closeToggleModal}
        confirmLabel={page.isToggling ? "جارٍ التحديث…" : "تأكيد"}
        disableCancel={page.isToggling}
        disableConfirm={page.isToggling}
        onConfirm={page.confirmToggle}
      >
        <p>
          {page.pendingToggle?.status === "active"
            ? "سيتم إيقاف هذه النصيحة ولن تظهر في المتجر. هل تريدين المتابعة؟"
            : "سيتم تفعيل هذه النصيحة لتظهر في المتجر. هل تريدين المتابعة؟"}
        </p>
        {page.toggleError ? <p role="alert" className="mt-3 text-sm font-medium text-danger">{page.toggleError}</p> : null}
      </AdminConfirmModal>

      <AdminConfirmModal
        open={page.pendingDelete != null}
        title="تأكيد الحذف"
        onClose={() => page.setPendingDelete(null)}
        confirmLabel="حذف النصيحة"
        tone="danger"
        onConfirm={page.confirmDelete}
      >
        <p>سيتم حذف هذه النصيحة نهائيًا. هل تريدين المتابعة؟</p>
      </AdminConfirmModal>
    </AdminShell>
  );
}
