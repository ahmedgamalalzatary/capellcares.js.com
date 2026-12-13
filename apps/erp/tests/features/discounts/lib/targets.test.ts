import { describe, expect, it } from "vitest";
import { buildDiscountTargets } from "@/features/discounts/lib/targets";

const categories = [
  { id: 1, parentId: null },
  { id: 2, parentId: 1 },
  { id: 3, parentId: 1 }
];
const products = [
  { id: 11, name: { ar: "كريم" }, categoryId: 2, variants: [{ id: 111, size: "100ml", price: 100, discount: null }] },
  { id: 12, name: { ar: "غسول" }, categoryId: 3, variants: [{ id: 121, size: "200ml", price: 50, discount: { value: 5 } }] },
  { id: 13, name: { ar: "محذوف" }, categoryId: 2, deletedAt: "2026-01-01", variants: [{ id: 131, size: "x", price: 10, discount: null }] }
];
const offers = [
  { id: 21, name: { ar: "عرض" }, categoryId: 1, price: 80, discount: null },
  { id: 22, name: { ar: "عرض محذوف" }, categoryId: 1, deletedAt: "2026-01-01", price: 80, discount: null }
];
const collections = [
  { id: 31, name: { ar: "مجموعة" }, categoryId: 1, price: 70, discount: null }
];

const base = { categories, products, offers, collections };

describe("discount target construction", () => {
  it("expands selected categories to their variants, offers and collections", () => {
    const targets = buildDiscountTargets({ ...base, categoryIds: [1], productIds: [], offerIds: [], collectionIds: [] });

    expect(targets.map((target) => [target.kind, target.id])).toEqual([
      ["variant", 111],
      ["variant", 121],
      ["offer", 21],
      ["collection", 31]
    ]);
    expect(targets[1]!.hasDiscount).toBe(true);
  });

  it("adds individually selected items and ignores deleted records", () => {
    const targets = buildDiscountTargets({ ...base, categoryIds: [], productIds: [13], offerIds: [22], collectionIds: [31] });

    expect(targets).toEqual([{ kind: "collection", id: 31, label: "مجموعة", price: 70, hasDiscount: false }]);
  });
});
