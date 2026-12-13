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

describe("ProductDetail (part 1)", () => {
it("renders image and video media, and falls back to legacy imagePath media", () => {
    const dict = {
      product: {
        description: "Description",
        ingredients: "Ingredients",
        howToUse: "How to use",
        warnings: "Warnings",
        selectSize: "Select size",
        relatedOffers: "Related offers"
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

    const baseProduct = {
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
      variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2, sortOrder: 1 }],
      createdAt: "",
      updatedAt: ""
    };

    const { rerender } = render(createElement(ProductDetail, {
      product: {
        ...baseProduct,
        media: [
          { type: "image", arUrl: null, enUrl: "/uploads/primary.jpg" },
          { type: "image", arUrl: null, enUrl: "/uploads/hover.jpg" },
          { type: "video", url: "/uploads/demo.mp4" }
        ]
      },
      offers: [],
      lang: "en",
      dict
    }));

    expect(screen.getAllByRole("img", { name: "Product" })[0]).toHaveAttribute("src", "/uploads/primary.jpg");
    const videoThumbnail = screen.getByTestId("product-media-thumbs").querySelectorAll("button")[2]!;
    expect(videoThumbnail).toBeInTheDocument();

    fireEvent.click(videoThumbnail);
    expect(document.querySelector("video[controls]")).toHaveAttribute("src", "/uploads/demo.mp4");

    rerender(createElement(ProductDetail, {
      product: {
        ...baseProduct,
        media: [{ type: "image", arUrl: null, enUrl: "/uploads/legacy.jpg" }]
      },
      offers: [],
      lang: "en",
      dict
    }));

    expect(screen.getAllByRole("img", { name: "Product" })[0]).toHaveAttribute("src", "/uploads/legacy.jpg");
  });

it("uses the selected language for video accessibility labels", () => {
    const dict = {
      product: { description: "Description", ingredients: "Ingredients", howToUse: "How to use", warnings: "Warnings", selectSize: "Select size" },
      badges: { new: "New", bestseller: "Best", offer: "Offer" },
      common: { outOfStock: "Out", lowStock: "Low", inStock: "In stock", quantity: "Quantity", addToCart: "Add", added: "Added", buyNow: "Buy", addToWishlist: "Wishlist" },
      offers: { save: "Save {amount}" }
    };
    const product = {
      id: 1,
      sku: "SKU-1",
      slug: "product-1",
      name: { ar: "منتج", en: "Product" },
      description: { ar: "", en: "" },
      ingredients: { ar: "", en: "" },
      howToUse: { ar: "", en: "" },
      warnings: { ar: "", en: "" },
      keywords: [],
      buyingPrice: 10,
      imagePath: "/uploads/main.jpg",
      media: [
        { type: "image" as const, arUrl: null, enUrl: "/uploads/main.jpg" },
        { type: "video" as const, url: "/uploads/demo.mp4" }
      ],
      status: "active" as const,
      isNew: false,
      isBestseller: false,
      categoryId: 5,
      variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2, sortOrder: 1 }],
      createdAt: "",
      updatedAt: ""
    };

    render(createElement(ProductDetail, { product, offers: [], lang: "ar", dict }));
    const videoThumbnail = screen.getByTestId("product-media-thumbs").querySelectorAll("button")[1] as HTMLButtonElement;
    fireEvent.click(videoThumbnail);
    expect(screen.getByTestId("product-media-main").querySelector("video")).toHaveAttribute("aria-label", product.name.ar);
  });

describe("info tabs", () => {
    const dict = {
      product: { description: "Description", ingredients: "Ingredients", howToUse: "How to use", warnings: "Warnings", selectSize: "Select size" },
      badges: { new: "New", bestseller: "Best", offer: "Offer" },
      common: { outOfStock: "Out", lowStock: "Low", inStock: "In stock", quantity: "Quantity", addToCart: "Add", added: "Added", buyNow: "Buy", addToWishlist: "Wishlist" },
      offers: { save: "Save {amount}" }
    };
    const product = {
      id: 1,
      sku: "SKU-1",
      slug: "product-1",
      name: { ar: "منتج", en: "Product" },
      description: { ar: "", en: "" },
      ingredients: { ar: "", en: "" },
      howToUse: { ar: "", en: "" },
      warnings: { ar: "", en: "" },
      keywords: [],
      buyingPrice: 10,
      imagePath: "/uploads/main.jpg",
      media: [{ type: "image" as const, arUrl: null, enUrl: "/uploads/main.jpg" }],
      status: "active" as const,
      isNew: false,
      isBestseller: false,
      categoryId: 5,
      variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2, sortOrder: 1 }],
      createdAt: "",
      updatedAt: ""
    };
    const renderDetail = (overrides: Partial<typeof product>) =>
      render(createElement(ProductDetail, { product: { ...product, ...overrides }, offers: [], lang: "en", dict }));

    it("hides empty and whitespace-only tabs", () => {
      renderDetail({
        description: { ar: "", en: "About it" },
        ingredients: { ar: "   ", en: "  " },
        warnings: { ar: "", en: "Keep away" }
      });

      expect(screen.getByRole("button", { name: "Description" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Warnings" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Ingredients" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "How to use" })).not.toBeInTheDocument();
      expect(screen.getByText("About it")).toBeInTheDocument();
    });

    it("opens the first filled tab when the description is empty", () => {
      renderDetail({ howToUse: { ar: "", en: "Apply daily" } });

      expect(screen.queryByRole("button", { name: "Description" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "How to use" })).toHaveAttribute("data-active", "true");
      expect(screen.getByText("Apply daily")).toBeInTheDocument();
    });

    it("shows a tab filled in the other language only", () => {
      renderDetail({ ingredients: { ar: "ماء", en: "" } });

      expect(screen.getByRole("button", { name: "Ingredients" })).toBeInTheDocument();
      expect(screen.getByText("ماء")).toBeInTheDocument();
    });

    it("renders no tabs when every section is empty", () => {
      renderDetail({});

      for (const name of ["Description", "Ingredients", "How to use", "Warnings"]) {
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      }
    });
  });

