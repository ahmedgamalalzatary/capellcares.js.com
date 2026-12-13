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

describe("ProductDetail (part 3)", () => {
it("opens the full verified reviews and loads the remaining pages", async () => {
    const dict = {
      product: { description: "Description", ingredients: "Ingredients", howToUse: "How to use", warnings: "Warnings", selectSize: "Select size" },
      badges: { new: "New", bestseller: "Best", offer: "Offer" },
      common: { outOfStock: "Out of stock", lowStock: "Only {n}", inStock: "In stock", quantity: "Quantity", addToCart: "Add to cart", added: "Added", buyNow: "Buy now", addToWishlist: "Wishlist" },
      offers: { save: "Save {amount}" },
      reviews: { title: "Customer reviews", outOfFive: "{rating} out of 5", reviewCount: "{count} reviews", verifiedPurchase: "Verified purchase", close: "Close", noReviews: "No reviews yet", loadMore: "Load more", loading: "Loading…", loadError: "Could not load reviews" }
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
      status: "active" as const,
      isNew: false,
      isBestseller: false,
      categoryId: 5,
      variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2 }],
      createdAt: "",
      updatedAt: "",
      reviewData: {
        summary: { averageRating: 4.5, reviewCount: 2, distribution: { "1": 0, "2": 0, "3": 0, "4": 1, "5": 1 } },
        items: [{ id: 7, firstName: "Sara", rating: 5, comment: "Wonderful product", createdAt: "2026-08-01T00:00:00.000Z", verifiedPurchase: true as const }],
        pagination: { page: 1, pageSize: 1, total: 2, totalPages: 2 }
      }
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ...product.reviewData,
        items: [{ id: 8, firstName: "Mona", rating: 4, comment: "Second comment", createdAt: "2026-08-02T00:00:00.000Z", verifiedPurchase: true }],
        pagination: { page: 2, pageSize: 1, total: 2, totalPages: 2 }
      })
    });
    vi.stubGlobal("fetch", fetchMock);

    render(createElement(ProductDetail, { product, offers: [], lang: "en", dict }));
    fireEvent.click(screen.getByRole("button", { name: "4.5 out of 5, 2 reviews" }));

    expect(screen.getByRole("dialog", { name: "Customer reviews" })).toBeInTheDocument();
    expect(screen.getByText("Wonderful product")).toBeInTheDocument();
    expect(screen.getByText("Sara")).toBeInTheDocument();
    expect(screen.getByText("Verified purchase")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Second comment")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]?.[0]).toContain("/api/v1/reviews/product/1?page=2&pageSize=1");
    vi.unstubAllGlobals();
  });

it("shows the product's linked video as the last item in the media gallery", () => {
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
        imagePath: "/uploads/primary.jpg",
        status: "active" as const,
        isNew: false,
        isBestseller: false,
        categoryId: 5,
        media: [
          { type: "image" as const, arUrl: null, enUrl: "/uploads/primary.jpg" },
          { type: "image" as const, arUrl: null, enUrl: "/uploads/hover.jpg" }
        ],
        youtubeUrl: "https://www.youtube.com/watch?v=capella",
        variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2, sortOrder: 1 }],
        createdAt: "",
        updatedAt: ""
      },
      offers: [],
      lang: "en",
      dict
    }));

    const thumbnails = screen.getByTestId("product-media-thumbs").querySelectorAll("button");
    expect(thumbnails).toHaveLength(3);

    fireEvent.click(thumbnails[2]!);
    expect(screen.getByTestId("product-media-main").querySelector("iframe")).toHaveAttribute(
      "src",
      expect.stringContaining("https://www.youtube.com/embed/capella?")
    );
  });

describe("purchase actions", () => {
    const dict = {
      product: { description: "Description", ingredients: "Ingredients", howToUse: "How to use", warnings: "Warnings", selectSize: "Select size" },
      badges: { new: "New", bestseller: "Best", offer: "Offer" },
      common: { outOfStock: "Out of stock", lowStock: "Only {n}", inStock: "In stock", quantity: "Quantity", addToCart: "Add to cart", added: "Added", buyNow: "Buy now", addToWishlist: "Wishlist" },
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
      createdAt: "",
      updatedAt: ""
    };

    const withVariant = (stock: number) => ({
      ...product,
      variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock, sortOrder: 1 }]
    });

    beforeEach(() => {
      cartAdd.mockReset();
      routerPush.mockReset();
    });

    it("adds the selected variant to the cart and shows the added label", () => {
      render(createElement(ProductDetail, { product: withVariant(3), offers: [], lang: "en", dict }));

      fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));

      expect(cartAdd).toHaveBeenCalledWith({ type: "product", productId: 1, variantId: 11, qty: 1 });
    });

    it("buys now by adding the line and going straight to checkout", () => {
      render(createElement(ProductDetail, { product: withVariant(3), offers: [], lang: "ar", dict }));

      fireEvent.click(screen.getByRole("button", { name: "Buy now" }));

      expect(cartAdd).toHaveBeenCalledWith({ type: "product", productId: 1, variantId: 11, qty: 1 });
      expect(routerPush).toHaveBeenCalledWith("/ar/checkout");
    });

    it("disables both purchase buttons for an out-of-stock variant", () => {
      render(createElement(ProductDetail, { product: withVariant(0), offers: [], lang: "en", dict }));

      expect(screen.getByRole("button", { name: "Add to cart" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Buy now" })).toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
      expect(cartAdd).not.toHaveBeenCalled();
    });

    it("sends the chosen quantity, not always one", () => {
      render(createElement(ProductDetail, { product: withVariant(5), offers: [], lang: "en", dict }));

      fireEvent.click(screen.getByRole("button", { name: "+" }));
      fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));

      expect(cartAdd).toHaveBeenCalledWith({ type: "product", productId: 1, variantId: 11, qty: 2 });
    });
  });
});
