import { createElement } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getDict } from "@capella/shared";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => createElement("a", { href, ...rest }, children)
}));

const { cartAdd } = vi.hoisted(() => ({ cartAdd: vi.fn() }));
const { routerPush } = vi.hoisted(() => ({ routerPush: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush })
}));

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

const has = vi.fn(() => false);
const toggle = vi.fn();

vi.mock("@/features/wishlist/state/wishlist-provider", () => ({
  useWishlist: () => ({ has, toggle })
}));

vi.mock("@/features/auth/state/auth-provider", () => ({
  useAuth: () => ({ user: { id: 1 } })
}));

import { CollectionDetail } from "@/features/collections/components/collection-detail";

const dict = {
  collections: {
    badge: "Collection",
    collectionEyebrow: "Collection",
    categoryLabel: "Category",
    itemsLabel: "Items",
    added: "Added",
    addCollectionToCart: "Add collection",
    unavailable: "Unavailable",
    related: "You may also like",
    saveToWishlist: "Save collection"
  },
  common: { buyNow: "Buy now", save: "Save", addToWishlist: "Wishlist", share: "Share", linkCopied: "Link copied" }
};

const collection = {
  id: 2,
  slug: "collection-1",
  name: { ar: "تجميعة", en: "Collection" },
  description: { ar: "", en: "Description" },
  imagePath: "",
  price: 90,
  originalTotal: 120,
  categoryId: 5,
  items: [],
  stock: 2,
  status: "active" as const,
  visibility: "visible" as const,
  createdAt: "",
  updatedAt: ""
};

