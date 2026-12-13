"use client";

import { useEffect, useState } from "react";
import { useAdminAuth } from "@/components/providers/admin-auth";
import { AdminShell } from "@/components/shell/admin-shell";
import { AttentionStrip } from "@/features/dashboard/components/attention-strip";
import { CatalogHealth } from "@/features/dashboard/components/catalog-health";
import { EndingDiscounts } from "@/features/dashboard/components/ending-discounts";
import { PromoAttentionCard } from "@/features/dashboard/components/promo-attention";
import type { PromoAttention } from "@/features/promos/lib/promo-report";
import { api } from "@/infrastructure/api/client";
import { hasErpPermission } from "@/infrastructure/session/erp-permissions";
import { NewMenu } from "@/features/dashboard/components/new-menu";
import { rangeLabels, SalesPulse } from "@/features/dashboard/components/sales-pulse";
import { StockAlerts } from "@/features/dashboard/components/stock-alerts";
import { TopSellers } from "@/features/dashboard/components/top-sellers";
import { Button } from "@/shared/components/ui/button";
import {
  catalogHealth,
  endingDiscounts,
  rangeWindow,
  slowMovers,
  stockAlerts,
  topSellers,
  type DashboardRange,
} from "@/features/dashboard/lib/metrics";
import { usePaymentSummary } from "@/features/dashboard/hooks/use-payment-summary";
import { canReadErpModule } from "@/infrastructure/session/erp-permissions";
import { useStore } from "@/infrastructure/store";

const ranges: DashboardRange[] = ["today", "7d", "30d"];

export default function DashboardPage() {
  const { user } = useAdminAuth();
  const products = useStore((s) => s.products);
  const offers = useStore((s) => s.offers);
  const collections = useStore((s) => s.collections);
  const sales = useStore((s) => s.sales);
  const salesBuckets = sales.hourly ?? sales.orders;
  const loaded = useStore((s) => s.loaded);
  const [range, setRange] = useState<DashboardRange>("7d");
  // The clock is read after mount: the server renders in its own time zone, so a greeting or a "today" window from it would not match the browser's.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const canReadProducts = canReadErpModule(user, "products");
  const canReadOrders = canReadErpModule(user, "orders");
  const canReadSales = canReadErpModule(user, "sales");
  const canReadPromos = hasErpPermission(user, "promos.read");
  const [promoAttention, setPromoAttention] = useState<PromoAttention | null>(null);
  // A failed load is shown as a failure with a retry, never as "nothing needs attention".
  const [promoFailed, setPromoFailed] = useState(false);
  const [promoAttempt, setPromoAttempt] = useState(0);
  useEffect(() => {
    if (!canReadPromos) return;
    let cancelled = false;
    setPromoFailed(false);
    api.get<PromoAttention>("/api/erp/promo-codes/attention")
      // Only well-formed lists are shown, so an unexpected answer can never break the dashboard.
      .then((next) => { if (!cancelled) setPromoAttention({
        freeOrderReviews: Array.isArray(next?.freeOrderReviews) ? next.freeOrderReviews : [],
        endingSoon: Array.isArray(next?.endingSoon) ? next.endingSoon : []
      }); })
      .catch(() => { if (!cancelled) { setPromoAttention(null); setPromoFailed(true); } });
    return () => { cancelled = true; };
  }, [canReadPromos, promoAttempt]);
  const clock = now ?? new Date(0);
  const period = rangeWindow(range, clock);
  const allTimePayments = usePaymentSummary(null, canReadOrders);
  const periodPayments = usePaymentSummary(now ? period.start : null, canReadOrders && canReadSales && now !== null);
  const ready = loaded && now !== null;
  // The pending-payments count comes from its own request, so the attention strip waits for it too.
  const attentionReady = ready && (!canReadOrders || allTimePayments !== null);
  const alerts = stockAlerts(products, salesBuckets, clock, 30);
  const periodLabel = range === "today" ? "اليوم" : `آخر ${rangeLabels[range]}`;

  const greeting = now && user
    ? `${now.getHours() < 12 ? "صباح الخير" : "مساء الخير"}، ${user.name} · ${now.toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long" })}`
    : "نظرة سريعة على المتجر.";

  return (
    <AdminShell
      title="لوحة التحكم"
      crumbs={[{ label: "نظرة عامة" }]}
      description={greeting}
      actions={(
        <>
          {canReadSales ? (
            <div className="flex gap-1 rounded-control bg-sunken p-1" role="tablist" aria-label="الفترة">
              {ranges.map((value) => (
                <Button
                  key={value}
                  variant={range === value ? "primary" : "ghost"}
                  size="sm"
                  role="tab"
                  aria-selected={range === value}
                  className="flex-1"
                  onClick={() => setRange(value)}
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
          canReadOrders={canReadOrders}
          canReadProducts={canReadProducts}
          loaded={attentionReady}
          pendingPayments={allTimePayments?.pending ?? 0}
          soldOutSizes={alerts.filter((alert) => alert.level === "out").length}
        />

        {canReadSales ? (
          <div className="grid gap-5 xl:grid-cols-2">
            <SalesPulse
              sales={salesBuckets}
              range={range}
              now={clock}
              loaded={ready}
              payments={canReadOrders ? periodPayments : null}
            />
            <TopSellers
              rows={topSellers(salesBuckets, period.start, products, 5)}
              slow={canReadProducts ? slowMovers(products, salesBuckets, clock, 30) : null}
              periodLabel={periodLabel}
              loaded={ready}
            />
          </div>
        ) : null}

        {canReadProducts ? (
          <>
            <div className="grid gap-5 xl:grid-cols-2">
              <StockAlerts alerts={alerts} loaded={ready} />
              <EndingDiscounts rows={endingDiscounts({ products, offers, collections }, clock, 7)} now={clock} loaded={ready} />
            </div>
            <CatalogHealth health={catalogHealth(products)} loaded={ready} />
          </>
        ) : null}

        {canReadPromos ? <PromoAttentionCard attention={promoAttention} loaded={promoAttention !== null} failed={promoFailed} onRetry={() => setPromoAttempt((n) => n + 1)} /> : null}
      </div>
    </AdminShell>
  );
}
