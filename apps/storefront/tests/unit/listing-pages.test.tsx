import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@capella/shared", async () => {
  const actual = await vi.importActual<any>("@capella/shared");
  return {
    ...actual,
    getDict: () => ({
      common: { breadcrumbHome: "Home" },
      badges: { new: "New" },
      nav: { bestsellers: "Bestsellers", new: "New" },
      shop: { bestsellers: "Bestsellers", new: "New" }
    })
  };
});

vi.mock("@/shared/components/breadcrumb", () => ({
  Breadcrumb: ({ items }: any) => createElement("nav", null, items.map((item: any) => item.label).join(" / "))
}));

vi.mock("@/features/catalog/components/grid/product-grid", () => ({
  ProductGrid: ({ products, categories }: any) =>
    createElement("div", { "data-testid": "product-grid" }, `products:${products.map((product: any) => product.id).join(",")};categories:${categories.length}`)
}));

vi.mock("@/server/storefront-page-context", () => ({
  resolveStorefrontLang: async () => "en"
}));

const { fetchProducts, fetchCategories } = vi.hoisted(() => ({
  fetchProducts: vi.fn(async () => ([
    { id: 1, status: "active", deletedAt: null, isBestseller: true, isNew: false },
    { id: 2, status: "active", deletedAt: null, isBestseller: false, isNew: true },
    { id: 3, status: "active", deletedAt: "2026-09-01T00:00:00.000Z", isBestseller: false, isNew: true },
    { id: 4, status: "archived", deletedAt: null, isBestseller: false, isNew: true }
  ])),
  fetchCategories: vi.fn(async () => ([
    { id: 1, deletedAt: null }
  ]))
}));

vi.mock("@/infrastructure/api/client", () => ({
  fetchProducts,
  fetchCategories
}));

import BestsellersPage from "@/app/[lang]/bestsellers/page";
import NewProductsPage from "@/app/[lang]/new/page";

describe("listing pages", () => {
  beforeEach(() => {
    fetchProducts.mockClear();
    fetchCategories.mockClear();
  });

  it("shows only active, undeleted bestsellers even if categories loading fails", async () => {
    fetchCategories.mockRejectedValueOnce(new Error("offline"));

    render(await BestsellersPage({ params: Promise.resolve({ lang: "en" }) }));

    // Product 1 is the only active, undeleted bestseller; 2 is a plain product and 3/4 are excluded.
    expect(screen.getByTestId("product-grid")).toHaveTextContent("products:1;categories:0");
  });

  it("shows only active, undeleted new products even if categories loading fails", async () => {
    fetchCategories.mockRejectedValueOnce(new Error("offline"));

    render(await NewProductsPage({ params: Promise.resolve({ lang: "en" }) }));

    // Product 2 is the only new one that is active and not deleted: 1 is not new,
    // 3 is soft-deleted and 4 is archived.
    expect(screen.getByTestId("product-grid")).toHaveTextContent("products:2;categories:0");
  });
});
