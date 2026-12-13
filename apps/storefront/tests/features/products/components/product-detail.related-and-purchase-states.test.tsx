import { createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => createElement("a", { href, ...rest }, children)
}));

const { routerPush } = vi.hoisted(() => ({ routerPush: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush })
}));

const { cartAdd } = vi.hoisted(() => ({ cartAdd: vi.fn() }));

vi.mock("@/features/cart/state/cart-provider", async () => {
  const { cartKeyOf } = await import("../../../helpers/cart");
  return {
    useCart: () => ({
      add: cartAdd,
      lines: [],
      count: 0,
      setQty: vi.fn(),
      remove: vi.fn(),
      clear: vi.fn(),
      keyOf: cartKeyOf
    })
  };
});

// The free add-ons note fetches on its own; it has its own tests.
vi.mock("@/features/addons/components/item-addons-note", () => ({ ItemAddonsNote: () => null }));
vi.mock("@/features/wishlist/state/wishlist-provider", () => ({
  useWishlist: () => ({ has: () => false, toggle: vi.fn() })
}));

vi.mock("@/features/auth/state/auth-provider", () => ({
  useAuth: () => ({ user: { id: 1 } })
}));

import { ProductDetail } from "@/features/products/components/product-detail";

describe("ProductDetail (part 2)", () => {
it("renders related items in order with links to their detail pages", () => {
    const dict = {
      product: {
        description: "Description",
        ingredients: "Ingredients",
        howToUse: "How to use",
        warnings: "Warnings",
        selectSize: "Select size",
        related: "You may also like"
      },
      badges: { new: "New", bestseller: "Best", offer: "Offer" },
      common: {
        outOfStock: "Out of stock",
        lowStock: "Only {n}",
        inStock: "In stock",
        quantity: "Quantity",
        addToCart: "Add to cart",
        added: "Added",
        buyNow: "Buy now",
        addToWishlist: "Wishlist"
      },
      offers: { save: "Save {amount}" }
    };

    const product = {
      id: 1,
      sku: "SKU-1",
      slug: "product-1",
      name: { ar: "منتج", en: "Product" },
      description: { ar: "", en: "Description" },
      ingredients: { ar: "", en: "Ingredients" },
      howToUse: { ar: "", en: "Use" },
      warnings: { ar: "", en: "Warnings" },
      keywords: [],
      buyingPrice: 10,
      imagePath: "/uploads/legacy.jpg",
      media: [{ type: "image" as const, arUrl: null, enUrl: "/uploads/legacy.jpg" }],
      status: "active" as const,
      isNew: false,
      isBestseller: false,
      categoryId: 5,
      variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2, sortOrder: 1 }],
      createdAt: "",
      updatedAt: ""
    };

    render(createElement(ProductDetail, {
      product,
      offers: [],
      lang: "en",
      dict,
      relatedItems: [
        { type: "product", id: 2, slug: "related-product", name: { ar: "", en: "Related Product" }, imagePath: "/uploads/related-product.jpg", price: 30, variantId: 21, originalTotal: null, categoryName: null, rating: { average: 0, count: 0 } },
        { type: "offer", id: 3, slug: "related-offer", name: { ar: "", en: "Related Offer" }, imagePath: "/uploads/related-offer.jpg", price: 40, variantId: null, originalTotal: 55, categoryName: null, rating: { average: 0, count: 0 } },
        { type: "collection", id: 4, slug: "related-collection", name: { ar: "", en: "Related Collection" }, imagePath: "/uploads/related-collection.jpg", price: 60, variantId: null, originalTotal: 75, categoryName: null, rating: { average: 0, count: 0 } }
      ]
    }));

    const rows = screen.getAllByTestId("related-item");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Related Product");
    expect(rows[0]!.querySelector("a")).toHaveAttribute("href", "/en/products/related-product");
    expect(screen.getByRole("img", { name: "Related Product" })).toHaveAttribute("src", "/uploads/related-product.jpg");
    expect(rows[0]).toHaveTextContent("Product");
    expect(rows[0]).toHaveTextContent("30");
    expect(rows[1]).toHaveTextContent("Related Offer");
    expect(rows[1]!.querySelector("a")).toHaveAttribute("href", "/en/offers/related-offer");
    expect(screen.getByRole("img", { name: "Related Offer" })).toHaveAttribute("src", "/uploads/related-offer.jpg");
    expect(rows[1]).toHaveTextContent("Offer");
    expect(rows[1]).toHaveTextContent("40");
    expect(rows[2]).toHaveTextContent("Related Collection");
    expect(rows[2]!.querySelector("a")).toHaveAttribute("href", "/en/collections/related-collection");
    expect(screen.getByRole("img", { name: "Related Collection" })).toHaveAttribute("src", "/uploads/related-collection.jpg");
    expect(rows[2]).toHaveTextContent("Collection");
    expect(rows[2]).toHaveTextContent("60");
  });

