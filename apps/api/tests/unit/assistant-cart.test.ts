import assert from "node:assert/strict";
import test from "node:test";

import { describeCart } from "../../src/modules/ai-assistant/assistant-cart.js";
import type { AssistantCatalog } from "../../src/modules/ai-assistant/assistant-catalog.types.js";

const empty = { ar: "", en: "" };

const catalog: AssistantCatalog = {
  categories: [{ id: 1, parentId: null, name: { ar: "العناية بالشعر", en: "Hair Care" } }],
  products: [{
    id: 7,
    slug: "shampoo-anti-dandruff",
    name: { ar: "شامبو ضد القشرة", en: "Anti-Dandruff Shampoo" },
    categoryId: 1,
    keywords: [],
    description: empty,
    ingredients: empty,
    howToUse: empty,
    warnings: empty,
    variants: [
      { id: 11, size: "250ml", price: 160, originalPrice: 200, stock: 4 },
      { id: 12, size: "500ml", price: 350, stock: 1 }
    ]
  }],
  offers: [{
    id: 3,
    slug: "hair-care-offer",
    name: { ar: "عرض العناية بالشعر", en: "Hair Care Offer" },
    description: empty,
    categoryId: 1,
    price: 450,
    originalPrice: 500,
    stock: 2,
    items: [{ variantId: 11, qty: 1 }]
  }],
  collections: [{
    id: 5,
    slug: "hair-set",
    name: { ar: "مجموعة الشعر", en: "Hair Set" },
    description: empty,
    categoryId: 1,
    price: 600,
    stock: 0,
    items: [{ variantId: 12, qty: 1 }]
  }]
};

test("the bag is read with live names, sizes, prices, line totals and stock", () => {
  const cart = describeCart(catalog, [
    { type: "product", productId: 7, variantId: 11, qty: 2 },
    { type: "offer", offerId: 3, qty: 1 },
    { type: "collection", collectionId: 5, qty: 1 }
  ]);

  assert.deepEqual(cart.lines, [
    { type: "product", slug: "shampoo-anti-dandruff", name: { ar: "شامبو ضد القشرة", en: "Anti-Dandruff Shampoo" }, size: "250ml", qty: 2, price: 160, originalPrice: 200, lineTotal: 320, inStock: true },
    { type: "offer", slug: "hair-care-offer", name: { ar: "عرض العناية بالشعر", en: "Hair Care Offer" }, qty: 1, price: 450, originalPrice: 500, lineTotal: 450, inStock: true },
    { type: "collection", slug: "hair-set", name: { ar: "مجموعة الشعر", en: "Hair Set" }, qty: 1, price: 600, lineTotal: 600, inStock: false }
  ]);
  assert.equal(cart.itemCount, 4);
  assert.equal(cart.total, 1370);
});

test("a line asking for more than the stock is marked out of stock", () => {
  const cart = describeCart(catalog, [{ type: "product", productId: 7, variantId: 12, qty: 2 }]);
  assert.equal(cart.lines[0]!.inStock, false);
});

test("lines the shop no longer sells are marked unavailable and left out of the total", () => {
  const cart = describeCart(catalog, [
    { type: "product", productId: 7, variantId: 99, qty: 1 },
    { type: "product", productId: 8, variantId: 11, qty: 1 },
    { type: "offer", offerId: 404, qty: 1 },
    { type: "collection", collectionId: 5, qty: 1 }
  ]);

  assert.deepEqual(cart.lines.slice(0, 3), [
    { type: "product", qty: 1, unavailable: true },
    { type: "product", qty: 1, unavailable: true },
    { type: "offer", qty: 1, unavailable: true }
  ]);
  assert.equal(cart.total, 600);
  assert.equal(cart.itemCount, 4);
});

test("an empty bag is reported as empty", () => {
  assert.deepEqual(describeCart(catalog, []), { lines: [], itemCount: 0, total: 0 });
});
