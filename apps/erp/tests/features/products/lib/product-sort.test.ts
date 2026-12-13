import { describe, expect, it } from "vitest";
import type { Product } from "@capella/shared";
import { PRODUCT_SORT_COLUMNS, productSortAccessors } from "@/features/products/lib/product-sort";

const categories = [
  { id: 5, name: { ar: "العناية", en: "Care" } },
  { id: 6, name: { ar: "الجسم", en: "Body" } }
];

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 1,
    name: { ar: "كريم", en: "Cream" },
    categoryId: 5,
    status: "active",
    variants: [
      { id: 11, price: 90, stock: 3 },
      { id: 12, price: 40, stock: 2 }
    ],
    ...overrides
  } as Product;
}

describe("product sort model", () => {
  it("exposes the table columns in display order", () => {
    expect(PRODUCT_SORT_COLUMNS.map((column) => column.key)).toEqual(["name", "category", "price", "stock", "status"]);
  });

  it("sorts by localized name, category, lowest price, total stock and active first", () => {
    const accessors = productSortAccessors(categories);

    expect(accessors.name(product())).toBe("كريم");
    expect(accessors.category(product())).toBe("العناية");
    expect(accessors.category(product({ categoryId: 99 }))).toBeUndefined();
    expect(accessors.price(product())).toBe(40);
    expect(accessors.price(product({ variants: [] }))).toBeNull();
    expect(accessors.stock(product())).toBe(5);
    expect(accessors.status(product())).toBe(0);
    expect(accessors.status(product({ status: "inactive" }))).toBe(1);
  });
});
