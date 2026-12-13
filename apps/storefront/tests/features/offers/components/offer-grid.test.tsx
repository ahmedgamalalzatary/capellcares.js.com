import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() })
}));

vi.mock("@/features/catalog/components/section-card", () => ({
  SectionCard: ({ data, categoryName }: any) =>
    createElement("div", { "data-testid": "offer-card" }, `${data.name.en}${categoryName ? ` — ${categoryName}` : ""}`)
}));

vi.mock("@/features/catalog/components/filters/filter-drawer", () => ({
  FilterDrawer: () => createElement("div")
}));

vi.mock("@/shared/components/ui/columns-toggle", () => ({
  ColumnsToggle: ({ cols }: any) => createElement("div", { "data-testid": "columns-toggle", "data-cols": cols })
}));

import { OfferGrid } from "@/features/offers/components/offer-grid";

const categories = [
  { id: 1, parentId: null, slug: "skin-care", name: { ar: "العناية بالبشرة", en: "Skin Care" }, isLeaf: false, sortOrder: 1, deletedAt: null },
  { id: 2, parentId: 1, slug: "creams", name: { ar: "كريمات", en: "Creams" }, isLeaf: true, sortOrder: 1, deletedAt: null },
  { id: 3, parentId: null, slug: "hair-care", name: { ar: "العناية بالشعر", en: "Hair Care" }, isLeaf: true, sortOrder: 2, deletedAt: null }
];

function makeOffer(id: number, nameEn: string, categoryId: number | null) {
  return {
    id,
    slug: `offer-${id}`,
    name: { ar: `عرض ${id}`, en: nameEn },
    description: { ar: "", en: "" },
    imagePath: "",
    media: [],
    price: 100,
    originalTotal: 150,
    categoryId,
    items: [],
    stock: 5,
    status: "active" as const,
    visibility: "visible" as const,
    createdAt: "",
    updatedAt: ""
  };
}

const dict = {
  common: { filters: "Filters" },
  filters: {
    sortBy: "Sort by",
    sortFeatured: "Featured",
    sortNewest: "Newest",
    sortPriceAsc: "Price low",
    sortPriceDesc: "Price high",
    sortName: "Name"
  },
  offers: { listEmpty: "No offers" }
};

afterEach(() => {
  cleanup();
});

describe("OfferGrid", () => {
  it("defaults the POV control to two columns", () => {
    render(createElement(OfferGrid, {
      offers: [makeOffer(1, "Skin Offer", 2)], categories, lang: "en" as const, dict
    }));

    expect(screen.getByTestId("columns-toggle")).toHaveAttribute("data-cols", "2");
  });

  it("sorts offers by price in the direction the shopper picked", () => {
    const cheap = { ...makeOffer(1, "Cheap Offer", 2), price: 40 };
    const dear = { ...makeOffer(2, "Dear Offer", 2), price: 120 };
    render(createElement(OfferGrid, {
      offers: [dear, cheap], categories, lang: "en" as const, dict
    }));

    const names = () => screen.getAllByTestId("offer-card")
      .map((card) => (card.textContent ?? "").split(" — ")[0]);
    expect(names()).toEqual(["Dear Offer", "Cheap Offer"]);

    fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "price-asc" } });
    expect(names()).toEqual(["Cheap Offer", "Dear Offer"]);

    fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "price-desc" } });
    expect(names()).toEqual(["Dear Offer", "Cheap Offer"]);
  });

  it("offers only root categories that own at least one offer as filter pills", () => {
    render(createElement(OfferGrid, {
      offers: [makeOffer(1, "Skin Offer", 2)],
      categories,
      lang: "en" as const,
      dict
    }));

    expect(screen.getByRole("button", { name: /Skin Care/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Hair Care/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Creams/ })).not.toBeInTheDocument();
  });

  it("filters offers down to the selected root category tree", () => {
    render(createElement(OfferGrid, {
      offers: [makeOffer(1, "Skin Offer", 2), makeOffer(2, "Hair Offer", 3)],
      categories,
      lang: "en" as const,
      dict
    }));

    expect(screen.getAllByTestId("offer-card")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: /Skin Care/ }));

    const cards = screen.getAllByTestId("offer-card");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toHaveTextContent("Skin Offer");
  });

  it("gives each card its offer's own category name for the classification line", () => {
    render(createElement(OfferGrid, {
      offers: [makeOffer(1, "Skin Offer", 2), makeOffer(2, "Legacy Offer", null)],
      categories,
      lang: "en" as const,
      dict
    }));

    const cards = screen.getAllByTestId("offer-card");
    expect(cards[0]).toHaveTextContent("Skin Offer — Creams");
    // A legacy offer with no category gets no line at all.
    expect(cards[1]).toHaveTextContent("Legacy Offer");
    expect(cards[1]).not.toHaveTextContent("—");
  });

  it("keeps an uncategorised legacy offer out of every category filter", () => {
    render(createElement(OfferGrid, {
      offers: [makeOffer(1, "Skin Offer", 2), makeOffer(2, "Legacy Offer", null)],
      categories,
      lang: "en" as const,
      dict
    }));

    expect(screen.getAllByTestId("offer-card")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: /Skin Care/ }));

    const cards = screen.getAllByTestId("offer-card");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toHaveTextContent("Skin Offer");
  });
});
