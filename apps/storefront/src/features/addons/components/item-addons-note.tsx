"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Dict, Language, StorefrontItemAddonDto } from "@capella/shared";
import { fetchItemAddons } from "@/infrastructure/api/client";
import { fillTemplate } from "@/features/promotions/lib/promo-code";

type Owner = { productId: number } | { offerId: number } | { collectionId: number };

/** Which live add-ons a buyer of this item gets: on a product page, those for every size plus those for the size chosen. */
export function visibleAddons(addons: StorefrontItemAddonDto[], variantId?: number | null) {
  return addons.filter((addon) => addon.triggerType !== "variant" || addon.triggerId === variantId);
}

/** "Free gift with this item": the free products buying this item adds to the order, and until when. */
export function ItemAddonsNote({ owner, variantId, lang, dict }: { owner: Owner; variantId?: number | null; lang: Language; dict: Dict }) {
  const [addons, setAddons] = useState<StorefrontItemAddonDto[]>([]);
  const ownerKey = JSON.stringify(owner);

  useEffect(() => {
    let active = true;
    fetchItemAddons(JSON.parse(ownerKey) as Owner).then((items) => { if (active) setAddons(items); }).catch(() => undefined);
    return () => { active = false; };
  }, [ownerKey]);

  const shown = visibleAddons(addons, variantId);
  if (shown.length === 0) return null;
  const date = (value: string) => new Date(value).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "long" });
  return (
    <section aria-label={dict.addons.title} className="grid gap-2 rounded-(--radius) border border-(--hairline) bg-(--warm-soft) px-4 py-3">
      <h3 className="m-0 text-sm font-semibold text-ink">🎁 {dict.addons.title}</h3>
      <ul className="m-0 grid list-none gap-1 p-0 text-sm text-(--ink-2)">
        {shown.map((addon) => {
          const name = `${lang === "ar" ? addon.nameAr : addon.nameEn}${addon.sizeLabel ? ` (${addon.sizeLabel})` : ""}`;
          return (
            <li key={addon.id}>
              <Link href={`/${lang}/products/${addon.slug}`} className="underline-offset-4 hover:underline">
                {fillTemplate(addon.qtyMode === "per_unit" ? dict.addons.perUnit : dict.addons.perOrder, { name, qty: addon.qty })}
              </Link>
              <span className="text-(--ink-3)"> · {fillTemplate(dict.addons.until, { date: date(addon.endsAt) })}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
