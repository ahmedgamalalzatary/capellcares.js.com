import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getDict } from "@capella/shared";
import { CartProvider } from "@/features/cart/state/cart-provider";
import { CheckoutView } from "@/features/checkout/components/checkout-view";
import { CartView } from "@/features/cart/components/cart-view";
import ProductPage from "@/app/[lang]/products/[slug]/page";
import { clearCartLines, loadCartLines, saveCartLines } from "@/features/cart/lib/cart";

const name = { en: "Shampoo", ar: "شامبو" };
const shampoo = {
  id: 1, slug: "shampoo", name, status: "active", imagePath: "/hair.png", categoryId: 1,
  description: name, ingredients: name, warnings: name, howToUse: name,
  variants: [{ id: 11, size: "100ml", price: 325, stock: 4 }, { id: 12, size: "200ml", price: 500, stock: 4 }]
};
const mask = { ...shampoo, id: 2, imagePath: "/mask.png", name: { en: "Mask", ar: "ماسك" }, variants: [{ id: 21, size: "50g", price: 200, stock: 5 }] };
const tonic = { ...mask, id: 3, name: { en: "Tonic", ar: "تونيك" }, variants: [{ id: 31, size: "80ml", price: 100, stock: 5 }] };
const serum = { ...mask, id: 4, name: { en: "Serum", ar: "سيروم" }, variants: [{ id: 41, size: "30ml", price: 150, stock: 5 }] };
const set = {
  id: 3, slug: "hair-set", name: { en: "Hair set", ar: "مجموعة الشعر" }, imagePath: "/set.png",
  status: "active", visibility: "visible", price: 450, stock: 2,
  items: [{ variantId: 11, qty: 1 }, { variantId: 21, qty: 1 }]
};
const line = { type: "product" as const, productId: 1, variantId: 11, qty: 1 };
const bundle = { type: "collection" as const, collectionId: 3, qty: 1 };
const price = vi.fn(async (_input: unknown) => ({}));
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/en/checkout", useRouter: () => ({ push }) }));
vi.mock("@/features/auth/state/auth-provider", () => ({ useAuth: () => ({ hydrated: true, user: null }) }));
vi.mock("@/features/wishlist/state/wishlist-provider", () => ({ useWishlist: () => ({ has: () => false }) }));
vi.mock("@/features/addons/components/item-addons-note", () => ({ ItemAddonsNote: () => null }));
vi.mock("@/server/storefront-detail-page", () => ({
  resolveStorefrontSlugPageContext: async () => ({ lang: "en", slug: "shampoo", dict: getDict("en") }),
  requireStorefrontValue: (value: unknown) => value, StorefrontJsonLd: () => null
}));
vi.mock("@/server/seo", () => ({ breadcrumbJsonLd: vi.fn(), productJsonLd: vi.fn() }));
vi.mock("@/infrastructure/api/client", () => ({
  fetchProducts: async () => [shampoo, mask, tonic, serum], fetchProductDetailBySlug: async () => shampoo,
  fetchCollections: async () => [
    { ...set, id: 4, visibility: "hidden" }, { ...set, id: 5, stock: 0 },
    { ...set, id: 6, status: "inactive" }, set
  ],
  fetchCategories: async () => [], fetchOffers: async () => [], getCategoryById: () => null, getOffersForProduct: () => [],
  fetchCheckoutPrice: (input: unknown) => price(input),
  fetchCheckoutShipping: async () => ({ enabled: false }), fetchPaymobMethods: async () => ({ available: false })
}));

afterEach(() => {
  set.items.length = 2;
  set.price = 450;
  set.items[1].qty = 1;
  clearCartLines(localStorage);
  vi.clearAllMocks();
});

const maskLine = { ...line, productId: 2, variantId: 21 };
const choice = () => screen.getByRole("checkbox", { name: /Mask 50g/ });

async function renderProduct() {
  const page = await ProductPage({ params: Promise.resolve({ lang: "en", slug: "shampoo" }) });
  render(<CartProvider>{page}</CartProvider>);
}

