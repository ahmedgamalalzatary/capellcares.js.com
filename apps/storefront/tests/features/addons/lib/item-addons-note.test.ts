import { describe, expect, it } from "vitest";
import type { StorefrontItemAddonDto } from "@capella/shared";
import { visibleAddons } from "@/features/addons/components/item-addons-note";

const addon = (id: number, triggerType: StorefrontItemAddonDto["triggerType"], triggerId: number): StorefrontItemAddonDto => ({
  id, triggerType, triggerId, itemType: "product_variant", itemId: 9, nameAr: "لوشن", nameEn: "Lotion", sizeLabel: "50ml", slug: "lotion",
  imagePath: null, qty: 1, qtyMode: "per_unit", endsAt: "2030-01-01T00:00:00.000Z"
});

describe("visibleAddons", () => {
  it("shows a whole-product add-on for every size, and a size add-on only for that size", () => {
    const addons = [addon(1, "product", 5), addon(2, "variant", 11), addon(3, "variant", 12)];
    expect(visibleAddons(addons, 11).map((row) => row.id)).toEqual([1, 2]);
    expect(visibleAddons(addons, 12).map((row) => row.id)).toEqual([1, 3]);
    expect(visibleAddons(addons, null).map((row) => row.id)).toEqual([1]);
  });

  it("shows offer and collection add-ons as they are", () => {
    expect(visibleAddons([addon(4, "offer", 2)]).map((row) => row.id)).toEqual([4]);
  });
});
