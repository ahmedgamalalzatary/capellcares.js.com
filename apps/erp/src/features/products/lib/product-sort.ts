import type { Product } from "@capella/shared";

export type ProductSortKey = "name" | "category" | "price" | "stock" | "status";

export const PRODUCT_SORT_COLUMNS: Array<{ key: ProductSortKey; label: string }> = [
  { key: "name", label: "المنتج" },
  { key: "category", label: "القسم" },
  { key: "price", label: "السعر" },
  { key: "stock", label: "المخزون" },
  { key: "status", label: "الحالة" }
];

export const stockOf = (product: Product) => product.variants.reduce((sum, variant) => sum + variant.stock, 0);

/** What each sortable column sorts by. */
export function productSortAccessors(categories: Array<{ id: number; name: { ar: string } }>) {
  return {
    name: (product: Product) => product.name.ar,
    category: (product: Product) => categories.find((candidate) => candidate.id === product.categoryId)?.name.ar,
    price: (product: Product) => (product.variants.length ? Math.min(...product.variants.map((variant) => variant.price)) : null),
    stock: stockOf,
    status: (product: Product) => (product.status === "active" ? 0 : 1)
  } satisfies Record<ProductSortKey, (product: Product) => string | number | null | undefined>;
}
