import { fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

const notFound = vi.fn(() => {
  throw new Error("notFound");
});

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => createElement("a", { href, ...rest }, children)
}));

vi.mock("@/shared/components/breadcrumb", () => ({
  Breadcrumb: ({ items }: any) => createElement("nav", null, items.map((item: any) => item.label).join(" / "))
}));

vi.mock("@/features/catalog/components/grid/product-grid", () => ({
  ProductGrid: ({ categories, categoryLookupCategories, initialCategory, initialCols, lockCategory, headerCategoryIds, scopedCategoryId }: any) =>
    createElement(
      "div",
      { "data-testid": "product-grid", "data-initial-cols": String(initialCols) },
      `categories:${categories.map((category: any) => category.id).join(",")};lookup:${categoryLookupCategories?.map((category: any) => category.id).join(",") || "none"};initial:${initialCategory ?? "none"};locked:${lockCategory ? "yes" : "no"};header:${headerCategoryIds?.join(",") || "none"};scoped:${scopedCategoryId ?? "none"}`
    )
}));

vi.mock("@/server/storefront-detail-page", () => ({
  resolveStorefrontSlugPageContext: async (params: Promise<{ slug: string }>) => ({
    lang: "en",
    slug: (await params).slug,
    dict: {
      common: { breadcrumbHome: "Home" },
      nav: { products: "Products", viewAllCategory: "All {name}" },
      cart: { keepShopping: "Continue shopping" },
      category: { comingSoonTitle: "Coming soon", comingSoonDesc: "Products for this category are on the way." }
    }
  }),
  requireStorefrontValue: (value: any) => {
    if (value == null) {
      notFound();
    }
    return value;
  },
  StorefrontJsonLd: () => createElement("div", { "data-testid": "json-ld" })
}));

vi.mock("next/navigation", () => ({
  notFound
}));

vi.mock("@/server/seo", () => ({
  buildCategoryMetadata: vi.fn(),
  breadcrumbJsonLd: vi.fn(() => ({}))
}));

vi.mock("@/infrastructure/api/client", () => ({
  fetchCategories: vi.fn(async () => ([
    { id: 8, parentId: null, slug: "hair-care", name: { ar: "الشعر", en: "Hair Care" }, isLeaf: false },
    { id: 59, parentId: 8, slug: "hair-tonic", name: { ar: "تونك الشعر", en: "Hair Tonic" }, isLeaf: false },
    { id: 62, parentId: 59, slug: "curly-hair", name: { ar: "الشعر المجعد", en: "Curly Hair" }, isLeaf: true },
    { id: 69, parentId: 8, slug: "conditioner", name: { ar: "بلسم", en: "Conditioner" }, isLeaf: false },
    { id: 72, parentId: 69, slug: "curly-hair", name: { ar: "الشعر المجعد", en: "Curly Hair" }, isLeaf: true }
  ])),
  fetchProducts: vi.fn(async () => ([])),
  getCategoryById: vi.fn((categories, id) => categories.find((category: any) => category.id === id)),
  getCategoryBySlug: vi.fn((categories, slug) => {
    const matches = categories.filter((category: any) => category.slug === slug);
    return matches.length === 1 ? matches[0] : undefined;
  }),
  getCategoryPath: vi.fn((categories, id) => {
    const byId = new Map(categories.map((category: any) => [category.id, category]));
    const path = [];
    let current: any = byId.get(id);
    while (current) {
      path.unshift(current);
      current = current.parentId != null ? byId.get(current.parentId) : undefined;
    }
    return path;
  })
}));

import CategoryPage from "@/app/[lang]/category/[slug]/page";
import { fetchCategories, fetchProducts } from "@/infrastructure/api/client";

const hairCategories = [
  { id: 8, parentId: null, slug: "hair-care", name: { ar: "الشعر", en: "Hair Care" }, isLeaf: false, hasProducts: true },
  { id: 59, parentId: 8, slug: "hair-tonic", name: { ar: "تونك الشعر", en: "Hair Tonic" }, isLeaf: false, hasProducts: true },
  { id: 62, parentId: 59, slug: "curly-hair", name: { ar: "الشعر المجعد", en: "Curly Hair" }, isLeaf: true, hasProducts: true },
  { id: 69, parentId: 8, slug: "conditioner", name: { ar: "بلسم", en: "Conditioner" }, isLeaf: false, hasProducts: false },
  { id: 72, parentId: 69, slug: "curly-hair", name: { ar: "الشعر المجعد", en: "Curly Hair" }, isLeaf: true, hasProducts: false }
];

