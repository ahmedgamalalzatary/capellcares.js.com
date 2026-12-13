import Link from "next/link";
import { formatPrice, type Language } from "@capella/shared";
import type { Dict } from "@capella/shared/i18n";
import { ProductIllustration } from "@/shared/components/ui/product-illustration";
import type { SetPlan } from "@/features/products/lib/complete-set";

interface Props {
  plan: SetPlan;
  lang: Language;
  dict: Dict;
  onToggle: (part: SetPlan["remaining"][number]) => void;
}

export function SetPicker({ plan, lang, dict, onToggle }: Props) {
  const { set, remaining, saving, separate, difference, bundled, partial } = plan;
  return (
    <section className="grid gap-4 rounded-lg border border-(--hairline) bg-surface p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 text-lg font-medium text-ink">{dict.collections.complete}</h2>
        <Link href={`/${lang}/collections/${set.slug}`} target="_blank" rel="noopener" className="shrink-0 text-sm text-(--ink-2) underline underline-offset-4 hover:text-ink">
          {dict.collections.viewSet}
        </Link>
      </div>
      <ul className="m-0 grid list-none gap-3 p-0">
        {remaining.map(part => (
          <li key={part.variantId} className="min-w-0">
            <label dir="ltr" className="flex h-full cursor-pointer items-center gap-3 rounded-(--radius) border border-(--hairline) p-3 transition-colors hover:border-warm">
              <ProductIllustration product={part.product} lang={lang} className="h-auto max-h-16 w-auto max-w-14 shrink-0 rounded-md" />
              <span dir={lang === "ar" ? "rtl" : "ltr"} className="grid min-w-0 flex-1 gap-1 text-start text-sm font-medium text-ink wrap-anywhere">
                <span>{part.qty > 1 && `${part.qty} × `}<bdi>{part.label}</bdi></span>
                <span className="text-xs text-(--ink-2)">{formatPrice(part.unit * part.qty, lang)}</span>
              </span>
              <input type="checkbox" className="size-4 shrink-0 accent-(--accent)"
                checked={part.checked}
                onChange={() => onToggle(part)}
              />
            </label>
          </li>
        ))}
      </ul>
      <div className="grid gap-1.5 border-t border-(--hairline) pt-3" aria-live="polite">
        <span className="text-sm text-(--ink-2)">
          {bundled ? dict.collections.inCart : partial ? dict.collections.selectedCost : dict.collections.setChange}
        </span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <bdi dir="ltr" className="text-xl font-semibold text-ink">{!bundled && difference > 0 ? "+" : ""}{formatPrice(difference, lang)}</bdi>
          {saving > 0 && (
            <>
              <del className="text-sm text-(--ink-3)">{formatPrice(separate, lang)}</del>
              <span className="chip chip--accent">{dict.common.save} {formatPrice(saving, lang)}</span>
            </>
          )}
        </div>
        <p className="text-xs leading-relaxed text-(--ink-3)">{dict.collections.partialPricing}</p>
      </div>
    </section>
  );
}
