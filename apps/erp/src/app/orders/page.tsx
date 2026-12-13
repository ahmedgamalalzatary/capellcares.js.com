"use client";

import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { AdminListHeader } from "@/shared/components/admin/admin-list-header";
import { ForbiddenPage } from "@/shell/permission-gate";
import { AdminShell } from "@/shell/admin-shell";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { OrdersTable } from "@/features/orders/components/orders-table";
import { canReadErpModule } from "@/infrastructure/session/erp-permissions";
import { formatNumber } from "@/shared/lib/format";
import { paymentStatusFilterOptions } from "@/shared/lib/payment-status";
import { SmartPagination } from "@/shared/components/admin/smart-pagination";
import { useOrdersPage } from "@/features/orders/hooks/use-orders-page";

export default function OrdersPage() {
  const page = useOrdersPage();
  const { list, server, payment, from, to, narrowed } = page;

  if (!canReadErpModule(page.user, "orders")) {
    return (
      <ForbiddenPage title="الطلبات" crumbs={[{ label: "الطلبات" }]} message="لا تملكين صلاحية الوصول إلى الطلبات." />
    );
  }

  return (
    <AdminShell
      title="الطلبات"
      crumbs={[{ label: "الطلبات" }]}
      description="كل طلبات المتجر وحالة دفعها وتفاصيلها."
      actions={
        <Button asChild variant="secondary">
          <Link href="/orders/reconciliation"><ReceiptText /> مدفوعات قيد المراجعة</Link>
        </Button>
      }
    >
      <AdminListHeader
        searchPlaceholder="ابحثي بكود الطلب، الاسم، البريد، أو الهاتف…"
        searchValue={list.searchInput}
        onSearchChange={list.setSearch}
        countLabel={server.loading ? "جارٍ التحميل…" : `${formatNumber(server.total)} طلب`}
        filters={[
          {
            key: "paymentStatus",
            label: "حالة الدفع",
            value: payment,
            onChange: (value) => list.setFilter("payment", value),
            options: paymentStatusFilterOptions
          }
        ]}
        customFilters={
          <>
            <label className="grid gap-1.5">
              <span className="text-sm font-medium text-text-2">من تاريخ</span>
              <Input aria-label="من تاريخ" type="date" value={from} onChange={(event) => list.setFilter("from", event.target.value)} />
            </label>
            <label className="grid gap-1.5">
              <span className="text-sm font-medium text-text-2">إلى تاريخ</span>
              <Input aria-label="إلى تاريخ" type="date" value={to} onChange={(event) => list.setFilter("to", event.target.value)} />
            </label>
          </>
        }
      />

      <OrdersTable
        loading={server.loading && server.items.length === 0}
        error={server.error}
        onRetry={() => { void server.reload(); }}
        orders={server.items}
        sort={list.state.sort}
        onSort={list.toggleSort}
        emptyTitle={narrowed ? "لا توجد طلبات تطابق البحث" : "لا توجد طلبات بعد"}
        emptyDescription={narrowed ? "جرّبي كلمة أخرى أو غيّري فلتر الدفع أو التاريخ." : "ستظهر الطلبات هنا بمجرد وصولها من المتجر."}
      />

      <SmartPagination {...list.paginationProps(server.total, server.loading)} />
    </AdminShell>
  );
}
