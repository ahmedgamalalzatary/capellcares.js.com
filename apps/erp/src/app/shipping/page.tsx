"use client";

import { AdminListHeader } from "@/shared/components/admin/admin-list-header";
import { ForbiddenPage } from "@/shell/permission-gate";
import { AdminShell } from "@/shell/admin-shell";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { ShippingActions } from "@/features/shipping/components/shipping-actions";
import { SmartPagination } from "@/shared/components/admin/smart-pagination";
import { ShipmentsTable } from "@/features/shipping/components/shipments-table";
import { carrierStateLabels } from "@/features/shipping/lib/labels";
import { formatNumber } from "@/shared/lib/format";
import { SHIPPING_SECTIONS, useShippingPage } from "@/features/shipping/hooks/use-shipping-page";

export default function ShippingPage() {
  const page = useShippingPage();

  if (!page.hydrated) {
    return (
      <AdminShell title="الشحن" crumbs={[{ label: "الشحن" }]}>
        <Card className="overflow-hidden">
          <div className="grid gap-2 p-4">
            {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-11 rounded-control" />)}
          </div>
        </Card>
      </AdminShell>
    );
  }

  if (!page.canRead) {
    return (
      <ForbiddenPage title="الشحن" crumbs={[{ label: "الشحن" }]} message="لا تملكين صلاحية الوصول إلى الشحن." />
    );
  }

  const { canModify, selected, setSelected, refreshError, list, server, section, status, payment, from, to, narrowed, firstLoad, selectable, toggle, refresh } = page;
  const { setFilter } = list;

  return (
    <AdminShell
      title="الشحن"
      crumbs={[{ label: "الشحن" }]}
      description="متابعة شحنات بوسطة، المرتجعات، والاستبدالات."
    >
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="أقسام الشحن">
        {SHIPPING_SECTIONS.map((item) => (
          <Button
            key={item.key}
            variant={section === item.key ? "primary" : "ghost"}
            size="sm"
            role="tab"
            aria-selected={section === item.key}
            onClick={() => setFilter("section", item.key)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {server.error && server.items.length === 0 ? (
        <Card><div className="p-5 sm:p-6"><p role="alert" className="text-sm text-danger">تعذر تحميل الشحنات. حدّثي الصفحة للمحاولة مرة أخرى.</p></div></Card>
      ) : firstLoad ? (
        <Card className="overflow-hidden">
          <div className="grid gap-2 p-4" aria-hidden>
            {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-11 rounded-control" />)}
          </div>
        </Card>
      ) : (
        <>
          <AdminListHeader
            searchPlaceholder="ابحثي بكود الطلب، العميل، أو رقم التتبع…"
            searchLabel="بحث في الشحنات"
            searchValue={list.searchInput}
            onSearchChange={list.setSearch}
            countLabel={`${formatNumber(server.total)} شحنة`}
            filters={[
              {
                key: "status",
                label: "حالة الناقل",
                value: status,
                onChange: (value) => setFilter("status", value),
                options: [
                  { value: "all", label: "كل حالات الناقل" },
                  ...Object.entries(carrierStateLabels).map(([value, label]) => ({ value, label }))
                ]
              },
              {
                key: "payment",
                label: "طريقة الدفع",
                value: payment,
                onChange: (value) => setFilter("payment", value),
                options: [
                  { value: "all", label: "كل الطرق" },
                  { value: "cod", label: "دفع عند الاستلام" },
                  { value: "paymob", label: "باي موب" }
                ]
              }
            ]}
            customFilters={
              <>
                <label className="grid gap-1.5">
                  <span className="text-sm font-medium text-text-2">من تاريخ</span>
                  <Input aria-label="من تاريخ" type="date" value={from} onChange={(event) => setFilter("from", event.target.value)} />
                </label>
                <label className="grid gap-1.5">
                  <span className="text-sm font-medium text-text-2">إلى تاريخ</span>
                  <Input aria-label="إلى تاريخ" type="date" value={to} onChange={(event) => setFilter("to", event.target.value)} />
                </label>
              </>
            }
          />

          {canModify && selected.length > 0 ? (
            <ShippingActions
              orderIds={selected}
              orderCodes={Object.fromEntries(server.items.map((item) => [item.orderId, item.orderCode]))}
              onComplete={() => { void refresh(); }}
            />
          ) : null}
          {refreshError ? <AlertLine>تم إرسال الإجراء؛ تعذر تحديث القائمة. حدّثي الصفحة للتحقق من النتائج.</AlertLine> : null}

          <ShipmentsTable
            items={server.items}
            narrowed={narrowed}
            canModify={canModify}
            selected={selected}
            selectableIds={selectable}
            onToggleRow={toggle}
            onSelectAll={(checked) => setSelected(checked ? selectable.slice(0, 50) : [])}
            sort={list.state.sort}
            onSort={list.toggleSort}
          />

          <SmartPagination {...list.paginationProps(server.total, server.loading)} />
        </>
      )}
    </AdminShell>
  );
}

function AlertLine({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="mb-4 text-sm text-danger">{children}</p>;
}
