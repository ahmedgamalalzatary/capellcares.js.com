import { createElement } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { getDict } from "@capella/shared";

const auth = vi.hoisted(() => ({ user: null as null | { id: number; name: string; email: string }, accessToken: null as null | string }));
const pricing = vi.hoisted(() => ({ price: null as unknown }));
vi.mock("@/features/auth/state/auth-provider", () => ({
  useAuth: () => auth
}));

vi.mock("@/infrastructure/api/client", () => {
  const discountedProduct = {
    id: 1,
    sku: "SKU-1",
    slug: "rose-serum",
    name: { ar: "سيروم الورد", en: "Rose Serum" },
    description: { ar: "", en: "" },
    ingredients: { ar: "", en: "" },
    howToUse: { ar: "", en: "" },
    warnings: { ar: "", en: "" },
    keywords: [],
    buyingPrice: 100,
    imagePath: "/rose.png",
    status: "active",
    isNew: false,
    isBestseller: false,
    categoryId: 1,
    variants: [
      {
        id: 11,
        productId: 1,
        size: "30ml",
        price: 200,
        stock: 4,
        discount: {
          type: "percentage",
          value: 50,
          startsAt: "2000-01-01T00:00:00.000Z",
          endsAt: "2999-01-01T00:00:00.000Z",
          status: "active"
        }
      }
    ],
    createdAt: "",
    updatedAt: ""
  };

  return {
    fetchCheckoutPrice: vi.fn(async () => pricing.price),
    fetchProducts: vi.fn().mockResolvedValue([discountedProduct]),
    fetchOffers: vi.fn().mockResolvedValue([{
      id: 2,
      slug: "body-care-offer",
      name: { ar: "عرض العناية بالجسم", en: "Body Care Offer" },
      categoryId: 2,
      price: 300,
      items: [{ variantId: 11, qty: 1 }]
    }]),
    fetchCollections: vi.fn().mockResolvedValue([{
      id: 3,
      slug: "body-lotion-set",
      name: { ar: "مجموعة لوشن الجسم", en: "Body Lotion Set" },
      categoryId: 3,
      price: 400,
      items: [{ variantId: 11, qty: 1 }]
    }]),
    fetchCategories: vi.fn().mockResolvedValue([
      { id: 1, parentId: null, slug: "serums", name: { ar: "سيرومات", en: "Serums" }, isLeaf: true },
      { id: 2, parentId: null, slug: "body-care", name: { ar: "العناية بالجسم", en: "Body Care" }, isLeaf: true },
      { id: 3, parentId: 2, slug: "body-lotion", name: { ar: "لوشن الجسم", en: "Body Lotion" }, isLeaf: true }
    ])
  };
});

import { saveCartLines, clearCartLines, loadCartLines } from "@/features/cart/lib/cart";
import { savePromoCode } from "@/features/promotions/lib/promo-code";
import { CartProvider } from "@/features/cart/state/cart-provider";
import { CartView } from "@/features/cart/components/cart-view";