it("switches product media only when the user drags on the main media area", () => {
    const dict = {
      product: {
        description: "Description",
        ingredients: "Ingredients",
        howToUse: "How to use",
        warnings: "Warnings",
        selectSize: "Select size",
        relatedOffers: "Related offers"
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
        media: [
          { type: "image" as const, arUrl: null, enUrl: "/uploads/primary.jpg" },
          { type: "image" as const, arUrl: null, enUrl: "/uploads/secondary.jpg" },
          { type: "video" as const, url: "/uploads/demo.mp4" }
        ],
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

    expect(screen.getAllByRole("img", { name: "Product" })[0]).toHaveAttribute("src", "/uploads/primary.jpg");

    const mediaMain = screen.getByTestId("product-media-main");
    const setPointerCapture = vi.fn();
    const releasePointerCapture = vi.fn();
    Object.assign(mediaMain, {
      setPointerCapture,
      releasePointerCapture,
      hasPointerCapture: vi.fn((pointerId: number) => pointerId === 1)
    });

    fireEvent.pointerDown(mediaMain, { clientX: 260, clientY: 100, pointerId: 1, pointerType: "mouse", button: 0, isPrimary: true });
    fireEvent.pointerUp(document, { clientX: 120, clientY: 110, pointerId: 1, pointerType: "mouse", button: 0, isPrimary: true });
    expect(setPointerCapture).toHaveBeenCalledWith(1);
    expect(releasePointerCapture).toHaveBeenCalledWith(1);
    expect(screen.getAllByRole("img", { name: "Product" })[0]).toHaveAttribute("src", "/uploads/secondary.jpg");

    fireEvent.pointerDown(mediaMain, { clientX: 260, clientY: 100, pointerId: 1, pointerType: "mouse", button: 0, isPrimary: true });
    fireEvent.pointerUp(document, { clientX: 120, clientY: 110, pointerId: 1, pointerType: "mouse", button: 0, isPrimary: true });
    expect(document.querySelector("video[controls]")).toHaveAttribute("src", "/uploads/demo.mp4");

    fireEvent.pointerDown(screen.getByTestId("product-media-thumbs"), { clientX: 120, clientY: 100, pointerId: 2, pointerType: "touch", button: 0, isPrimary: true });
    fireEvent.pointerUp(screen.getByTestId("product-media-thumbs"), { clientX: 260, clientY: 105, pointerId: 2, pointerType: "touch", button: 0, isPrimary: true });
    expect(document.querySelector("video[controls]")).toHaveAttribute("src", "/uploads/demo.mp4");
  });

it("localizes media dot labels from the product dictionary", () => {
    const dict = {
      product: {
        description: "Description",
        ingredients: "Ingredients",
        howToUse: "How to use",
        warnings: "Warnings",
        selectSize: "Select size",
        mediaDotLabel: "انتقل إلى الوسائط {index}"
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
        media: [
          { type: "image" as const, arUrl: null, enUrl: "/uploads/primary.jpg" },
          { type: "image" as const, arUrl: null, enUrl: "/uploads/secondary.jpg" }
        ],
        status: "active" as const,
        isNew: false,
        isBestseller: false,
        categoryId: 5,
        variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2, sortOrder: 1 }],
        createdAt: "",
        updatedAt: ""
      },
      offers: [],
      lang: "ar",
      dict
    }));

    expect(screen.getByRole("button", { name: "انتقل إلى الوسائط 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "انتقل إلى الوسائط 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "اختر الوسائط 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "اختر الوسائط 2" })).toBeInTheDocument();
  });

it("shows pagination dots and switches media on click when there are 2+ media", () => {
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

    const baseProduct = {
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
      variants: [{ id: 11, productId: 1, size: "100ml", price: 50, stock: 2, sortOrder: 1 }],
      createdAt: "",
      updatedAt: ""
    };

    const { rerender } = render(createElement(ProductDetail, {
      product: {
        ...baseProduct,
        media: [
          { type: "image" as const, arUrl: null, enUrl: "/uploads/primary.jpg" },
          { type: "image" as const, arUrl: null, enUrl: "/uploads/secondary.jpg" }
        ]
      },
      offers: [],
      lang: "en",
      dict
    }));

    const dots = screen.getByTestId("product-media-dots");
    const dotButtons = dots.querySelectorAll("button");
    expect(dotButtons).toHaveLength(2);
    expect(dotButtons[0]).toHaveAttribute("aria-current", "true");

    fireEvent.click(dotButtons[1]!);
    expect(screen.getAllByRole("img", { name: "Product" })[0]).toHaveAttribute("src", "/uploads/secondary.jpg");
    expect(dots.querySelectorAll("button")[1]).toHaveAttribute("aria-current", "true");

    rerender(createElement(ProductDetail, {
      product: {
        ...baseProduct,
        media: [{ type: "image" as const, arUrl: null, enUrl: "/uploads/legacy.jpg" }]
      },
      offers: [],
      lang: "en",
      dict
    }));

    expect(screen.queryByTestId("product-media-dots")).not.toBeInTheDocument();
  });
});
