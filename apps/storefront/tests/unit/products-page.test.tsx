import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { getCategoryById, getCategoryPath, getOffersForProduct } from "@/infrastructure/api/client/selectors";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => createElement("a", { href, ...rest }, children)
}));

vi.mock("@capella/shared", async () => {
  const actual = await vi.importActual<any>("@capella/shared");
  return {
    ...actual,
    getDict: () => ({
      common: { breadcrumbHome: "Home" },
      nav: { products: "Products" }
    })
  };
});

vi.mock("@/features/products/components/advice-section", () => ({
  AdviceSection: () => createElement("section", null, "Advice")
}));

vi.mock("@/features/catalog/components/grid/product-grid", () => ({
  ProductGrid: ({ products, initialCategory, initialSearch }: any) =>
    createElement(
      "div",
      { "data-testid": "product-grid" },
      `products:${products.map((product: any) => product.id).join(",")};initial:${initialCategory ?? "none"};search:${initialSearch ?? ""}`
    )
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => urlParams
}));

let urlParams = new URLSearchParams();

vi.mock("@/features/products/components/product-detail", () => ({
  ProductDetail: () => createElement("div", { "data-testid": "product-detail" })
}));

vi.mock("@/server/storefront-page-context", () => ({
  resolveStorefrontLang: async () => "en"
}));

vi.mock("@/server/storefront-detail-page", () => ({
  resolveStorefrontSlugPageContext: async () => ({
    lang: "en",
    slug: "rose-serum",
    dict: {
      common: { breadcrumbHome: "Home" },
      nav: { products: "Products" }
    }
  }),
  requireStorefrontValue: (value: any) => value,
  StorefrontJsonLd: () => createElement("div", { "data-testid": "json-ld" })
}));

vi.mock("@/server/seo", () => ({
  buildProductsMetadata: vi.fn(),
  buildProductMetadata: vi.fn(),
  breadcrumbJsonLd: vi.fn(() => ({})),
  productJsonLd: vi.fn(() => ({}))
}));

vi.mock("@/infrastructure/api/client", () => ({
  fetchProducts: vi.fn(async () => ([
    { id: 2, status: "active" },
    { id: 1, status: "active" }
  ])),
  fetchCategories: vi.fn(async () => ([
    { id: 1, parentId: null, slug: "care", name: { ar: "العناية", en: "Care" }, isLeaf: false },
    { id: 2, parentId: 1, slug: "serums", name: { ar: "سيروم", en: "Serums" }, isLeaf: true }
  ])),
  fetchAdvices: vi.fn(async () => ([])),
  fetchOffers: vi.fn(async () => ([])),
  fetchProductBySlug: vi.fn(async () => ({ id: 101, status: "active" })),
  fetchProductDetailBySlug: vi.fn(async () => ({
    id: 101,
    status: "active",
    deletedAt: null,
    slug: "rose-serum",
    name: { en: "Rose Serum", ar: "سيروم الورد" },
    categoryId: 2,
    variants: [],
    relatedItems: []
  })),
  getCategoryById,
  getCategoryBySlug: vi.fn((categories, slug) => {
    const matches = categories.filter((category: any) => category.slug === slug);
    return matches.length === 1 ? matches[0] : undefined;
  }),
  getCategoryPath,
  getOffersForProduct
}));

import ProductsPage from "@/app/[lang]/filtered-products/page";
import ProductDetailsPage from "@/app/[lang]/products/[slug]/page";
import { fetchProducts } from "@/infrastructure/api/client";
import { breadcrumbJsonLd } from "@/server/seo";

describe("products page", () => {
  it("loads the whole catalog once, so every filtered URL shares one cached page", async () => {
    urlParams = new URLSearchParams();
    render(await ProductsPage({ params: Promise.resolve({ lang: "en" }) }));

    expect(fetchProducts).toHaveBeenLastCalledWith({ lang: "en" });
    expect(screen.getByTestId("product-grid")).toHaveTextContent("products:2,1;initial:none;search:");
  });

  it("applies the search text and category from the URL in the browser", async () => {
    urlParams = new URLSearchParams("q=rose&categoryId=2");
    render(await ProductsPage({ params: Promise.resolve({ lang: "en" }) }));

    expect(fetchProducts).toHaveBeenLastCalledWith({ lang: "en" });
    expect(screen.getByTestId("product-grid")).toHaveTextContent("initial:2");
    expect(screen.getByTestId("product-grid")).toHaveTextContent("search:rose");
  });
});

describe("product detail page breadcrumb", () => {
  it("links each category crumb with its category id so the category page resolves the right branch", async () => {
    render(await ProductDetailsPage({
      params: Promise.resolve({ lang: "en", slug: "rose-serum" })
    }));

    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/en/shop");
    expect(screen.getByRole("link", { name: "Products" })).toHaveAttribute("href", "/en/products");
    expect(screen.getByRole("link", { name: "Care" })).toHaveAttribute(
      "href",
      "/en/category/care-1"
    );
    expect(screen.getByRole("link", { name: "Serums" })).toHaveAttribute(
      "href",
      "/en/category/serums-2"
    );
    expect(screen.queryByRole("link", { name: "Rose Serum" })).toBeNull();
    expect(screen.getByText("Rose Serum")).toBeInTheDocument();
  });

  it("emits the same id-scoped urls in the breadcrumb JSON-LD", async () => {
    render(await ProductDetailsPage({
      params: Promise.resolve({ lang: "en", slug: "rose-serum" })
    }));

    expect(breadcrumbJsonLd).toHaveBeenCalledWith([
      { name: "Home", url: "/en/shop" },
      { name: "Products", url: "/en/products" },
      { name: "Care", url: "/en/category/care-1" },
      { name: "Serums", url: "/en/category/serums-2" },
      { name: "Rose Serum" }
    ]);
  });
});
