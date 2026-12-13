import { inCategory } from "@/features/discounts/lib/discount";

export type DiscountTarget = {
  kind: "variant" | "offer" | "collection";
  id: number;
  label: string;
  price: number;
  hasDiscount: boolean;
};

type CategoryLike = { id: number; parentId: number | null };
type VariantLike = { id: number; size: string; price: number; discount: unknown };
type ProductLike = {
  id: number;
  name: { ar: string };
  categoryId: number;
  deletedAt?: string | null;
  variants: VariantLike[];
};
type BundleLike = {
  id: number;
  name: { ar: string };
  categoryId: number | null;
  price: number;
  discount: unknown;
  deletedAt?: string | null;
};

export type DiscountCatalog = {
  categories: CategoryLike[];
  products: ProductLike[];
  offers: BundleLike[];
  collections: BundleLike[];
};

type Selection = {
  productIds: number[];
  offerIds: number[];
  collectionIds: number[];
  categoryIds: number[];
};

export function buildDiscountTargets({
  categories,
  products,
  offers,
  collections,
  productIds,
  offerIds,
  collectionIds,
  categoryIds
}: DiscountCatalog & Selection): DiscountTarget[] {
  const parents = new Map(categories.map((category) => [category.id, category.parentId]));
  const selectedCategories = new Set(categoryIds);
  const selectedProducts = new Set(productIds);
  const selectedOffers = new Set(offerIds);
  const selectedCollections = new Set(collectionIds);
  const result: DiscountTarget[] = [];

  for (const product of products) {
    if (product.deletedAt || (!selectedProducts.has(product.id) && !inCategory(product.categoryId, selectedCategories, parents))) continue;
    for (const variant of product.variants) {
      result.push({ kind: "variant", id: variant.id, label: `${product.name.ar} — ${variant.size}`, price: variant.price, hasDiscount: Boolean(variant.discount) });
    }
  }
  for (const offer of offers) {
    if (offer.deletedAt || (!selectedOffers.has(offer.id) && (offer.categoryId == null || !inCategory(offer.categoryId, selectedCategories, parents)))) continue;
    result.push({ kind: "offer", id: offer.id, label: offer.name.ar, price: offer.price, hasDiscount: Boolean(offer.discount) });
  }
  for (const collection of collections) {
    if (collection.deletedAt || (!selectedCollections.has(collection.id) && (collection.categoryId == null || !inCategory(collection.categoryId, selectedCategories, parents)))) continue;
    result.push({ kind: "collection", id: collection.id, label: collection.name.ar, price: collection.price, hasDiscount: Boolean(collection.discount) });
  }

  return result;
}

export function isTargetExcluded(
  target: DiscountTarget,
  excluded: { variants: number[]; offers: number[]; collections: number[] }
) {
  if (target.kind === "variant") return excluded.variants.includes(target.id);
  if (target.kind === "offer") return excluded.offers.includes(target.id);
  return excluded.collections.includes(target.id);
}
