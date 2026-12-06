import assert from "node:assert/strict";
import test from "node:test";

import {
  getCatalogItem,
  listCatalogCategories,
  normalizeSearchText,
  searchCatalog
} from "../../src/modules/ai-assistant/assistant-search.js";
import type { AssistantCatalog, AssistantProduct } from "../../src/modules/ai-assistant/assistant-catalog.types.js";

const empty = { ar: "", en: "" };

function product(overrides: Partial<AssistantProduct> & Pick<AssistantProduct, "slug" | "name" | "categoryId">): AssistantProduct {
  return {
    id: 0,
    keywords: [],
    description: empty,
    ingredients: empty,
    howToUse: empty,
    warnings: empty,
    variants: [{ id: 999, size: "100ml", price: 100, stock: 1 }],
    ...overrides
  };
}

function catalog(): AssistantCatalog {
  return {
    categories: [
      { id: 1, parentId: null, name: { ar: "العناية بالشعر", en: "Hair Care" } },
      { id: 2, parentId: 1, name: { ar: "شامبو", en: "Shampoo" } },
      { id: 3, parentId: null, name: { ar: "العناية بالبشرة", en: "Skin Care" } },
      { id: 4, parentId: 3, name: { ar: "مرطبات", en: "Moisturizers" } }
    ],
    products: [
      product({
        slug: "shampoo-anti-dandruff",
        name: { ar: "شامبو ضد القشرة", en: "Anti-Dandruff Shampoo" },
        categoryId: 2,
        keywords: ["قشرة", "dandruff"],
        description: { ar: "يهدئ فروة الرأس", en: "Calms an itchy, flaky scalp." },
        ingredients: { ar: "زيت شجرة الشاي", en: "Zinc pyrithione, tea tree oil" },
        variants: [{ id: 11, size: "250ml", price: 200, stock: 4 }]
      }),
      product({
        slug: "hair-growth-serum",
        name: { ar: "سيروم إنبات الشعر", en: "Hair Growth Serum" },
        categoryId: 1,
        keywords: ["تساقط الشعر", "hair fall"],
        description: { ar: "", en: "Helps reduce hair fall." },
        variants: [{ id: 21, size: "50ml", price: 300, stock: 0 }]
      }),
      product({
        id: 3,
        slug: "aloe-body-lotion",
        name: { ar: "لوشن الصبار", en: "Aloe Body Lotion" },
        categoryId: 4,
        keywords: ["لوشن", "lotion", "aloe vera"],
        description: { ar: "ترطيب عميق للبشرة الجافة", en: "Deep moisture for dry skin." },
        howToUse: { ar: "يوضع بعد الاستحمام", en: "Apply after a shower." },
        warnings: { ar: "للاستخدام الخارجي فقط", en: "x".repeat(2500) },
        isBestseller: true,
        variants: [
          { id: 32, size: "400ml", price: 250, stock: 5 },
          { id: 31, size: "200ml", price: 150, stock: 0 }
        ]
      })
    ],
    offers: [{
      id: 1,
      slug: "hair-care-offer",
      name: { ar: "عرض العناية بالشعر", en: "Hair Care Offer" },
      description: { ar: "", en: "Shampoo and serum together." },
      categoryId: 1,
      price: 450,
      stock: 3,
      items: [{ variantId: 11, qty: 1 }, { variantId: 21, qty: 1 }]
    }],
    collections: [{
      id: 1,
      slug: "dry-skin-set",
      name: { ar: "مجموعة البشرة الجافة", en: "Dry Skin Set" },
      description: empty,
      categoryId: 3,
      price: 380,
      stock: 0,
      items: [{ variantId: 31, qty: 2 }]
    }]
  };
}

const slugs = (rows: Array<{ slug: string }>) => rows.map((row) => row.slug);

test("normalizeSearchText folds Arabic letter variants, marks and case so spellings meet", () => {
  assert.equal(normalizeSearchText("أُمّ إنبات آلة مدرسة مستشفى"), "ام انبات اله مدرسه مستشفي");
  assert.equal(normalizeSearchText("شـــامبو"), "شامبو");
  assert.equal(normalizeSearchText("  Anti-DANDRUFF  "), "anti-dandruff");
});

test("a search returns short rows: type, slug, both names, category, lowest price and stock", () => {
  assert.deepEqual(searchCatalog(catalog(), { query: "dandruff", kind: "product" }), [{
    type: "product",
    slug: "shampoo-anti-dandruff",
    name: { ar: "شامبو ضد القشرة", en: "Anti-Dandruff Shampoo" },
    category: { ar: "شامبو", en: "Shampoo" },
    price: 200,
    inStock: true
  }]);
});

