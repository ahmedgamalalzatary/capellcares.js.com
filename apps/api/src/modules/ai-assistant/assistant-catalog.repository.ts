import { inArray } from "drizzle-orm";
import { getEffectiveVariantPrice } from "@capella/shared";
import { products } from "@capella/database/drizzle/schema";
import { db } from "@capella/database/src/db";
import { buildLineage, collectCategoryIdsWithProducts } from "../catalog/categories/category-tree.js";
import { listCategoriesRepo, listVisibleProductCategoryIdsRepo } from "../catalog/categories/category.repository.js";
import { listStorefrontCollections } from "../catalog/collections/collections.service.js";
import { listStorefrontOffers } from "../catalog/offers/offers.service.js";
import { findVisibleProducts } from "../catalog/products/product.repository.js";
import { createCatalogCache } from "./assistant-catalog.cache.js";
import type { AssistantBundle, AssistantCatalog, LocalizedText } from "./assistant-catalog.types.js";

/** Stock sold through orders doesn't clear the cache, so this is how stale a search row's "in stock" can be. Cards are always built fresh. */
const CATALOG_CACHE_TTL_MS = 60_000;

/** The storefront listing leaves product texts out, so they are read separately for the assistant to search and describe. */
async function loadProductTextsRepo(productIds: number[]) {
  if (productIds.length === 0) return new Map<number, Record<"description" | "ingredients" | "howToUse" | "warnings", LocalizedText>>();
  const rows = await db
    .select({
      id: products.id,
      arDescription: products.arDescription,
      enDescription: products.enDescription,
      arIngredients: products.arIngredients,
      enIngredients: products.enIngredients,
      arHowToUse: products.arHowToUse,
      enHowToUse: products.enHowToUse,
      arWarnings: products.arWarnings,
      enWarnings: products.enWarnings
    })
    .from(products)
    .where(inArray(products.id, productIds));
  return new Map(rows.map((row) => [row.id, {
    description: { ar: row.arDescription ?? "", en: row.enDescription ?? "" },
    ingredients: { ar: row.arIngredients ?? "", en: row.enIngredients ?? "" },
    howToUse: { ar: row.arHowToUse ?? "", en: row.enHowToUse ?? "" },
    warnings: { ar: row.arWarnings ?? "", en: row.enWarnings ?? "" }
  }]));
}

const emptyText: LocalizedText = { ar: "", en: "" };

function toBundle(bundle: {
  id: number;
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  categoryId: number | null;
  price: number;
  originalTotal: number;
  stock: number;
  items: Array<{ variantId: number; qty: number }>;
}): AssistantBundle {
  return {
    id: bundle.id,
    slug: bundle.slug,
    name: bundle.name,
    description: bundle.description,
    categoryId: bundle.categoryId,
    price: bundle.price,
    ...(bundle.originalTotal > bundle.price ? { originalPrice: bundle.originalTotal } : {}),
    stock: bundle.stock,
    items: bundle.items.map((item) => ({ variantId: item.variantId, qty: item.qty }))
  };
}

/**
 * Everything a shopper could buy right now, through the same visibility, pricing and stock rules as the storefront listings, so the assistant can never offer more than the shop shows.
 * Categories are kept when something buyable sits in them or beneath them.
 */
export async function loadAssistantCatalog(): Promise<AssistantCatalog> {
  const [productRows, offerRows, collectionRows, categoryRows, productCategoryIds] = await Promise.all([
    findVisibleProducts({ lang: "ar" }),
    listStorefrontOffers("ar"),
    listStorefrontCollections("ar"),
    listCategoriesRepo(false, "erp"),
    listVisibleProductCategoryIdsRepo()
  ]);
  const textsByProductId = await loadProductTextsRepo(productRows.map((row) => row.id));

  const offers = offerRows.map(toBundle);
  const collections = collectionRows.map(toBundle);

  const listedCategoryIds = collectCategoryIdsWithProducts(productCategoryIds, categoryRows);
  for (const bundle of [...offers, ...collections]) {
    for (const category of buildLineage(bundle.categoryId, categoryRows)) listedCategoryIds.add(category.id);
  }

  return {
    categories: categoryRows
      .filter((category) => listedCategoryIds.has(category.id))
      .map((category) => ({ id: category.id, parentId: category.parentId, name: { ar: category.arName, en: category.enName } })),
    products: productRows.map((product) => {
      const texts = textsByProductId.get(product.id);
      return {
        id: product.id,
        slug: product.slug,
        name: product.name,
        categoryId: product.categoryId,
        keywords: product.keywords,
        description: texts?.description ?? emptyText,
        ingredients: texts?.ingredients ?? emptyText,
        howToUse: texts?.howToUse ?? emptyText,
        warnings: texts?.warnings ?? emptyText,
        isNew: product.isNew,
        isBestseller: product.isBestseller,
        variants: product.variants.map((variant) => {
          const price = getEffectiveVariantPrice({ price: variant.price, discount: variant.discount });
          return {
            id: variant.id,
            size: variant.size,
            price,
            ...(variant.price > price ? { originalPrice: variant.price } : {}),
            stock: variant.stock
          };
        })
      };
    }),
    offers,
    collections
  };
}

const catalogCache = createCatalogCache({ load: loadAssistantCatalog, ttlMs: CATALOG_CACHE_TTL_MS });

/** The catalog for the chat: loaded at most once a minute, and again right after the ERP changes it. */
export const getAssistantCatalog = () => catalogCache.get();

/** Called whenever the ERP changes products, offers, collections or discounts. */
export const clearAssistantCatalogCache = () => catalogCache.clear();
