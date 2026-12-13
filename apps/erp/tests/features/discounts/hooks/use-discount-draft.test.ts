import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useDiscountDraft } from "@/features/discounts/hooks/use-discount-draft";

const catalog = {
  categories: [
    { id: 1, parentId: null, name: { ar: "العناية", en: "Care" } },
    { id: 2, parentId: 1, name: { ar: "البشرة", en: "Skin" } }
  ],
  products: [
    { id: 11, name: { ar: "كريم", en: "Cream" }, categoryId: 2, variants: [{ id: 111, size: "100ml", price: 100, discount: null }] },
    { id: 12, name: { ar: "غسول", en: "Wash" }, categoryId: 2, variants: [{ id: 121, size: "200ml", price: 50, discount: null }] }
  ],
  offers: [] as never[],
  collections: [] as never[]
} as never;

describe("useDiscountDraft", () => {
  it("builds targets from selected categories, toggles exclusions and reports invalid fixed amounts", () => {
    const { result } = renderHook(() => useDiscountDraft(catalog));

    act(() => result.current.toggleCategory(2));
    expect(result.current.targets.map((target) => target.id)).toEqual([111, 121]);

    act(() => result.current.toggleExclusion("variant", 111));
    expect(result.current.included.map((target) => target.id)).toEqual([121]);
    expect(result.current.selectionPayload()).toMatchObject({
      productIds: [],
      categoryIds: [2],
      excludeVariantIds: [111]
    });

    act(() => {
      result.current.setType("fixed");
      result.current.setValue(60);
    });
    expect(result.current.invalidFixed.map((target) => target.id)).toEqual([121]);
    expect(result.current.requirements.find((requirement) => requirement.key === "amounts")?.ok).toBe(false);
  });

  it("clears the whole selection", () => {
    const { result } = renderHook(() => useDiscountDraft(catalog));

    act(() => {
      result.current.toggleCategory(2);
      result.current.setType("percentage");
      result.current.setValue(20);
      result.current.clearSelection();
    });

    expect(result.current.targets).toEqual([]);
    expect(result.current.selectionPayload()).toMatchObject({ categoryIds: [], productIds: [], excludeVariantIds: [] });
  });
});
