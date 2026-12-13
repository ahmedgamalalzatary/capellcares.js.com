import { getEffectiveVariantPrice, pickLang, type CartLine, type Collection, type Language, type Product } from "@capella/shared";
import { mergeCartLines } from "@/features/cart/lib/cart";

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
      parts.push({ variantId, qty, unit, label, product: { id: entry.product.id, slug: entry.product.slug, name: entry.product.name, imagePath: entry.product.imagePath } });
    }
    if (parts.length === items.length) {
      options.push({ id, slug, price, parts });
    }
  }
  return options;
}

export type SetOption = ReturnType<typeof buildSetOptions>[number];

type Part = SetOption["parts"][number];

function productLine(part: Part) {
  return { type: "product" as const, productId: part.product.id, variantId: part.variantId, qty: part.qty };
}

function quantity(lines: CartLine[], variantId: number) {
  return lines.find(line => line.type === "product" && line.variantId === variantId)?.qty ?? 0;
}

// Only convert units that actually exist in the cart, never the product being previewed.
export function completeSet(lines: CartLine[], set: SetOption): CartLine[] {
  if (set.parts.some(part => quantity(lines, part.variantId) < part.qty)) return lines;
  const next: CartLine[] = [];
  for (const line of lines) {
    const part = line.type === "product" && set.parts.find(item => item.variantId === line.variantId);
    if (!part) next.push(line);
    else if (line.qty > part.qty) next.push({ ...line, qty: line.qty - part.qty });
  }
  return [...next, { type: "collection", collectionId: set.id, qty: 1 }];
}

export function planSet(lines: CartLine[], options: SetOption[], variantId: number, selected: Record<number, number>) {
  const set = options.find(option => option.parts.some(part => part.variantId === variantId)
    && (!lines.some(line => line.type === "collection" && line.collectionId === option.id)
      || option.parts.some(part => selected[part.variantId])));
  if (!set) return null;
  const bundle = lines.find(line => line.type === "collection" && line.collectionId === set.id);
  // Expand a set formed by this picker so unchecking a product restores the other items.
  const individual = bundle
    ? mergeCartLines(set.parts.map(productLine), lines.filter(line => line !== bundle))
    : lines;
  const remaining = set.parts.flatMap(part => {
    if (part.variantId === variantId) return [];
    const inCart = quantity(individual, part.variantId);
    const checked = !!selected[part.variantId] && inCart >= part.qty;
    const qty = checked ? selected[part.variantId] : part.qty - inCart;
    return qty > 0 ? [{ ...part, qty, checked }] : [];
  });
  const total = (parts: Part[]) => parts.reduce((sum, part) => sum + Math.round(part.unit * 100) * part.qty, 0);
  const chosen = remaining.filter(part => part.checked);
  const partial = chosen.length > 0 && chosen.length < remaining.length;
  const saving = partial ? 0 : total(set.parts) - Math.round(set.price * 100);
  const separate = total(bundle ? set.parts : partial ? chosen : remaining);

  const toggle = (part: typeof remaining[number]) => {
    const next = part.checked
      ? individual.map(line => line.type === "product" && line.variantId === part.variantId
        ? { ...line, qty: line.qty - part.qty } : line).filter(line => line.qty > 0)
      : mergeCartLines([productLine(part)], individual);
    return completeSet(next, set);
  };

  return {
    set, remaining, toggle, bundled: !!bundle, partial, separate: separate / 100,
    difference: (separate - saving) / 100, saving: saving / 100
  };
}

export type SetPlan = NonNullable<ReturnType<typeof planSet>>;