test("a product's row shows its cheapest size and is in stock when any size is", () => {
  const [row] = searchCatalog(catalog(), { query: "aloe", kind: "product" });
  assert.equal(row?.price, 150);
  assert.equal(row?.inStock, true);
  const [serum] = searchCatalog(catalog(), { query: "serum", kind: "product" });
  assert.equal(serum?.inStock, false);
});

test("Arabic spelling variants still match: hamza, ta marbuta", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "انبات", kind: "product" })), ["hair-growth-serum"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "قشره", kind: "product" })), ["shampoo-anti-dandruff"]);
});

test("Arabic words with the article or a joined preposition still match: الشامبو، للشعر", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "الشامبو", kind: "product" })), ["shampoo-anti-dandruff"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "سيروم للشعر", kind: "product" })), ["hair-growth-serum"]);
});

test("Arabic word endings still match: بشرتي finds skin items, شعري finds hair items", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "بشرتي جافه", kind: "product" })), ["aloe-body-lotion"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "شعري", kind: "offer" })), ["hair-care-offer"]);
});

test("English plurals match the singular: shampoos, lotions", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "shampoos", kind: "product" })), ["shampoo-anti-dandruff"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "lotions", kind: "product" })), ["aloe-body-lotion"]);
});

test("words written together still match words written apart: antidandruff, hairgrowth", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "antidandruff", kind: "product" })), ["shampoo-anti-dandruff"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "hairgrowth", kind: "product" })), ["hair-growth-serum"]);
});

test("words with the same meaning meet across both languages: hair loss, flakes, pimples", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "hair loss", kind: "product" })), ["hair-growth-serum"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "flakes", kind: "product" })), ["shampoo-anti-dandruff"]);

  const withAcne = catalog();
  withAcne.products.push(product({ slug: "acne-gel", name: { ar: "جل حب الشباب", en: "Clear Gel" }, categoryId: 3 }));
  assert.deepEqual(slugs(searchCatalog(withAcne, { query: "pimples" })), ["acne-gel"]);
  assert.deepEqual(slugs(searchCatalog(withAcne, { query: "acne" })), ["acne-gel"]);
});

test("filler words in a question don't pull in unrelated items", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "I want something for dandruff", kind: "product" })), ["shampoo-anti-dandruff"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "عايزة حاجة للقشرة", kind: "product" })), ["shampoo-anti-dandruff"]);
});

test("descriptions and ingredients are searched, not only names", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "itchy scalp", kind: "product" })), ["shampoo-anti-dandruff"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "tea tree", kind: "product" })), ["shampoo-anti-dandruff"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "البشرة الجافة", kind: "product" })), ["aloe-body-lotion"]);
});

test("a category name finds items filed under it or under its subcategories", () => {
  assert.deepEqual(
    new Set(slugs(searchCatalog(catalog(), { query: "hair care" }))),
    new Set(["shampoo-anti-dandruff", "hair-growth-serum", "hair-care-offer"])
  );
});

test("a name match ranks above a match found only in the description", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "dry skin" })), ["dry-skin-set", "aloe-body-lotion"]);
});

test("kind keeps only that type of item", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "hair", kind: "offer" })), ["hair-care-offer"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "skin", kind: "collection" })), ["dry-skin-set"]);
});

test("a category with no query lists what is in that category and below it", () => {
  assert.deepEqual(
    new Set(slugs(searchCatalog(catalog(), { query: "", categoryId: 3 }))),
    new Set(["aloe-body-lotion", "dry-skin-set"])
  );
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "serum", categoryId: 3 })), []);
});

test("no query, no category and no kind returns nothing rather than the whole catalog", () => {
  assert.deepEqual(searchCatalog(catalog(), { query: "  " }), []);
  assert.deepEqual(searchCatalog(catalog(), { query: "", kind: "any" }), []);
});

test("an empty query for one kind lists everything of that kind, so \"what offers do you have\" works", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "", kind: "offer" })), ["hair-care-offer"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "", kind: "collection" })), ["dry-skin-set"]);
  assert.equal(searchCatalog(catalog(), { query: "", kind: "product" }).length, 3);
});

test("results are capped: 8 by default, never more than 20", () => {
  const many = catalog();
  many.products = Array.from({ length: 25 }, (_, index) => product({
    slug: `mask-${index}`,
    name: { ar: `ماسك ${index}`, en: `Hair Mask ${index}` },
    categoryId: 1
  }));
  assert.equal(searchCatalog(many, { query: "mask" }).length, 8);
  assert.equal(searchCatalog(many, { query: "mask", limit: 2 }).length, 2);
  assert.equal(searchCatalog(many, { query: "mask", limit: 100 }).length, 20);
});