describe("CollectionDetail", () => {
  it("labels the collection add action in Arabic and adds it", () => {
    const arDict = getDict("ar");
    render(createElement(CollectionDetail, { collection, items: [], lang: "ar", dict: arDict, relatedItems: [] }));

    const add = screen.getByRole("button", { name: arDict.collections.addCollectionToCart });
    fireEvent.click(add);

    expect(cartAdd).toHaveBeenCalledTimes(1);
  });

  it("shows the collection selling price before an additional discount", () => {
    render(createElement(CollectionDetail, { collection: { ...collection, price: 72, basePrice: 90 }, items: [], lang: "en", dict, relatedItems: [] }));
    expect(screen.getByLabelText("Collection price before extra discount")).toHaveTextContent("90");
  });
  it("renders the ordered collection media gallery", () => {
    render(createElement(CollectionDetail, {
      collection: {
        ...collection,
        imagePath: "/uploads/collection-main.jpg",
        media: [
          { type: "image", arUrl: null, enUrl: "/uploads/collection-main.jpg" },
          { type: "image", arUrl: null, enUrl: "/uploads/collection-detail.jpg" }
        ]
      },
      items: [],
      lang: "en",
      dict,
      relatedItems: []
    }));

    expect(screen.getByTestId("collection-media-dots").children).toHaveLength(2);
    fireEvent.click(screen.getByTestId("collection-media-thumbs").querySelectorAll("button")[1]!);
    expect(screen.getByTestId("collection-media-main").querySelector("img")).toHaveAttribute("src", "/uploads/collection-detail.jpg");
  });

  it("appends the optional YouTube link after all collection media", () => {
    render(createElement(CollectionDetail, {
      collection: {
        ...collection,
        youtubeUrl: "https://www.youtube.com/watch?v=collection-video",
        media: [{ type: "image", arUrl: null, enUrl: "/uploads/collection-main.jpg" }]
      },
      items: [],
      lang: "en",
      dict,
      relatedItems: []
    }));

    const thumbnails = screen.getByTestId("collection-media-thumbs").querySelectorAll("button");
    expect(thumbnails).toHaveLength(2);
    expect(thumbnails[1]!.querySelector("img")).toHaveAttribute(
      "src",
      "https://i.ytimg.com/vi/collection-video/sddefault.jpg"
    );
  });

  it("adds the collection to the cart from the detail page", () => {
    render(createElement(CollectionDetail, { collection, items: [], lang: "en", dict, relatedItems: [] }));

    fireEvent.click(screen.getByRole("button", { name: "Add collection" }));

    expect(cartAdd).toHaveBeenCalledWith({ type: "collection", collectionId: 2, qty: 1 });
  });

  it("buys now by adding the collection and going straight to checkout", () => {
    render(createElement(CollectionDetail, { collection, items: [], lang: "en", dict, relatedItems: [] }));

    fireEvent.click(screen.getByRole("button", { name: "Buy now" }));

    expect(cartAdd).toHaveBeenCalledWith({ type: "collection", collectionId: 2, qty: 1 });
    expect(routerPush).toHaveBeenCalledWith("/en/checkout");
  });

  it("disables both purchase actions when a collection line is short on stock", () => {
    render(createElement(CollectionDetail, {
      collection,
      items: [{
        product: {
          id: 1,
          sku: "SKU-1",
          slug: "rose-serum",
          name: { ar: "سيروم", en: "Serum" },
          description: { ar: "", en: "" },
          ingredients: { ar: "", en: "" },
          howToUse: { ar: "", en: "" },
          warnings: { ar: "", en: "" },
          keywords: [],
          buyingPrice: 0,
          imagePath: "",
          media: [],
          status: "active" as const,
          isNew: false,
          isBestseller: false,
          categoryId: 1,
          variants: [],
          createdAt: "",
          updatedAt: ""
        },
        variantId: 11,
        qty: 3,
        available: 1,
        unitPrice: 30,
        size: "30ml"
      }],
      lang: "en",
      dict,
      relatedItems: []
    }));

    expect(screen.getByRole("button", { name: "Add collection" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Buy now" })).toBeDisabled();
  });

  it("adds the collection to wishlist", () => {
    render(createElement(CollectionDetail, { collection, items: [], lang: "en", dict, relatedItems: [] }));

    fireEvent.click(screen.getByRole("button", { name: "Save collection" }));
    expect(toggle).toHaveBeenCalledWith("collection", 2);
  });

  it("overlays the collection tag on the media and offers a wishlist control", () => {
    render(createElement(CollectionDetail, { collection, items: [], lang: "en", dict, relatedItems: [] }));

    const frame = screen.getByTestId("collection-media-main").parentElement as HTMLElement;

    expect(frame.querySelector("span.absolute")).toHaveTextContent("Collection");
    expect(within(frame).getByRole("button", { name: "Save collection" })).toBeInTheDocument();
  });

  it("shows the collection rating summary on the detail page", () => {
    const reviewData = {
      summary: { averageRating: 4, reviewCount: 3, distribution: { "1": 0, "2": 0, "3": 1, "4": 1, "5": 1 } },
      items: [],
      pagination: { page: 1, pageSize: 10, total: 3, totalPages: 1 }
    };
    const reviews = { title: "Customer reviews", outOfFive: "{rating} out of 5", reviewCount: "{count} reviews", verifiedPurchase: "Verified purchase", close: "Close", noReviews: "No reviews yet" };

    render(createElement(CollectionDetail, { collection: { ...collection, reviewData }, items: [], lang: "en", dict: { ...dict, reviews } }));

    expect(screen.getByRole("button", { name: "4.0 out of 5, 3 reviews" })).toBeInTheDocument();
  });

  it("shows each included product's classification", () => {
    render(createElement(CollectionDetail, {
      collection,
      items: [{
        qty: 2,
        variantId: 11,
        size: "100ml",
        unitPrice: 90,
        available: 4,
        product: {
          id: 1,
          slug: "body-lotion",
          name: { ar: "لوشن الجسم", en: "Body Lotion" },
          categoryId: 3
        }
      }],
      categories: [
        { id: 3, parentId: 2, slug: "body-lotion", name: { ar: "لوشن الجسم", en: "Body Lotion Category" }, isLeaf: true }
      ],
      lang: "en",
      dict,
      relatedItems: []
    } as any));

    expect(screen.getByText("Body Lotion")).toBeInTheDocument();
    expect(screen.getByText("Body Lotion Category")).toBeInTheDocument();
  });
});
