"use client";

import type { CartLine, getDict } from "@capella/shared";
import { Icon } from "@/shared/components/ui/icons";
import { useCart } from "@/features/cart/state/cart-provider";
import { useAddedFlash } from "@/shared/hooks/use-added-flash";

const STEP_CLASS =
  "grid h-6 w-6 place-items-center rounded-full text-(--ink-2) transition-colors hover:bg-(--warm-soft) hover:text-ink disabled:pointer-events-none disabled:opacity-30";

/**
 * A small add-to-bag control for a card in the AI chat: add, a brief "Added", then a compact quantity stepper read from the cart.
 * Same flow as the shop cards' AddToCartControl, sized for a chat row. `name` makes each button's label unique among several cards.
 */
export function AskCapellaAddButton({
  line,
  name,
  maxQty,
  dict
}: {
  line: CartLine;
  name: string;
  maxQty?: number;
  dict: ReturnType<typeof getDict>;
}) {
  const { lines, add, setQty, remove, keyOf } = useCart();
  const { added, flash } = useAddedFlash(1400);

  const key = keyOf(line);
  const qty = lines.find((item) => keyOf(item) === key)?.qty ?? 0;
  const atStock = maxQty != null && qty >= maxQty;

  if (added) {
    return (
      <span className="flex shrink-0 items-center gap-1 px-2 text-xs font-semibold text-accent">
        <Icon.Check size={14} />
        {dict.common.added}
      </span>
    );
  }

  if (qty > 0) {
    return (
      <div className="flex shrink-0 items-center gap-0.5 rounded-(--radius-pill) border border-(--hairline) bg-surface">
        <button type="button" aria-label={`−: ${name}`} className={STEP_CLASS} onClick={() => (qty - 1 < 1 ? remove(key) : setQty(key, qty - 1))}>
          <Icon.Minus size={12} />
        </button>
        <span className="min-w-4 text-center text-xs font-semibold tabular-nums text-ink">{qty}</span>
        <button type="button" aria-label={`+: ${name}`} className={STEP_CLASS} disabled={atStock} onClick={() => setQty(key, qty + 1)}>
          <Icon.Plus size={12} />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-label={`${dict.common.addToCart}: ${name}`}
      disabled={atStock}
      onClick={() => {
        add(line);
        flash();
      }}
      className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent text-canvas transition-colors hover:bg-accent-deep disabled:pointer-events-none disabled:opacity-50"
    >
      <Icon.Plus size={12} />
    </button>
  );
}