test("getCatalogItem gives a product's full details, sizes, its New and Bestseller marks, and very long text trimmed", () => {
  const item = getCatalogItem(catalog(), { type: "product", slug: "aloe-body-lotion" });
  assert.ok(item && item.type === "product");
  assert.deepEqual(item.name, { ar: "لوشن الصبار", en: "Aloe Body Lotion" });
  assert.deepEqual(item.category, { ar: "مرطبات", en: "Moisturizers" });
  assert.equal(item.description.en, "Deep moisture for dry skin.");
  assert.equal(item.howToUse.ar, "يوضع بعد الاستحمام");
  assert.equal(item.precautions.ar, "للاستخدام الخارجي فقط");
  // Texts are given almost whole (up to 2000 characters), so the model can answer from them.
  assert.equal(item.precautions.en.length, 2001);
  assert.ok(item.precautions.en.endsWith("…"));
  assert.equal(item.isBestseller, true);
  assert.equal(item.isNew, false);
  assert.deepEqual(item.sizes, [
    { size: "400ml", price: 250, inStock: true },
    { size: "200ml", price: 150, inStock: false }
  ]);
  assert.equal(item.price, 150);
  assert.equal(item.inStock, true);
});

test("getCatalogItem shows everything inside an offer or collection: each product's slug, name, size, quantity, own price and texts", () => {
  const offer = getCatalogItem(catalog(), { type: "offer", slug: "hair-care-offer" });
  assert.ok(offer && offer.type === "offer");
  assert.deepEqual(offer.items.map(({ slug, name, size, qty, price }) => ({ slug, name, size, qty, price })), [
    { slug: "shampoo-anti-dandruff", name: { ar: "شامبو ضد القشرة", en: "Anti-Dandruff Shampoo" }, size: "250ml", qty: 1, price: 200 },
    { slug: "hair-growth-serum", name: { ar: "سيروم إنبات الشعر", en: "Hair Growth Serum" }, size: "50ml", qty: 1, price: 300 }
  ]);
  assert.deepEqual(offer.items[0]!.ingredients, { ar: "زيت شجرة الشاي", en: "Zinc pyrithione, tea tree oil" });
  assert.deepEqual(offer.items[0]!.description, { ar: "يهدئ فروة الرأس", en: "Calms an itchy, flaky scalp." });

  const set = getCatalogItem(catalog(), { type: "collection", slug: "dry-skin-set" });
  assert.ok(set && set.type === "collection");
  assert.deepEqual(set.items[0]!.howToUse, { ar: "يوضع بعد الاستحمام", en: "Apply after a shower." });
  // Inside a bundle each product's texts are shorter, so a big bundle can't flood the model.
  assert.equal(set.items[0]!.precautions.en.length, 401);
  assert.equal(offer.price, 450);
  assert.equal(offer.inStock, true);
  assert.deepEqual(offer.category, { ar: "العناية بالشعر", en: "Hair Care" });

  const collection = getCatalogItem(catalog(), { type: "collection", slug: "dry-skin-set" });
  assert.ok(collection && collection.type === "collection");
  assert.equal(collection.inStock, false);
});

test("getCatalogItem returns null for an unknown slug or the wrong type", () => {
  assert.equal(getCatalogItem(catalog(), { type: "product", slug: "no-such-thing" }), null);
  assert.equal(getCatalogItem(catalog(), { type: "offer", slug: "aloe-body-lotion" }), null);
});

test("listCatalogCategories gives the tree as id, parent and both names", () => {
  assert.deepEqual(listCatalogCategories(catalog()), catalog().categories);
});

function withSale(): AssistantCatalog {
  const sale = catalog();
  const lotion = sale.products.find((row) => row.slug === "aloe-body-lotion")!;
  lotion.variants = [
    { id: 32, size: "400ml", price: 250, stock: 5 },
    { id: 31, size: "200ml", price: 120, originalPrice: 150, stock: 3 }
  ];
  sale.offers[0]!.originalPrice = 500;
  return sale;
}

test("a row on sale shows the price before the discount; a full-price row doesn't", () => {
  const [lotion] = searchCatalog(withSale(), { query: "aloe", kind: "product" });
  assert.equal(lotion?.price, 120);
  assert.equal(lotion?.originalPrice, 150);

  const [offer] = searchCatalog(withSale(), { query: "", kind: "offer" });
  assert.equal(offer?.originalPrice, 500);

  const [shampoo] = searchCatalog(withSale(), { query: "dandruff", kind: "product" });
  assert.equal(shampoo && "originalPrice" in shampoo, false);
});

