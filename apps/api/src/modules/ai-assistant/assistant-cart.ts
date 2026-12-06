import type { StoredCartLine } from "@capella/database/drizzle/schema";
import type { AssistantCatalog, LocalizedText } from "./assistant-catalog.types.js";

/** One line of the customer's bag as the assistant sees it: live name, size, price and stock, or `unavailable` when the shop no longer sells it. */
export type AssistantCartLine =
  | {
    type: "product" | "offer" | "collection";
    slug: string;
    name: LocalizedText;
    /** Products only. */
    size?: string;
    qty: number;
    /** What one costs now. */
    price: number;
    /** The price before the discount, while on sale. */
    originalPrice?: number;
    lineTotal: number;
    /** Whether the stock covers the quantity in the bag. */
    inStock: boolean;
  }
  | { type: "product" | "offer" | "collection"; qty: number; unavailable: true };

export type AssistantCart = {
  lines: AssistantCartLine[];
  /** Every unit in the bag, unavailable ones included. */
  itemCount: number;
  /** What the available lines cost now, before shipping and promo codes. */
  total: number;
};

const money = (value: number) => Math.round(value * 100) / 100;

const withOriginal = (price: number, originalPrice: number | undefined) =>
  originalPrice != null && originalPrice > price ? { originalPrice } : {};

function describeLine(catalog: AssistantCatalog, line: StoredCartLine): AssistantCartLine {
  if (line.type === "product") {
    const product = catalog.products.find((row) => row.id === line.productId);
    const variant = product?.variants.find((row) => row.id === line.variantId);
    if (!product || !variant) return { type: "product", qty: line.qty, unavailable: true };
    return {
      type: "product",
      slug: product.slug,
      name: product.name,
      size: variant.size,
      qty: line.qty,
      price: variant.price,
      ...withOriginal(variant.price, variant.originalPrice),
      lineTotal: money(variant.price * line.qty),
      inStock: variant.stock >= line.qty
    };
  }

  const bundles = line.type === "offer" ? catalog.offers : catalog.collections;
  const bundleId = line.type === "offer" ? line.offerId : line.collectionId;
  const bundle = bundles.find((row) => row.id === bundleId);
  if (!bundle) return { type: line.type, qty: line.qty, unavailable: true };
  return {
    type: line.type,
    slug: bundle.slug,
    name: bundle.name,
    qty: line.qty,
    price: bundle.price,
    ...withOriginal(bundle.price, bundle.originalPrice),
    lineTotal: money(bundle.price * line.qty),
    inStock: bundle.stock >= line.qty
  };
}

/** The signed-in customer's saved bag, read against the live catalog (read-only: the assistant never changes it). */
export function describeCart(catalog: AssistantCatalog, lines: StoredCartLine[]): AssistantCart {
  const described = lines.map((line) => describeLine(catalog, line));
  return {
    lines: described,
    itemCount: described.reduce((sum, line) => sum + line.qty, 0),
    total: money(described.reduce((sum, line) => sum + ("lineTotal" in line ? line.lineTotal : 0), 0))
  };
}