it("only shows matching sizes and immediately adds and removes checked extras", async () => {
  await renderProduct();
  expect(choice()).not.toBeChecked();
  expect(screen.getByText(/Save EGP\s*75/)).toBeInTheDocument();
  expect(screen.getByText(/\+EGP\s*125/)).toBeInTheDocument();
  expect(loadCartLines(localStorage)).toEqual([]);
  fireEvent.click(choice());
  expect(loadCartLines(localStorage)).toEqual([maskLine]);
  expect(choice()).toBeChecked();
  fireEvent.click(screen.getByText("200ml"));
  expect(screen.queryByText("Complete your set")).toBeNull();
  fireEvent.click(screen.getByText("100ml"));
  fireEvent.click(choice());
  expect(loadCartLines(localStorage)).toEqual([]);
  expect(push).not.toHaveBeenCalled();
});

it.each(["Add to cart", "Buy now"])("applies the collection price when %s finishes the set", async action => {
  await renderProduct();
  fireEvent.click(choice());
  fireEvent.click(screen.getByRole("button", { name: action }));
  expect(loadCartLines(localStorage)).toEqual([bundle]);
  if (action === "Buy now") expect(push).toHaveBeenCalledWith("/en/checkout");
});

it("prices partial selections individually and restores them if a completed set is unchecked", async () => {
  set.items.push({ variantId: 31, qty: 1 }, { variantId: 41, qty: 1 });
  set.price = 675;
  const tonicLine = { ...line, productId: 3, variantId: 31 };
  const other = { ...line, variantId: 12 };
  saveCartLines(localStorage, [{ ...line, qty: 2 }, other, tonicLine]);
  await renderProduct();
  expect(screen.queryByRole("checkbox", { name: /Tonic/ })).toBeNull();
  fireEvent.click(choice());
  expect(loadCartLines(localStorage)).toEqual([{ ...line, qty: 2 }, other, tonicLine, maskLine]);
  expect(screen.getByText(/\+EGP\s*200/)).toBeInTheDocument();
  expect(screen.queryByText(/Save EGP/)).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: /Serum/ }));
  expect(loadCartLines(localStorage)).toEqual([line, other, bundle]);
  fireEvent.click(choice());
  expect(loadCartLines(localStorage)).toEqual(expect.arrayContaining([
    { ...line, qty: 2 }, other, tonicLine, { ...line, productId: 4, variantId: 41 }
  ]));
  expect(loadCartLines(localStorage)).toHaveLength(4);
});

it("buy now goes straight to checkout after a checkbox completed the set", async () => {
  saveCartLines(localStorage, [line]);
  await renderProduct();
  fireEvent.click(choice());
  expect(loadCartLines(localStorage)).toEqual([bundle]);
  expect(screen.getByText(/EGP\s*450/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Buy now" }));
  expect(push).toHaveBeenCalledWith("/en/checkout");
  expect(loadCartLines(localStorage)).toEqual([bundle]);
});

it("only adds the missing quantity and preserves units already purchased separately", async () => {
  set.items[1].qty = 2;
  saveCartLines(localStorage, [maskLine]);
  await renderProduct();
  fireEvent.click(choice());
  expect(loadCartLines(localStorage)).toEqual([{ ...maskLine, qty: 2 }]);
  fireEvent.click(choice());
  expect(loadCartLines(localStorage)).toEqual([maskLine]);
});

it("does not suggest a set already in the cart", async () => {
  saveCartLines(localStorage, [bundle]);
  await renderProduct();
  expect(screen.queryByText("Complete your set")).toBeNull();
});

it("does not render the picker at checkout", async () => {
  saveCartLines(localStorage, [line]);
  render(<CartProvider><CheckoutView lang="en" dict={getDict("en")} /></CartProvider>);
  await screen.findByText("Shampoo");
  expect(screen.queryByText("Complete your set")).toBeNull();
});

it("leaves the cart page free of set recommendations", async () => {
  saveCartLines(localStorage, [line]);
  render(<CartProvider><CartView lang="en" dict={getDict("en")} /></CartProvider>);
  await screen.findByText("Shampoo");
  expect(screen.queryByText("Complete your set")).toBeNull();
});