test("onSale keeps only discounted items, and works with no query for \"what's on sale\"", () => {
  assert.deepEqual(
    new Set(slugs(searchCatalog(withSale(), { query: "", onSale: true }))),
    new Set(["aloe-body-lotion", "hair-care-offer"])
  );
  assert.deepEqual(slugs(searchCatalog(withSale(), { query: "hair", onSale: true })), ["hair-care-offer"]);
  assert.deepEqual(searchCatalog(catalog(), { query: "", onSale: true }), []);
});

test("getCatalogItem shows the price before the discount for sizes and bundles on sale", () => {
  const lotion = getCatalogItem(withSale(), { type: "product", slug: "aloe-body-lotion" });
  assert.ok(lotion && lotion.type === "product");
  assert.deepEqual(lotion.sizes, [
    { size: "400ml", price: 250, inStock: true },
    { size: "200ml", price: 120, originalPrice: 150, inStock: true }
  ]);
  assert.equal(lotion.originalPrice, 150);

  const offer = getCatalogItem(withSale(), { type: "offer", slug: "hair-care-offer" });
  assert.equal(offer?.originalPrice, 500);
});

test("a product with no precautions in either language is given as safe to use, so the model never says none are listed", () => {
  const shampoo = getCatalogItem(catalog(), { type: "product", slug: "shampoo-anti-dandruff" });
  assert.ok(shampoo && shampoo.type === "product");
  assert.deepEqual(shampoo.precautions, {
    ar: "لا توجد احتياطات خاصة، آمن للاستخدام حسب الطريقة الموضحة.",
    en: "No special precautions; safe to use as described."
  });

  const offer = getCatalogItem(catalog(), { type: "offer", slug: "hair-care-offer" });
  assert.ok(offer && offer.type === "offer");
  assert.deepEqual(offer.items[0]!.precautions, shampoo.precautions);

  // Precautions written in one language are kept as written, never replaced.
  const lotion = getCatalogItem(catalog(), { type: "product", slug: "aloe-body-lotion" });
  assert.ok(lotion && lotion.type === "product");
  assert.equal(lotion.precautions.ar, "للاستخدام الخارجي فقط");
});

test("getCatalogItem works out the saving on a sale, so a small model never does the sum", () => {
  const lotion = getCatalogItem(withSale(), { type: "product", slug: "aloe-body-lotion" });
  assert.equal(lotion?.saving, 30);
  const offer = getCatalogItem(withSale(), { type: "offer", slug: "hair-care-offer" });
  assert.equal(offer?.saving, 50);
  const shampoo = getCatalogItem(withSale(), { type: "product", slug: "shampoo-anti-dandruff" });
  assert.equal(shampoo && "saving" in shampoo, false);
});

test("getCatalogItem names the offers and collections a product is part of", () => {
  const shampoo = getCatalogItem(withSale(), { type: "product", slug: "shampoo-anti-dandruff" });
  assert.ok(shampoo && shampoo.type === "product");
  assert.deepEqual(shampoo.includedIn, [{
    type: "offer",
    slug: "hair-care-offer",
    name: { ar: "عرض العناية بالشعر", en: "Hair Care Offer" },
    price: 450,
    originalPrice: 500,
    inStock: true
  }]);
  const lotion = getCatalogItem(withSale(), { type: "product", slug: "aloe-body-lotion" });
  assert.ok(lotion && lotion.type === "product");
  assert.deepEqual(lotion.includedIn.map((ref) => [ref.type, ref.slug]), [["collection", "dry-skin-set"]]);
});

test("an offer or collection is found by the products inside it, and on an equal match comes before the product", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "dandruff" })), ["hair-care-offer", "shampoo-anti-dandruff"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "قشرة" })), ["hair-care-offer", "shampoo-anti-dandruff"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "aloe" })), ["dry-skin-set", "aloe-body-lotion"]);
});

test("a stronger product match still ranks above an offer that only shares a weaker word", () => {
  // "itchy" is only in the shampoo's description; the offer holds the shampoo but is not found by its description.
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "itchy" })), ["shampoo-anti-dandruff"]);
});

test("how to use and precautions are searched too", () => {
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "shower", kind: "product" })), ["aloe-body-lotion"]);
  assert.deepEqual(slugs(searchCatalog(catalog(), { query: "الاستخدام الخارجي", kind: "product" })), ["aloe-body-lotion"]);
});
