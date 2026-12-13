"use client";

import { AdminShell } from "@/shell/admin-shell";
import { AttentionStrip } from "@/features/dashboard/components/attention-strip";
import { CatalogHealth } from "@/features/dashboard/components/catalog-health";
import { EndingDiscounts } from "@/features/dashboard/components/ending-discounts";
import { PromoAttentionCard } from "@/features/dashboard/components/promo-attention";
import { NewMenu } from "@/features/dashboard/components/new-menu";
import { rangeLabels, SalesPulse } from "@/features/dashboard/components/sales-pulse";
import { StockAlerts } from "@/features/dashboard/components/stock-alerts";
import { TopSellers } from "@/features/dashboard/components/top-sellers";
import { Button } from "@/shared/components/ui/button";
import { dashboardRanges, useDashboardData } from "@/features/dashboard/hooks/use-dashboard-data";

export default function DashboardPage() {
  const dashboard = useDashboardData();
  const periodLabel = dashboard.range === "today" ? "اليوم" : `آخر ${rangeLabels[dashboard.range]}`;

  return (
    <AdminShell
      title="لوحة التحكم"
      crumbs={[{ label: "نظرة عامة" }]}
      description={dashboard.greeting}
      actions={(
        <>
          {dashboard.canReadSales ? (
            <div className="flex gap-1 rounded-control bg-sunken p-1" role="tablist" aria-label="الفترة">
              {dashboardRanges.map((value) => (
                <Button
                  key={value}
                  variant={dashboard.range === value ? "primary" : "ghost"}
                  size="sm"
                  role="tab"
                  aria-selected={dashboard.range === value}
                  className="flex-1"
                  onClick={() => dashboard.setRange(value)}
                >
                  {rangeLabels[value]}
                </Button>
              ))}
            </div>
          ) : null}
          <NewMenu />
        </>
      )}
    >
      <div className="grid gap-5">
        <AttentionStrip
          canReadOrders={dashboard.canReadOrders}
          canReadProducts={dashboard.canReadProducts}
          loaded={dashboard.attentionReady}
          pendingPayments={dashboard.allTimePayments?.pending ?? 0}
          soldOutSizes={dashboard.alerts.filter((alert) => alert.level === "out").length}
        />

        {dashboard.canReadSales ? (
          <div className="grid gap-5 xl:grid-cols-2">
            <SalesPulse
              sales={dashboard.salesBuckets}
              range={dashboard.range}
              now={dashboard.clock}
              loaded={dashboard.ready}
              payments={dashboard.canReadOrders ? dashboard.periodPayments : null}
            />
            <TopSellers
              rows={dashboard.topSellers}
              slow={dashboard.slowMovers}
              periodLabel={periodLabel}
              loaded={dashboard.ready}
            />
          </div>
        ) : null}

        {dashboard.canReadProducts ? (
          <>
            <div className="grid gap-5 xl:grid-cols-2">
              <StockAlerts alerts={dashboard.alerts} loaded={dashboard.ready} />
              <EndingDiscounts rows={dashboard.endingDiscounts} now={dashboard.clock} loaded={dashboard.ready} />
            </div>
            <CatalogHealth health={dashboard.catalogHealth} loaded={dashboard.ready} />
          </>
        ) : null}

        {dashboard.canReadPromos ? (
          <PromoAttentionCard
            attention={dashboard.promoAttention}
            loaded={dashboard.promoAttention !== null}
            failed={dashboard.promoFailed}
            onRetry={dashboard.retryPromo}
          />
        ) : null}
      </div>
    </AdminShell>
  );
}
