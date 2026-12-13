"use client";

import Link from "next/link";
import { useMemo } from "react";
import { pickLang, formatPrice, formatPriceRange, getEffectiveVariantPrice, getProductBadgeState, getProductDiscountPercent, type Language, type Product } from "@capella/shared";
import { ProductIllustration } from "@/shared/components/ui/product-illustration";
import { ItemTagPill, getProductTags } from "@/shared/components/ui/item-tags";
import { Icon } from "@/shared/components/ui/icons";
import { DiscountRibbon } from "@/shared/components/ui/discount-ribbon";
import { AddToCartControl } from "@/features/cart/components/add-to-cart-control";
import { CardRating } from "@/features/reviews/components/card-rating";
import { CardImageCarousel } from "@/shared/components/ui/card-image-carousel";
import { buildCardImages } from "@/features/catalog/lib/card-images";
import { useWishlist } from "@/features/wishlist/state/wishlist-provider";
import { useAuth } from "@/features/auth/state/auth-provider";
import { useRouter } from "next/navigation";

interface Props {
  product: Product;
  lang: Language;
  dict: any;
  /** Resolved category name shown as the classification line beneath the product name. */
  categoryName?: string;
  /** Shrinks the floating badge for narrow cards — the search overlay's popular row. */
  compactTags?: boolean;
}

export function ProductCard({ product, lang, dict, categoryName, compactTags = false }: Props) {
  const router = useRouter();
  const { has, toggle } = useWishlist();
  const { user } = useAuth();
  const prices = product.variants.map((v) => getEffectiveVariantPrice(v));
  const basePrices = product.variants.map((v) => v.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const minBasePrice = Math.min(...basePrices);
  const maxBasePrice = Math.max(...basePrices);
  const { isOutOfStock } = getProductBadgeState(product);
  const leadTag = getProductTags(product, dict, { lead: true })[0];
  const discountPercent = getProductDiscountPercent(product.variants);
  const isAr = lang === "ar";
  const images = useMemo(() => buildCardImages(product, lang), [product, lang]);

  // The variant we transact on from the card: cheapest one that is in stock, falling back to the cheapest overall so the buttons still resolve a target.
  const buyVariant = useMemo(() => {
    const inStock = product.variants.filter((v) => (v.stock ?? 0) > 0);
    const pool = inStock.length ? inStock : product.variants;
    return pool.reduce((lo, v) => (getEffectiveVariantPrice(v) < getEffectiveVariantPrice(lo) ? v : lo), pool[0]);
  }, [product.variants]);

  const href = `/${lang}/products/${product.slug}`;

  const onWish = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!user) {
      router.push(`/${lang}/wishlist`);
      return;
    }
    toggle("product", product.id);
  };

  return (
    // relative: the % OFF ribbon is placed on the article, outside the picture's clipping box, so it can stick out past the edge.
    <article className="group relative">
      <div className="relative aspect-8/9 overflow-hidden rounded-t-lg bg-surface transition-all duration-200 hover:-translate-y-0.5 hover:shadow-(--shadow-2)">
        {/* The whole card is the image; everything else floats on top of it. */}
        <CardImageCarousel
          images={images}
          hoverImage={product.hoverImagePath}
          href={href}
          label={pickLang(product.name, lang)}
          lang={lang}
          renderImage={(url) => (
            <ProductIllustration
              product={{ ...product, imagePath: url }}
              lang={lang}
              className="object-contain"
            />
          )}
        />

        {/* One label in the corner: out of stock beats the % OFF ribbon (drawn on the article below), which beats new/bestseller/offer. inset-s-0 so it mirrors in RTL, matching SectionCard. */}
        {isOutOfStock ? (
          <ItemTagPill
            tag={{ kind: "outOfStock", label: dict.common.outOfStock }}
            size={compactTags ? "compact" : "default"}
            className="absolute top-0 inset-s-0 z-10 rounded-ss-lg"
          />
        ) : discountPercent > 0 ? null : leadTag ? (
          <ItemTagPill
            tag={leadTag}
            size={compactTags ? "compact" : "default"}
            className="absolute top-0 inset-s-0 z-10 rounded-ss-lg"
          />
        ) : null}

        <button
          className="absolute top-2 rounded-full inset-e-2 z-20 grid h-9 w-9 place-items-center text-ink backdrop-blur-sm transition-all duration-200 hover:scale-105 bg-surface/85 hover:bg-(--warm-soft)"
          aria-label={dict.common.addToWishlist}
          onClick={onWish}
        >
          {has("product", product.id) ? <Icon.HeartFill size={17} /> : <Icon.Heart size={17} className="stroke-[2.4]" />}
        </button>

      </div>

      {!isOutOfStock ? <DiscountRibbon percent={discountPercent} dict={dict} /> : null}

      {/* Details: image → name → category → price, stacked beneath the image. */}
      <div className="mt-3 grid gap-1 text-start">
        <Link href={href} className="block">
          <h3
            className={`m-0 leading-tight text-ink ${
              isAr
                ? "text-sm font-bold font-(family-name:--font-ar)"
                : "text-sm font-bold uppercase tracking-[0.06em]"
            }`}
          >
            {pickLang(product.name, lang)}
          </h3>
        </Link>

        {categoryName ? (
          <p
            className={`m-0 ${
              isAr ? "text-md font-(family-name:--font-ar)" : "text-md tracking-[0.04em]"
            }`}
          >
            {categoryName}
          </p>
        ) : null}

        <CardRating rating={product.rating} dict={dict} lang={lang} />

        <div className="flex flex-wrap items-baseline gap-x-2">
          <span
            className={`font-bold leading-none text-accent ${isAr ? "text-base" : "text-lg"}`}
          >
            {prices.length > 1
              ? formatPriceRange(minPrice, maxPrice, lang)
              : formatPrice(minPrice, lang)}
          </span>
          {(minBasePrice !== minPrice || maxBasePrice !== maxPrice) ? (
            <span className="text-sm text-(--ink-3) line-through">
              {basePrices.length > 1
                ? formatPriceRange(minBasePrice, maxBasePrice, lang)
                : formatPrice(minBasePrice, lang)}
            </span>
          ) : null}
        </div>
      </div>

      {!isOutOfStock && buyVariant ? (
        <div className="mt-3 flex gap-2">
          <AddToCartControl
            line={{ type: "product", productId: product.id, variantId: buyVariant.id, qty: 1 }}
            dict={dict}
            maxQty={buyVariant.stock}
          />
        </div>
      ) : null}
    </article>
  );
}
