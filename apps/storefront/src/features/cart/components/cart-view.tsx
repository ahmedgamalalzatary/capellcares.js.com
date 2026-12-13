"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCart } from "@/features/cart/state/cart-provider";
import { pickLang, formatPrice, getEffectiveVariantPrice, type Category, type Language, type Product, type Offer, type Collection } from "@capella/shared";
import { fetchCategories, fetchCollections, fetchOffers, fetchProducts } from "@/infrastructure/api/client";
import { cartLineSizeLabel } from "@/features/cart/lib/cart-line-size";
import { ProductIllustration } from "@/shared/components/ui/product-illustration";
import { OfferIllustration } from "@/shared/components/ui/offer-illustration";
import { CollectionIllustration } from "@/shared/components/ui/collection-illustration";
import { Icon } from "@/shared/components/ui/icons";
import { PromoCodeBox } from "@/features/promotions/components/promo-code-box";
import { useCartPromo } from "@/features/promotions/hooks/use-cart-promo";
import { PromoSavingsRows } from "@/features/promotions/components/promo-savings-rows";

interface Resolved {
  key: string;
  title: string;
  meta: string;
  /** Localized category name when the line's category resolves. */
  category?: string;
  unitPrice: number;
  /** Position of the line in the cart, matching the server's priced items. */
  index: number;
  qty: number;
  slug: string;
  type: "product" | "offer" | "collection";
  /** Wishlist target for the card's "save for later" action. */
  entityId: number;
  illustration: React.ReactNode;
}

