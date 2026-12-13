"use client";

import Link from "next/link";
import { formatPrice, getDict, getEffectiveVariantPrice, pickLang, type Language, type Product } from "@capella/shared";
import { ProductIllustration } from "@/shared/components/ui/product-illustration";
import { buildCategoryHref } from "@/shared/lib/category-links";
import type { AskCapellaResults } from "@/features/ask-capella/types/ask-capella.types";
import { AskCapellaAddButton } from "@/features/ask-capella/components/ask-capella-add-button";

/** The size a card adds to the bag: the cheapest one in stock (as on the shop cards), or none when every size is sold out. */
function buyableVariant(product: Product) {
  const inStock = (product.variants ?? []).filter((variant) => (variant.stock ?? 0) > 0);
  if (inStock.length === 0) return null;
  return inStock.reduce((low, variant) => (getEffectiveVariantPrice(variant) < getEffectiveVariantPrice(low) ? variant : low), inStock[0]!);
}

export function AskCapellaReplyContent({
  results,
  query,
  lang,
  dict,
  error = false,
  errorMessage,
  onClose
}: {
  results: AskCapellaResults;
  query: string;
  lang: Language;
  dict: ReturnType<typeof getDict>;
  error?: boolean;
  errorMessage?: string;
  onClose: () => void;
}) {
  if (error) {
    return (
      <div className="text-sm leading-[1.65]">
        <p className="text-(--ink-2)">{errorMessage ?? dict.ask.noResults.replace("{query}", query)}</p>
      </div>
    );
  }

  if (!hasAskCapellaResults(results)) {
    return (
      <div className="text-sm leading-[1.65]">
        <p className="text-(--ink-2)">
          {dict.ask.noResults.replace("{query}", query)}
        </p>
        <Link
          href={`/${lang}/products`}
          onClick={onClose}
          className="mt-2 inline-block font-(--font-display) text-sm text-accent underline-offset-4 hover:underline"
        >
          {dict.ask.browseAll}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-(--ink-2) leading-[1.6]">
        {dict.ask.found}
      </p>
      <AskCapellaResultSections results={results} lang={lang} dict={dict} onClose={onClose} />
    </div>
  );
}

export function hasAskCapellaResults(results: AskCapellaResults) {
  return (
    results.products.length > 0 ||
    results.categories.length > 0 ||
    results.offers.length > 0 ||
    results.collections.length > 0
  );
}

/** The result lists (products, categories, offers, sets) under a reply; shared by the Search and Ask AI tabs. `withAddToCart` puts an add-to-bag button on each buyable row (Ask AI only). */
export function AskCapellaResultSections({
  results,
  lang,
  dict,
  onClose,
  withAddToCart = false
}: {
  results: AskCapellaResults;
  lang: Language;
  dict: ReturnType<typeof getDict>;
  onClose: () => void;
  withAddToCart?: boolean;
}) {
  return (
    <>
      {results.products.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-(--ink-3)">{dict.ask.sections.products}</p>
          {results.products.map((product) => {
            const variant = withAddToCart ? buyableVariant(product) : null;
            // With an add button, the row shows the price (and size, when there are several) of the size the button adds.
            const shown = variant ?? product.variants?.[0];
            const showSize = variant != null && (product.variants?.length ?? 0) > 1;
            return (
              <div key={product.id} className="flex items-center gap-1">
                <Link
                  href={`/${lang}/products/${product.slug}`}
                  onClick={onClose}
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-(--radius) p-1.5 transition-colors hover:bg-(--warm-soft)"
                >
                  {/* The real picture, with the illustration standing in when a
                      product has none — same treatment as the search overlay. */}
                  <div className="h-9 w-9 shrink-0 overflow-hidden rounded-(--radius) border border-(--hairline) bg-surface">
                    <ProductIllustration product={product} lang={lang} className="h-full w-full object-contain" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{pickLang(product.name, lang)}</p>
                    {shown != null && (
                      <p className="text-xs text-(--ink-3)">
                        {formatPrice(getEffectiveVariantPrice(shown), lang)}
                        {showSize ? ` · ${shown.size}` : ""}
                      </p>
                    )}
                  </div>
                </Link>
                {variant && (
                  <AskCapellaAddButton
                    line={{ type: "product", productId: product.id, variantId: variant.id, qty: 1 }}
                    name={pickLang(product.name, lang)}
                    maxQty={variant.stock}
                    dict={dict}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {results.categories.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-(--ink-3)">{dict.ask.sections.categories}</p>
          <div className="flex flex-wrap gap-1.5">
            {results.categories.map((category) => (
              <Link
                key={category.id}
                href={buildCategoryHref(lang, category)}
                onClick={onClose}
                className="rounded-(--radius-pill) border border-(--hairline) bg-canvas px-3 py-1 text-xs text-(--ink-2) transition-colors hover:border-warm hover:bg-(--warm-soft)"
              >
                {pickLang(category.name, lang)}
              </Link>
            ))}
          </div>
        </div>
      )}

      {results.offers.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-(--ink-3)">{dict.ask.sections.offers}</p>
          {results.offers.map((offer) => {
            const savings = offer.originalTotal - offer.price;
            return (
              <div key={offer.id} className="flex items-center gap-1">
                <Link
                  href={`/${lang}/offers/${offer.slug}`}
                  onClick={onClose}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-(--radius) p-1.5 transition-colors hover:bg-(--warm-soft)"
                >
                  <span className="truncate text-ink">{pickLang(offer.name, lang)}</span>
                  {savings > 0 && (
                    <span className="chip chip--accent shrink-0 text-xs">
                      {dict.offers.save.replace("{amount}", formatPrice(savings, lang))}
                    </span>
                  )}
                </Link>
                {withAddToCart && offer.stock > 0 && (
                  <AskCapellaAddButton line={{ type: "offer", offerId: offer.id, qty: 1 }} name={pickLang(offer.name, lang)} maxQty={offer.stock} dict={dict} />
                )}
              </div>
            );
          })}
        </div>
      )}

      {results.collections.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-(--ink-3)">{dict.ask.sections.collections}</p>
          {results.collections.map((collection) => {
            const savings = collection.originalTotal - collection.price;
            return (
              <div key={collection.id} className="flex items-center gap-1">
                <Link
                  href={`/${lang}/collections/${collection.slug}`}
                  onClick={onClose}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-(--radius) p-1.5 transition-colors hover:bg-(--warm-soft)"
                >
                  <span className="truncate text-ink">{pickLang(collection.name, lang)}</span>
                  {savings > 0 && (
                    <span className="chip chip--accent shrink-0 text-xs">
                      {dict.offers.save.replace("{amount}", formatPrice(savings, lang))}
                    </span>
                  )}
                </Link>
                {withAddToCart && collection.stock > 0 && (
                  <AskCapellaAddButton
                    line={{ type: "collection", collectionId: collection.id, qty: 1 }}
                    name={pickLang(collection.name, lang)}
                    maxQty={collection.stock}
                    dict={dict}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