describe("category page", () => {
  it("resolves duplicate slugs by the id in the path and keeps links scoped to that branch", async () => {
    render(await CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "curly-hair-62" })
    }));

    expect(fetchProducts).toHaveBeenCalledWith({ lang: "en", category: "curly-hair", categoryId: "62" });
    expect(screen.getByText("Home / Products / Hair Care / Hair Tonic / Curly Hair")).toBeInTheDocument();
    expect(screen.getByTestId("product-grid")).toHaveTextContent("categories:62");
    expect(screen.getByTestId("product-grid")).toHaveTextContent("lookup:8,59,62,69,72");
    expect(screen.getByTestId("product-grid")).toHaveTextContent("initial:62");
    expect(screen.getByTestId("product-grid")).toHaveTextContent("locked:no");
  });

  it("scopes the grid filters to the category the page is showing", async () => {
    render(await CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "curly-hair-62" })
    }));

    expect(screen.getByTestId("product-grid")).toHaveTextContent("scoped:62");
  });

  it("returns not found for a duplicate slug with no id instead of guessing a branch", async () => {
    await expect(CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "curly-hair" })
    })).rejects.toThrow("notFound");

    expect(notFound).toHaveBeenCalled();
  });

  it("returns not found when the id in the path belongs to a different slug", async () => {
    await expect(CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "curly-hair-8" })
    })).rejects.toThrow("notFound");
  });

  it("still opens an old bare-slug link when the slug is unique", async () => {
    render(await CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "hair-tonic" })
    }));

    expect(screen.getByRole("heading", { level: 1, name: "Hair Tonic" })).toBeInTheDocument();
  });

  it("shows the page heading as just the name for a parent category", async () => {
    render(await CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "hair-care-8" })
    }));

    expect(screen.getByRole("heading", { level: 1, name: "Hair Care" })).toBeInTheDocument();
  });

  it("shows the page heading as just the name for a leaf category", async () => {
    render(await CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "curly-hair-62" })
    }));

    expect(screen.getByRole("heading", { level: 1, name: "Curly Hair" })).toBeInTheDocument();
  });

  it("opens the grid on the two-column layout", async () => {
    render(await CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "hair-care-8" })
    }));

    expect(screen.getByTestId("product-grid")).toHaveAttribute("data-initial-cols", "2");
  });

  it("toggles header filter pills as a multi-select source for the grid", async () => {
    render(await CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "hair-care-8" })
    }));

    const hairTonicPill = screen.getByRole("button", { name: "Hair Tonic" });
    const conditionerPill = screen.getByRole("button", { name: "Conditioner" });
    const grid = screen.getByTestId("product-grid");

    expect(grid).toHaveTextContent("header:none");

    fireEvent.click(hairTonicPill);
    expect(grid).toHaveTextContent("header:59");

    fireEvent.click(conditionerPill);
    expect(grid).toHaveTextContent("header:59,69");

    fireEvent.click(hairTonicPill);
    expect(grid).toHaveTextContent("header:69");
  });

  it("shows coming soon instead of an empty grid when the category has no products", async () => {
    vi.mocked(fetchCategories).mockResolvedValueOnce(hairCategories as any);
    render(await CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "conditioner-69" })
    }));

    expect(screen.getByRole("heading", { level: 1, name: "Conditioner" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Coming soon" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue shopping" })).toHaveAttribute("href", "/en/products");
    expect(screen.queryByTestId("product-grid")).not.toBeInTheDocument();
  });

  it("leaves empty sub-categories out of the pills and filters but keeps them for name lookup", async () => {
    vi.mocked(fetchCategories).mockResolvedValueOnce(hairCategories as any);
    render(await CategoryPage({
      params: Promise.resolve({ lang: "en", slug: "hair-care-8" })
    }));

    expect(screen.getByRole("button", { name: "Hair Tonic" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Conditioner" })).not.toBeInTheDocument();
    expect(screen.getByTestId("product-grid")).toHaveTextContent("categories:8,59,62;");
    expect(screen.getByTestId("product-grid")).toHaveTextContent("lookup:8,59,62,69,72");
  });
});
