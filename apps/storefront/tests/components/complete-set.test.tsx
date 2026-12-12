import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getDict } from "@capella/shared";
import { CartProvider } from "@/components/providers/cart-provider";
import { CheckoutView } from "@/components/checkout/checkout-view";
import { CartView } from "@/components/cart/cart-view";
import ProductPage from "@/app/[lang]/products/[slug]/page";
import { clearCartLines, loadCartLines, saveCartLines } from "@/lib/cart";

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
vi.mock("@/components/providers/auth-provider", () => ({ useAuth: () => ({ hydrated: true, user: null }) }));
vi.mock("@/components/providers/wishlist-provider", () => ({ useWishlist: () => ({ has: () => false }) }));
vi.mock("@/components/addons/item-addons-note", () => ({ ItemAddonsNote: () => null }));
vi.mock("@/lib/storefront-detail-page", () => ({
  resolveStorefrontSlugPageContext: async () => ({ lang: "en", slug: "shampoo", dict: getDict("en") }),
  requireStorefrontValue: (value: unknown) => value, StorefrontJsonLd: () => null
}));
vi.mock("@/lib/seo", () => ({ breadcrumbJsonLd: vi.fn(), productJsonLd: vi.fn() }));
vi.mock("@/lib/api/client", () => ({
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

it.each([1, 2])("adds %i of three missing products individually, then applies the set price only on completion", async count => {
  set.items.push({ variantId: 31, qty: 1 }, { variantId: 41, qty: 1 });
  set.price = 675;
  saveCartLines(localStorage, [line]);
  render(<CartProvider><CheckoutView lang="en" dict={getDict("en")} /></CartProvider>);
  await screen.findByText("Shampoo");
  const serumChoice = screen.getByRole("checkbox", { name: /Serum 30ml/ });
  expect(serumChoice).toBeChecked();
  fireEvent.click(serumChoice);
  if (count === 1) fireEvent.click(screen.getByRole("checkbox", { name: /Tonic 80ml/ }));
  expect(screen.queryByText(/Save EGP/)).toBeNull();
  expect(screen.getByText(count === 1 ? /\+EGP\s*200/ : /\+EGP\s*300/)).toBeInTheDocument();
  expect(loadCartLines(localStorage)).toEqual([line]);
  fireEvent.click(screen.getByRole("button", { name: "Add selected items" }));
  const added = [{ ...line, productId: 2, variantId: 21 }, { ...line, productId: 3, variantId: 31 }].slice(0, count);
  expect(loadCartLines(localStorage)).toEqual([line, ...added]);
  expect(screen.queryByRole("checkbox", { name: /Mask 50g/ })).toBeNull();
  expect(screen.getByText(count === 1 ? /\+EGP\s*150/ : /\+EGP\s*50/)).toBeInTheDocument();
  expect(screen.getByText(/Save EGP\s*100/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Switch to set" }));
  expect(loadCartLines(localStorage)).toEqual([bundle]);
});

it("disables adding when no products are selected", async () => {
  saveCartLines(localStorage, [line]);
  render(<CartProvider><CheckoutView lang="en" dict={getDict("en")} /></CartProvider>);
  await screen.findByText("Shampoo");
  fireEvent.click(screen.getByRole("checkbox", { name: /Mask 50g/ }));
  expect(screen.getByRole("button", { name: "Add selected items" })).toBeDisabled();
  expect(screen.queryByText(/Save EGP/)).toBeNull();
  expect(loadCartLines(localStorage)).toEqual([line]);
});

it("upgrades in checkout without losing form data and sends the new items for pricing", async () => {
  saveCartLines(localStorage, [line]);
  render(<CartProvider><CheckoutView lang="en" dict={getDict("en")} /></CartProvider>);
  await screen.findByText("Shampoo");
  const input = screen.getByRole("textbox", { name: getDict("en").checkout.fullName });
  fireEvent.change(input, { target: { value: "Mona" } });
  expect(screen.queryByText("Shampoo 100ml")).toBeNull();
  expect(screen.getByText("Mask 50g")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Mask" })).toBeInTheDocument();
  expect(screen.queryByText(/EGP\s*450/)).toBeNull();
  expect(screen.getByText(/EGP\s*200/)).toBeInTheDocument();
  expect(screen.getByText(/Save EGP\s*75/)).toBeInTheDocument();
  expect(screen.getByText(/\+EGP\s*125/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Switch to set" }));
  expect(loadCartLines(localStorage)).toEqual([bundle]);
  expect(screen.getByDisplayValue("Mona")).toBeInTheDocument();
  expect(screen.queryByText("Complete your set")).toBeNull();
  expect(push).not.toHaveBeenCalled();
  await waitFor(() => expect(price).toHaveBeenLastCalledWith({ items: [bundle] }));
});

it("keeps surplus units and unrelated sizes, and never adds the same set twice", async () => {
  set.items[1].qty = 2;
  const other = { ...line, variantId: 12 };
  saveCartLines(localStorage, [{ ...line, qty: 2 }, other, { ...line, productId: 2, variantId: 21 }]);
  render(<CartProvider><CheckoutView lang="ar" dict={getDict("ar")} /></CartProvider>);
  expect(await screen.findByText("ماسك 50g")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "استبدال بالمجموعة" }));
  expect(loadCartLines(localStorage)).toEqual([line, other, bundle]);
  expect(screen.queryByText("كمّل مجموعتك")).toBeNull();
});

it("hides the suggestion when all required items are already in checkout", async () => {
  saveCartLines(localStorage, [line, { ...line, productId: 2, variantId: 21 }]);
  render(<CartProvider><CheckoutView lang="en" dict={getDict("en")} /></CartProvider>);
  await screen.findByText("Shampoo");
  expect(screen.queryByText("Complete your set")).toBeNull();
});

it("keeps recommendations off the product page even for a matching size", async () => {
  const page = await ProductPage({ params: Promise.resolve({ lang: "en", slug: "shampoo" }) });
  render(<CartProvider>{page}</CartProvider>);
  fireEvent.click(screen.getByText("100ml"));
  expect(screen.queryByText("Complete your set")).toBeNull();
});

it("does not recommend a set for another size at checkout", async () => {
  saveCartLines(localStorage, [{ ...line, variantId: 12 }]);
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