it("shares the product link via the Web Share API when supported", () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { share });

    const dict = {
      product: {
        description: "Description",
        ingredients: "Ingredients",
        howToUse: "How to use",
        warnings: "Warnings",
        selectSize: "Select size"
      },
      badges: { new: "New", bestseller: "Best", offer: "Offer" },
      common: {
        outOfStock: "Out of stock",
        lowStock: "Only {n}",
        inStock: "In stock",
        quantity: "Quantity",
        addToCart: "Add to cart",
        added: "Added",
        buyNow: "Buy now",
        addToWishlist: "Wishlist",
        share: "Share",
        linkCopied: "Link copied"
      },
      offers: { save: "Save {amount}" }
    };

    render(createElement(ProductDetail, {
      product: {
        id: 1,
        sku: "SKU-1",
        slug: "product-1",
        name: { ar: "منتج", en: "Product" },
        description: { ar: "", en: "Description" },
        ingredients: { ar: "", en: "Ingredients" },
        howToUse: { ar: "", en: "Use" },
        warnings: { ar: "", en: "Warnings" },
        keywords: [],
        buyingPrice: 10,
        imagePath: "/uploads/legacy.jpg",
        media: [{ type: "image" as const, arUrl: null, enUrl: "/uploads/legacy.jpg" }],
        status: "active" as const,
        isNew: false,
        isBestseller: false,
        categoryId: 5,
        variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2, sortOrder: 1 }],
        createdAt: "",
        updatedAt: ""
      },
      offers: [],
      lang: "en",
      dict
    }));

    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    expect(share).toHaveBeenCalledWith({ title: "Product", url: `${window.location.origin}/en/products/product-1` });

    delete (navigator as any).share;
  });

it("falls back to copying the link when the Web Share API is unavailable", async () => {
    delete (navigator as any).share;
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const dict = {
      product: {
        description: "Description",
        ingredients: "Ingredients",
        howToUse: "How to use",
        warnings: "Warnings",
        selectSize: "Select size"
      },
      badges: { new: "New", bestseller: "Best", offer: "Offer" },
      common: {
        outOfStock: "Out of stock",
        lowStock: "Only {n}",
        inStock: "In stock",
        quantity: "Quantity",
        addToCart: "Add to cart",
        added: "Added",
        buyNow: "Buy now",
        addToWishlist: "Wishlist",
        share: "Share",
        linkCopied: "Link copied"
      },
      offers: { save: "Save {amount}" }
    };

    render(createElement(ProductDetail, {
      product: {
        id: 1,
        sku: "SKU-1",
        slug: "product-1",
        name: { ar: "منتج", en: "Product" },
        description: { ar: "", en: "Description" },
        ingredients: { ar: "", en: "Ingredients" },
        howToUse: { ar: "", en: "Use" },
        warnings: { ar: "", en: "Warnings" },
        keywords: [],
        buyingPrice: 10,
        imagePath: "/uploads/legacy.jpg",
        media: [{ type: "image" as const, arUrl: null, enUrl: "/uploads/legacy.jpg" }],
        status: "active" as const,
        isNew: false,
        isBestseller: false,
        categoryId: 5,
        variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2, sortOrder: 1 }],
        createdAt: "",
        updatedAt: ""
      },
      offers: [],
      lang: "en",
      dict
    }));

    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/en/products/product-1`);
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
  });

it("falls back to copying the link when the Web Share API rejects with a non-abort error", async () => {
    const share = vi.fn().mockRejectedValue(new Error("share failed"));
    Object.assign(navigator, { share });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const dict = {
      product: {
        description: "Description",
        ingredients: "Ingredients",
        howToUse: "How to use",
        warnings: "Warnings",
        selectSize: "Select size"
      },
      badges: { new: "New", bestseller: "Best", offer: "Offer" },
      common: {
        outOfStock: "Out of stock",
        lowStock: "Only {n}",
        inStock: "In stock",
        quantity: "Quantity",
        addToCart: "Add to cart",
        added: "Added",
        buyNow: "Buy now",
        addToWishlist: "Wishlist",
        share: "Share",
        linkCopied: "Link copied"
      },
      offers: { save: "Save {amount}" }
    };

    render(createElement(ProductDetail, {
      product: {
        id: 1,
        sku: "SKU-1",
        slug: "product-1",
        name: { ar: "منتج", en: "Product" },
        description: { ar: "", en: "Description" },
        ingredients: { ar: "", en: "Ingredients" },
        howToUse: { ar: "", en: "Use" },
        warnings: { ar: "", en: "Warnings" },
        keywords: [],
        buyingPrice: 10,
        imagePath: "/uploads/legacy.jpg",
        media: [{ type: "image" as const, arUrl: null, enUrl: "/uploads/legacy.jpg" }],
        status: "active" as const,
        isNew: false,
        isBestseller: false,
        categoryId: 5,
        variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2, sortOrder: 1 }],
        createdAt: "",
        updatedAt: ""
      },
      offers: [],
      lang: "en",
      dict
    }));

    fireEvent.click(screen.getByRole("button", { name: "Share" }));

    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/en/products/product-1`);

    delete (navigator as any).share;
  });

