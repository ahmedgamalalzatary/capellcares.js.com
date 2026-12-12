import { getEffectiveVariantPrice, pickLang, type CartLine, type Collection, type Language, type Product } from "@capella/shared";
import { mergeCartLines } from "@/lib/cart";

export function buildSetOptions(products: Product[], collections: Collection[], lang: Language) {
  const catalog = new Map(products.flatMap(product => product.variants.map(variant =>
    [variant.id, { product, variant }] as const
  )));
  const options = [];
  for (const collection of collections) {
    const { id, slug, price, items } = collection;
    if (collection.deletedAt || collection.status !== "active" || collection.visibility !== "visible" || !(collection.stock > 0)) continue;
    if (items.reduce((count, item) => count + item.qty, 0) < 2) continue;

    const parts = [];
    for (const { variantId, qty } of items) {
      const entry = catalog.get(variantId);
      if (!entry || entry.variant.stock < qty) break;
      const unit = getEffectiveVariantPrice(entry.variant);
      const label = [pickLang(entry.product.name, lang), entry.variant.size].filter(Boolean).join(" ");
      parts.push({ variantId, qty, unit, label, product: entry.product });
    }
    if (parts.length === items.length) {
      options.push({ id, slug, price, parts });
    }
  }
  return options;
}

export type SetOption = ReturnType<typeof buildSetOptions>[number];
export type SetPlan = NonNullable<ReturnType<typeof planSet>>;

export function priceSelection(lines: CartLine[], plan: SetPlan, selected: number[]) {
  const parts = plan.remaining.filter(part => selected.includes(part.variantId));
  if (parts.length === plan.remaining.length) {
    return { complete: true, difference: plan.difference, next: plan.next };
  }

  const additions = parts.map(part => ({
    type: "product" as const, productId: part.product.id, variantId: part.variantId, qty: part.qty
  }));
  const cents = parts.reduce((sum, part) => sum + Math.round(part.unit * 100) * part.qty, 0);
  return { complete: false, difference: cents / 100, next: mergeCartLines(additions, lines) };
}

/** The displayed price change and the cart update must use exactly the same quantities. */
export function planSet(lines: CartLine[], options: SetOption[]) {
  const quantities = new Map(lines.flatMap(line => line.type === "product" ? [[line.variantId, line.qty] as const] : []));
  const set = options.find(option => option.parts.some(part => quantities.has(part.variantId))
    && option.parts.some(part => (quantities.get(part.variantId) ?? 0) < part.qty)
    && !lines.some(line => line.type === "collection" && line.collectionId === option.id));
  if (!set) return null;

  const remaining = set.parts.flatMap(part => {
    const qty = part.qty - (quantities.get(part.variantId) ?? 0);
    return qty > 0 ? [{ ...part, qty }] : [];
  });
  const separateCents = remaining.reduce((sum, part) => sum + Math.round(part.unit * 100) * part.qty, 0);
  let differenceCents = Math.round(set.price * 100);
  const next: CartLine[] = [];
  for (const line of lines) {
    const part = line.type === "product" && set.parts.find(item => item.variantId === line.variantId);
    if (!part) {
      next.push(line);
      continue;
    }
    const used = Math.min(line.qty, part.qty);
    differenceCents -= Math.round(part.unit * 100) * used;
    if (line.qty > used) next.push({ ...line, qty: line.qty - used });
  }
  next.push({ type: "collection", collectionId: set.id, qty: 1 });
  return {
    slug: set.slug, remaining, next,
    separate: separateCents / 100,
    difference: differenceCents / 100,
    saving: (separateCents - differenceCents) / 100
  };
}
