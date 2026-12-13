"use client";

import { useEffect, useState } from "react";
import { useAdminAuth } from "@/features/auth/admin-auth";
import { api } from "@/infrastructure/api/client";
import { hasErpPermission, canReadErpModule } from "@/infrastructure/session/erp-permissions";
import { useStore } from "@/infrastructure/store";
import type { PromoAttention } from "@/features/promos/lib/promo-report";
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

export const dashboardRanges: DashboardRange[] = ["today", "7d", "30d"];

export function useDashboardData() {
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

  const greeting = now && user
    ? `${now.getHours() < 12 ? "صباح الخير" : "مساء الخير"}، ${user.name} · ${now.toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long" })}`
    : "نظرة سريعة على المتجر.";

  return {
    user,
    products,
    offers,
    collections,
    sales,
    salesBuckets,
    loaded,
    range,
    setRange,
    now,
    canReadProducts,
    canReadOrders,
    canReadSales,
    canReadPromos,
    promoAttention,
    promoFailed,
    retryPromo: () => setPromoAttempt((n) => n + 1),
    clock,
    period,
    allTimePayments,
    periodPayments,
    ready,
    attentionReady,
    alerts,
    greeting,
    catalogHealth: catalogHealth(products),
    endingDiscounts: endingDiscounts({ products, offers, collections }, clock, 7),
    topSellers: topSellers(salesBuckets, period.start, products, 5),
    slowMovers: canReadProducts ? slowMovers(products, salesBuckets, clock, 30) : null
  };
}