describe("CartView", () => {
  beforeEach(() => {
    clearCartLines(window.localStorage);
    auth.user = null;
    auth.accessToken = null;
    savePromoCode(null);
  });

  it("tells a signed-in customer that their code makes delivery free", async () => {
    auth.user = { id: 7, name: "Mona", email: "mona@example.com" };
    auth.accessToken = "token";
    pricing.price = { items: [{ index: 0, unitPrice: 100, originalUnitPrice: 200, lineTotal: 100, promoDiscount: 0 }], productsTotal: 100,
      promo: { status: "applied", code: "SHIPFREE", arName: "توصيل", enName: "Free", discount: 0, saleGivenUp: 0, freeShipping: true, replacedSales: [] } };
    saveCartLines(window.localStorage, [{ type: "product", productId: 1, variantId: 11, qty: 1 }]);
    savePromoCode("shipfree");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict: getDict("en") })));
    expect(await screen.findByText("Free delivery with your code")).toBeInTheDocument();
  });

  it("lists the free add-ons the cart earns, without any code, and names one that is out of stock", async () => {
    pricing.price = { items: [{ index: 0, unitPrice: 100, originalUnitPrice: 200, lineTotal: 100, promoDiscount: 0 }], productsTotal: 100, promo: null,
      addons: { applied: [{ addonId: 4, itemType: "product_variant", itemId: 9, nameAr: "لوشن", nameEn: "Mini lotion", qty: 2, value: 80 }],
        unavailable: [{ addonId: 5, nameAr: "مشط", nameEn: "Comb" }], replacedByPromo: false } };
    saveCartLines(window.localStorage, [{ type: "product", productId: 1, variantId: 11, qty: 1 }]);
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict: getDict("en") })));
    const row = await screen.findByText("2 × Mini lotion");
    expect(row.closest("div")).toHaveTextContent("Free");
    expect(screen.getByText("Comb is out of stock, so it won't be added")).toBeInTheDocument();
  });

  it("says when the applied code replaced the free add-ons", async () => {
    auth.user = { id: 7, name: "Mona", email: "mona@example.com" };
    auth.accessToken = "token";
    pricing.price = { items: [{ index: 0, unitPrice: 90, originalUnitPrice: 100, lineTotal: 90, promoDiscount: 10 }], productsTotal: 90,
      promo: { status: "applied", code: "SAVE10", arName: "خصم", enName: "Save", discount: 10, saleGivenUp: 0, freeShipping: false, replacedSales: [] },
      addons: { applied: [], unavailable: [], replacedByPromo: true } };
    saveCartLines(window.localStorage, [{ type: "product", productId: 1, variantId: 11, qty: 1 }]);
    savePromoCode("save10");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict: getDict("en") })));
    expect(await screen.findByText("Your promo code replaced the free add-ons")).toBeInTheDocument();
    expect(screen.queryByText(/Mini lotion/)).not.toBeInTheDocument();
  });

  it("prices a discounted product line at the effective discounted price, not the original price", async () => {
    saveCartLines(window.localStorage, [{ type: "product", productId: 1, variantId: 11, qty: 2 }]);

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    // Discounted unit price is 100 (50% off 200), qty 2 -> line total 200, not 400.
    expect((await screen.findAllByText(/EGP\s*200/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/EGP\s*400/)).not.toBeInTheDocument();
  });

  it("shows each line's own amount on its row and the order total in the summary", async () => {
    // Two differently priced lines, so a line amount can't be mistaken for the total or for the other line.
    saveCartLines(window.localStorage, [
      { type: "product", productId: 1, variantId: 11, qty: 2 },
      { type: "offer", offerId: 2, qty: 2 }
    ]);

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    const productRow = (await screen.findByText("Rose Serum")).closest("li") as HTMLElement;
    const offerRow = screen.getByText("Body Care Offer").closest("li") as HTMLElement;
    // 50% off 200 = 100 each, two units = 200. The offer is 300 each, two = 600.
    expect(within(productRow).getByText(/^EGP\s*200$/)).toBeInTheDocument();
    expect(within(offerRow).getByText(/^EGP\s*600$/)).toBeInTheDocument();
    expect(screen.getByText(dict.common.total).parentElement).toHaveTextContent(/^Total\s*EGP\s*800$/);
  });

  it("shows the server's promo-priced line amount and total, with the pre-promo amount struck through", async () => {
    auth.user = { id: 7, name: "Mona", email: "mona@example.com" };
    auth.accessToken = "token";
    pricing.price = {
      items: [
        { index: 0, unitPrice: 85, originalUnitPrice: 100, lineTotal: 170, promoDiscount: 30 },
        { index: 1, unitPrice: 300, originalUnitPrice: 300, lineTotal: 600, promoDiscount: 0 }
      ],
      productsTotal: 770,
      promo: { status: "applied", code: "SAVE30", arName: "خصم", enName: "Save", discount: 30, saleGivenUp: 0, freeShipping: false, replacedSales: [] }
    };
    saveCartLines(window.localStorage, [
      { type: "product", productId: 1, variantId: 11, qty: 2 },
      { type: "offer", offerId: 2, qty: 2 }
    ]);
    savePromoCode("save30");

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    await screen.findByText("Rose Serum");
    const totalRow = screen.getByText(dict.common.total).parentElement as HTMLElement;
    await waitFor(() => expect(totalRow).toHaveTextContent(/^Total\s*EGP\s*770$/));
    const productRow = screen.getByText("Rose Serum").closest("li") as HTMLElement;
    const offerRow = screen.getByText("Body Care Offer").closest("li") as HTMLElement;
    expect(within(productRow).getByText(/^EGP\s*170$/)).toBeInTheDocument();
    expect(within(productRow).getByText(/^EGP\s*200$/).tagName).toBe("DEL");
    expect(within(offerRow).getByText(/^EGP\s*600$/)).toBeInTheDocument();
  });

  it("shows the chosen size on product, offer, and collection cart lines", async () => {
    saveCartLines(window.localStorage, [
      { type: "product", productId: 1, variantId: 11, qty: 1 },
      { type: "offer", offerId: 2, qty: 1 },
      { type: "collection", collectionId: 3, qty: 1 }
    ]);

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    expect((await screen.findAllByText(`${dict.common.size}: 30ml`)).length).toBe(3);
  });

  it("shows the product's category on the cart line", async () => {
    saveCartLines(window.localStorage, [{ type: "product", productId: 1, variantId: 11, qty: 1 }]);

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    expect(await screen.findByText("Serums")).toBeInTheDocument();
  });

  it("shows each offer and collection card's own classification", async () => {
    saveCartLines(window.localStorage, [
      { type: "offer", offerId: 2, qty: 1 },
      { type: "collection", collectionId: 3, qty: 1 }
    ]);

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    expect(await screen.findByText("Body Care")).toBeInTheDocument();
    expect(await screen.findByText("Body Lotion")).toBeInTheDocument();
  });

  it("shows the unit price alongside the line total when a line has more than one unit", async () => {
    saveCartLines(window.localStorage, [{ type: "product", productId: 1, variantId: 11, qty: 2 }]);

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    // "EGP 100 each" under the name, "EGP 200" as the line total.
    expect(await screen.findByText(dict.cart.each)).toBeInTheDocument();
    expect(screen.getByText(/EGP\s*100/)).toBeInTheDocument();
  });

  it("raises a line's quantity and re-prices the line total", async () => {
    saveCartLines(window.localStorage, [{ type: "product", productId: 1, variantId: 11, qty: 1 }]);

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    await screen.findByText("Rose Serum");
    fireEvent.click(screen.getByRole("button", { name: "+" }));

    // Unit price is the discounted 100, so two units cost 200.
    await waitFor(() => expect(screen.getAllByText(/EGP\s*200/).length).toBeGreaterThan(0));
    expect(loadCartLines(window.localStorage)).toEqual([
      { type: "product", productId: 1, variantId: 11, qty: 2 }
    ]);
  });

  it("lowers a line's quantity by one on the minus control", async () => {
    saveCartLines(window.localStorage, [{ type: "product", productId: 1, variantId: 11, qty: 2 }]);

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    await screen.findByText("Rose Serum");
    fireEvent.click(screen.getByRole("button", { name: "−" }));

    await waitFor(() => expect(loadCartLines(window.localStorage)).toEqual([
      { type: "product", productId: 1, variantId: 11, qty: 1 }
    ]));
  });

  it("never takes a line below one unit", async () => {
    saveCartLines(window.localStorage, [{ type: "product", productId: 1, variantId: 11, qty: 1 }]);

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    await screen.findByText("Rose Serum");
    fireEvent.click(screen.getByRole("button", { name: "−" }));

    await waitFor(() => expect(loadCartLines(window.localStorage)).toEqual([
      { type: "product", productId: 1, variantId: 11, qty: 1 }
    ]));
    expect(screen.getByText("Rose Serum")).toBeInTheDocument();
  });

  it("removes a line from the cart and drops it from storage", async () => {
    saveCartLines(window.localStorage, [
      { type: "product", productId: 1, variantId: 11, qty: 1 },
      { type: "offer", offerId: 2, qty: 1 }
    ]);

    const dict = getDict("en");
    render(createElement(CartProvider, null, createElement(CartView, { lang: "en", dict })));

    await screen.findByText("Rose Serum");
    // Each line carries its own remove control; take the one on the product line.
    const productRow = screen.getByText("Rose Serum").closest("li") as HTMLElement;
    fireEvent.click(within(productRow).getByRole("button", { name: dict.cart.remove }));

    await waitFor(() => expect(loadCartLines(window.localStorage)).toEqual([
      { type: "offer", offerId: 2, qty: 1 }
    ]));
    expect(screen.queryByText("Rose Serum")).not.toBeInTheDocument();
    expect(screen.getByText("Body Care Offer")).toBeInTheDocument();
  });
});