export function CartView({ lang, dict }: { lang: Language; dict: any }) {
  const { lines, setQty, remove, keyOf } = useCart();
  const cartPromo = useCartPromo(lang, lines);
  const [products, setProducts] = useState<Product[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  // Track whether the catalog fetch has resolved successfully. The cart's source of truth is `lines`; the fetch only enriches each line with name/price/image.
  // Until it lands — or if it fails — an unresolved cart must NOT be treated as empty, otherwise a slow/flaky fetch renders "empty cart" over a real cart (the intermittent empty-cart bug seen on some Safari/WebKit runs).
  const [catalogLoaded, setCatalogLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchProducts(), fetchOffers(), fetchCollections()])
      .then(([p, o, c]) => {
        if (cancelled) return;
        setProducts(p);
        setOffers(o);
        setCollections(c);
        setCatalogLoaded(true);
      })
      .catch(() => { });
    // Categories are decorative (a label on the line), so they load on their own and a failure here must never hold back — or blank — the cart itself.
    fetchCategories()
      .then((cats) => {
        if (cancelled) return;
        setCategories(cats);
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, []);

  const resolved: Resolved[] = useMemo(() => {
    return lines
      .map((l, index) => {
        const key = keyOf(l);
        if (l.type === "product") {
          const p = products.find((p) => p.id === l.productId);
          const v = p?.variants.find((v) => v.id === l.variantId);
          if (!p || !v) return null;
          const category = categories.find((c) => c.id === p.categoryId);
          const size = cartLineSizeLabel(l, { products, offers, collections });
          return {
            key,
            type: "product" as const,
            title: pickLang(p.name, lang),
            meta: size ? `${dict.common.size}: ${size}` : "",
            category: category ? pickLang(category.name, lang) : undefined,
            unitPrice: getEffectiveVariantPrice(v),
            qty: l.qty,
            index,
            slug: `/${lang}/products/${p.slug}`,
            entityId: p.id,
            illustration: <ProductIllustration product={p} lang={lang} className="h-full w-full object-cover" />
          };
        }

        if (l.type === "offer") {
          const o = offers.find((o) => o.id === l.offerId);
          if (!o) return null;
          const category = o.categoryId != null ? categories.find((c) => c.id === o.categoryId) : undefined;
          const size = cartLineSizeLabel(l, { products, offers, collections });
          return {
            key,
            type: "offer" as const,
            title: pickLang(o.name, lang),
            meta: size ? `${dict.common.size}: ${size}` : dict.offers.badge,
            category: category ? pickLang(category.name, lang) : undefined,
            unitPrice: o.price,
            qty: l.qty,
            index,
            slug: `/${lang}/offers/${o.slug}`,
            entityId: o.id,
            illustration: <OfferIllustration offer={o} lang={lang} className="h-full w-full object-cover" />
          };
        }

        const collection = collections.find((item) => item.id === l.collectionId);
        if (!collection) return null;
        const category = categories.find((c) => c.id === collection.categoryId);
        const size = cartLineSizeLabel(l, { products, offers, collections });
        return {
          key,
          type: "collection" as const,
          title: pickLang(collection.name, lang),
          meta: size ? `${dict.common.size}: ${size}` : dict.itemType.collection,
          category: category ? pickLang(category.name, lang) : undefined,
          unitPrice: collection.price,
          qty: l.qty,
          index,
          slug: `/${lang}/collections/${collection.slug}`,
          entityId: collection.id,
          illustration: (
            <CollectionIllustration collection={collection} lang={lang} className="h-full w-full object-cover" />
          )
        };
      })
      .filter(Boolean) as Resolved[];
  }, [lines, lang, dict, keyOf, products, offers, collections, categories]);

  const subtotal = resolved.reduce((acc, r) => acc + r.unitPrice * r.qty, 0);
  const totalUnits = resolved.reduce((acc, r) => acc + r.qty, 0);
  // With a promo code applied, the server's total is the one the customer will pay (spec section 5.1).
  const appliedPromo = cartPromo.applied?.promo?.status === "applied" ? cartPromo.applied.promo : null;
  const productsTotal = cartPromo.applied ? cartPromo.applied.productsTotal : subtotal;
  // What each line costs with the code, from the server (absent without a code).
  const paidTotal = (index: number) => cartPromo.applied?.items.find((line) => line.index === index)?.lineTotal;

  // The cart has lines but the catalog hasn't resolved yet (or the resolve fetch failed): show a loading state, never the "empty" screen — collapsing this into the empty case is what let a slow/failed fetch blank a real cart.
  if (resolved.length === 0 && lines.length > 0 && !catalogLoaded) {
    return (
      <div className="mx-auto my-10 grid max-w-115 place-items-center gap-4 px-6 py-12 text-center sm:my-16">
        <div className="grid h-16 w-16 animate-pulse place-items-center rounded-full bg-(--warm-soft) text-ink">
          <Icon.Cart size={26} />
        </div>
        <p className="text-sm text-(--ink-2)">{dict.common?.loading ?? "…"}</p>
      </div>
    );
  }

  if (resolved.length === 0) {
    return (
      <div className="mx-auto my-10 grid max-w-115 place-items-center gap-4 rounded-lg border border-(--hairline) bg-surface px-6 py-12 text-center sm:my-16 sm:px-8 sm:py-16">
        <div className="grid h-16 w-16 place-items-center bg-(--warm-soft) text-ink">
          <Icon.Cart size={26} />
        </div>
        <h1 className={`m-0 leading-[1.1] ${lang === "ar"
          ? "text-3xl font-bold font-(family-name:--font-ar) text-ink"
          : "text-3xl font-(--font-display) text-ink"}`}>
          {dict.cart.empty}
        </h1>
        <p className="max-w-[34ch] text-sm leading-[1.7] text-(--ink-2)">
          {dict.cart.emptyTagline}
        </p>
        <Link prefetch={false} href={`/${lang}/products`} className="btn btn--primary btn--lg mt-2">
          {dict.cart.keepShopping}
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-6 pb-8 sm:gap-9 sm:pb-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid gap-3 self-start">
        <div className="flex items-baseline justify-between border-b border-(--hairline) pb-2">
          <span className="eyebrow text-(--ink-3)!">{dict.cart.item}</span>
          <span className="text-sm text-(--ink-3)">
            {totalUnits === 1
              ? dict.cart.itemsCountOne
              : (dict.cart.itemsCount ?? "{count}").replace("{count}", String(totalUnits))}
          </span>
        </div>

        <ul className="grid list-none gap-3 p-0 m-0">
          {resolved.map((r) => {
            return (
              <li
                key={r.key}
                className="overflow-hidden rounded-(--radius) border border-(--hairline) bg-surface transition-colors hover:border-warm"
              >
                {/* Body: media + details + line total */}
                <div className="grid grid-cols-[80px_minmax(0,1fr)] gap-3 p-3 sm:grid-cols-[104px_minmax(0,1fr)] sm:gap-5 sm:p-4">
                  <Link
                    href={r.slug}
                    className="aspect-square w-20 self-start overflow-hidden rounded-md bg-(--warm-soft) sm:w-26"
                  >
                    {r.illustration}
                  </Link>

                  <div className="flex min-w-0 items-start gap-3">
                    <div className="min-w-0">
                      <div className="eyebrow text-(--ink-3)!">{dict.itemType[r.type]}</div>
                      <Link href={r.slug} className="mt-1 block truncate font-medium text-ink hover:text-accent">
                        {r.title}
                      </Link>
                      {r.category ? (
                        <div className="mt-1 truncate text-sm text-(--ink-3)">{r.category}</div>
                      ) : null}
                      {r.meta ? (
                        <div className="mt-1 truncate text-sm text-(--ink-3)">{r.meta}</div>
                      ) : null}
                      <div className="mt-2 text-sm text-(--ink-2)">
                        {formatPrice(r.unitPrice, lang)}
                        {r.qty > 1 ? <span className="text-(--ink-3)"> {dict.cart.each}</span> : null}
                      </div>
                    </div>

                    <div className="ms-auto shrink-0 text-end">
                      {paidTotal(r.index) !== undefined && Math.abs(paidTotal(r.index)! - r.unitPrice * r.qty) >= 0.005 ? (
                        <del className="block text-sm text-(--ink-3)">{formatPrice(r.unitPrice * r.qty, lang)}</del>
                      ) : null}
                      <div className="text-base font-semibold text-ink sm:text-lg">
                        {formatPrice(paidTotal(r.index) ?? r.unitPrice * r.qty, lang)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer strip: quantity on one side, item actions on the other */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-(--hairline) bg-[color-mix(in_oklch,var(--warm-soft)_45%,transparent)] px-3 py-2 sm:px-4">
                  <div className="inline-grid grid-cols-[32px_40px_32px] items-center rounded-full border border-(--hairline) bg-surface">
                    <button
                      className="grid h-8 place-items-center rounded-full border-0 bg-transparent"
                      onClick={() => setQty(r.key, r.qty - 1)}
                      aria-label="−"
                    >
                      <Icon.Minus />
                    </button>
                    <span className="text-center text-sm font-semibold">{r.qty}</span>
                    <button
                      className="grid h-8 place-items-center rounded-full border-0 bg-transparent"
                      onClick={() => setQty(r.key, r.qty + 1)}
                      aria-label="+"
                    >
                      <Icon.Plus />
                    </button>
                  </div>

                  <button
                    className="ms-auto inline-flex items-center gap-1.5 rounded-(--radius) border-0 bg-transparent px-1 py-1 text-sm text-(--ink-3) transition-colors hover:text-(--error)"
                    onClick={() => remove(r.key)}
                    aria-label={dict.cart.remove}
                  >
                    <span>{dict.cart.remove}</span>
                    <Icon.Trash size={16} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <aside className="self-start rounded-(--radius) border border-(--hairline) bg-surface p-5 sm:p-6 lg:sticky lg:top-35">
        <span className="eyebrow text-(--ink-3)!">{dict.cart.summaryEyebrow}</span>
        <div className={`mt-1 ${lang === "ar"
          ? "text-2xl font-bold font-(family-name:--font-ar) text-ink"
          : "text-2xl font-(--font-display) text-ink"}`}>
          {dict.cart.summaryTitle}
        </div>
        <div className="my-5 h-px bg-(--hairline)" />
        <PromoSavingsRows lang={lang} dict={dict} subtotal={subtotal} productsTotal={productsTotal} applied={appliedPromo}
          rowClassName="flex items-center justify-between py-1.5 text-sm" addons={cartPromo.addons} />
        <div className="flex items-center justify-between py-1.5 text-sm">
          <span className="text-(--ink-2)">{dict.common.shipping}</span>
          {appliedPromo?.freeShipping
            ? <span className="text-sm text-(--success)">{dict.promo.freeDeliveryWithCode}</span>
            : <span className="text-sm text-(--ink-3)">{dict.common.calculatedAtCheckout}</span>}
        </div>
        <div className="mt-4 flex items-center justify-between rounded-(--radius) px-3 py-3">
          <span className="text-2xl text-ink">{dict.common.total}</span>
          <span className={`text-accent leading-none ${lang === "ar"
            ? "text-2xl font-bold font-(family-name:--font-ar)"
            : "text-2xl font-(--font-display)"}`}>
            {formatPrice(productsTotal, lang)}
          </span>
        </div>
        <div className="mt-4">
          <PromoCodeBox lang={lang} dict={dict} signedIn={cartPromo.signedIn} loginHref={cartPromo.loginHref} savedCode={cartPromo.savedCode}
            promo={cartPromo.priced?.promo ?? null} preview={cartPromo.preview} onSave={cartPromo.saveCode}
            confirmation={cartPromo.confirmation} onConfirm={cartPromo.confirm} onDecline={cartPromo.decline} addons={cartPromo.addons?.applied ?? []} />
        </div>
        <Link href={`/${lang}/checkout`} className="btn btn--primary btn--block btn--lg mt-5">
          {dict.cart.proceed}
        </Link>
        <Link prefetch={false} href={`/${lang}/products`} className="btn btn--ghost btn--block mt-2">
          {dict.cart.keepShopping}
        </Link>
        <div className="mt-5 flex items-center gap-2 text-xs text-(--ink-3)">
          <Icon.Check size={14} />
          <span>{dict.cart.codNote}</span>
        </div>
      </aside>
    </div>
  );
}
