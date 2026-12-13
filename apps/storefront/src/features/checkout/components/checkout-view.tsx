"use client";

import Link from "next/link";
import { Icon } from "@/shared/components/ui/icons";
import { CheckoutForm } from "@/features/checkout/components/checkout-form";
import { CheckoutSummary } from "@/features/checkout/components/checkout-summary";
import { useCheckout } from "@/features/checkout/hooks/use-checkout";
import { formatPrice } from "@capella/shared";
import { fillTemplate } from "@/features/promotions/lib/promo-code";
import type { CheckoutViewProps } from "@/features/checkout/types/checkout-view.types";

export function CheckoutView({ lang, dict }: CheckoutViewProps) {
  const { form, errors, placing, paymobMethods, orderId, placedPromo, resolved, subtotal, totalAmount, shipping, promo, setField, placeOrder } = useCheckout({ lang, dict });

  if (orderId) {
    return (
      <div className="mx-auto my-8 grid max-w-130 place-items-center gap-4 rounded-lg border border-(--hairline) bg-surface px-5 py-10 text-center shadow-(--shadow-1) sm:my-12 sm:px-8 sm:py-14">
        <div className="grid h-20 w-20 place-items-center bg-(--success) text-canvas">
          <Icon.Check size={36} />
        </div>
        <h2 className={`m-0 leading-[1.1] ${lang === "ar"
          ? "text-3xl font-bold font-(family-name:--font-ar) text-ink"
          : "text-3xl font-(--font-display) text-ink"}`}>
          {dict.common.orderPlaced}
        </h2>
        <p className="max-w-[40ch] text-sm leading-[1.7] text-(--ink-2)">{dict.common.orderPlacedDesc}</p>
        <div className="mt-2 grid gap-1">
          <span className="eyebrow text-(--ink-3)!">{dict.orders.orderCode}</span>
          <div className={`rounded-(--radius) bg-(--warm-soft) px-7 py-3 tracking-[0.08em] text-ink ${lang === "ar"
            ? "text-2xl font-bold font-(family-name:--font-ar)"
            : "text-3xl font-(--font-display)"}`}>
            {orderId}
          </div>
        </div>
        {placedPromo && placedPromo.discount > 0 ? (
          <p className="m-0 text-sm text-(--success)">
            {fillTemplate(dict.promo.placedSaving, { code: placedPromo.code, amount: formatPrice(placedPromo.discount, lang) })}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/${lang}/orders`} className="btn btn--ghost">
            {dict.orders.viewOrders}
          </Link>
          <Link prefetch={false} href={`/${lang}/products`} className="btn btn--primary">
            {dict.cart.keepShopping}
          </Link>
        </div>
      </div>
    );
  }

  if (resolved.length === 0) {
    return (
      <div className="mx-auto my-16 grid max-w-105 place-items-center gap-3 rounded-lg border border-(--hairline) bg-surface px-8 py-14 text-center">
        <p className="text-base text-(--ink-2)">{dict.cart.empty}</p>
        <Link prefetch={false} href={`/${lang}/products`} className="btn btn--primary">
          {dict.cart.keepShopping}
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-6 pb-8 sm:gap-9 sm:pb-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <CheckoutForm
        lang={lang}
        dict={dict}
        form={form}
        errors={errors}
        placing={placing}
        paymobMethods={totalAmount === 0 && shipping.enabled === false ? [] : paymobMethods}
        shipping={shipping}
        setField={setField}
        placeOrder={placeOrder}
      />
      <CheckoutSummary lang={lang} dict={dict} resolved={resolved} subtotal={subtotal} promo={promo}
        shippingAmountCents={shipping.enabled === false ? 0 : shipping.quote?.shippingAmountCents ?? null}
        carrierShippingAmountCents={shipping.quote?.carrierShippingAmountCents ?? null} />
    </div>
  );
}