it("renders an unavailable state instead of crashing when the product has no variants", () => {
    const dict = {
      product: {
        description: "Description",
        ingredients: "Ingredients",
        howToUse: "How to use",
        warnings: "Warnings",
        selectSize: "Select size",
        related: "You may also like"
      },
      badges: { new: "New", bestseller: "Best", offer: "Offer" },
      common: {
        outOfStock: "Out of stock",
        lowStock: "Only {n}",
        inStock: "In stock",
        quantity: "Quantity",
        addToCart: "Add to cart",
        added: "Added",
        buyNow: "Buy now",
        addToWishlist: "Wishlist"
      },
      offers: { save: "Save {amount}" }
    };

    const product = {
      id: 1,
      sku: "SKU-1",
      slug: "product-1",
      name: { ar: "منتج", en: "Product" },
      description: { ar: "", en: "Description" },
      ingredients: { ar: "", en: "Ingredients" },
      howToUse: { ar: "", en: "Use" },
      warnings: { ar: "", en: "Warnings" },
      keywords: [],
      buyingPrice: 10,
      imagePath: "/uploads/legacy.jpg",
      media: [{ type: "image" as const, arUrl: null, enUrl: "/uploads/legacy.jpg" }],
      status: "active" as const,
      isNew: false,
      isBestseller: false,
      categoryId: 5,
      variants: [],
      createdAt: "",
      updatedAt: ""
    };

    render(createElement(ProductDetail, {
      product,
      offers: [],
      lang: "en",
      dict
    }));

    expect(screen.getAllByText("Out of stock")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Add to cart" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Buy now" })).toBeDisabled();
  });

it("shows out-of-stock instead of a price for a selected zero-stock variant", () => {
    const dict = {
      product: {
        description: "Description",
        ingredients: "Ingredients",
        howToUse: "How to use",
        warnings: "Warnings",
        selectSize: "Select size",
        related: "You may also like"
      },
      badges: { new: "New", bestseller: "Best", offer: "Offer" },
      common: {
        outOfStock: "Out of stock",
        lowStock: "Only {n}",
        inStock: "In stock",
        quantity: "Quantity",
        addToCart: "Add to cart",
        added: "Added",
        buyNow: "Buy now",
        addToWishlist: "Wishlist"
      },
      offers: { save: "Save {amount}" }
    };

    render(createElement(ProductDetail, {
      product: {
        id: 1,
        sku: "SKU-1",
        slug: "product-1",
        name: { ar: "منتج", en: "Product" },
        description: { ar: "", en: "Description" },
        ingredients: { ar: "", en: "Ingredients" },
        howToUse: { ar: "", en: "Use" },
        warnings: { ar: "", en: "Warnings" },
        keywords: [],
        buyingPrice: 10,
        imagePath: "/uploads/legacy.jpg",
        media: [{ type: "image" as const, arUrl: null, enUrl: "/uploads/legacy.jpg" }],
        status: "active" as const,
        isNew: false,
        isBestseller: false,
        categoryId: 5,
        variants: [
          { id: 11, productId: 1, size: "100ml", price: 50, stock: 0, sortOrder: 1 }
        ],
        createdAt: "",
        updatedAt: ""
      },
      offers: [],
      lang: "en",
      dict
    }));

    expect(screen.getAllByText("Out of stock").length).toBeGreaterThanOrEqual(2);
    const primaryPrice = document.querySelector(".text-3xl, .sm\\:text-\\[40px\\]");
    expect(primaryPrice).toHaveTextContent("Out of stock");
  });
});
