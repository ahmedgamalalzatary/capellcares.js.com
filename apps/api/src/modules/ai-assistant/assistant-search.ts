import { buildLineage, collectBranchIds } from "../catalog/categories/category-tree.js";
import type {
  AssistantBundle,
  AssistantCatalog,
  AssistantCategory,
  AssistantProduct,
  LocalizedText
} from "./assistant-catalog.types.js";
import { queryTerms } from "./assistant-search-terms.js";
import { normalizeSearchText } from "./assistant-search-text.js";

export type CatalogItemType = "product" | "offer" | "collection";

export type CatalogSearchRow = {
  type: CatalogItemType;
  slug: string;
  name: LocalizedText;
  category: LocalizedText | null;
  price: number;
  /** The price before the discount; only present while the item is on sale. */
  originalPrice?: number;
  inStock: boolean;
};

export type CatalogSearchInput = {
  query: string;
  kind?: CatalogItemType | "any";
  categoryId?: number;
  /** Only items on sale (a discounted size, or a bundle priced below its items). */
  onSale?: boolean;
  limit?: number;
};

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 20;
/** Long free text is cut so one item can't flood the model's context. */
const MAX_TEXT_LENGTH = 800;

// Field weights: a word found in the name or keywords says more about an item than one found in its category, and much more than one buried in its description.
const NAME_WEIGHT = 3;
const CATEGORY_WEIGHT = 2;
const TEXT_WEIGHT = 1;

export { normalizeSearchText };

/** `compact` is the text with spaces and hyphens removed, so "hairfall" meets "hair fall" and "antidandruff" meets "anti-dandruff". */
type WeightedField = { text: string; compact: string; weight: number };

const compact = (text: string) => text.replace(/[\s-]+/g, "");

function field(text: string, weight: number): WeightedField {
  const normalized = normalizeSearchText(text);
  return { text: normalized, compact: compact(normalized), weight };
}

function localizedFields(texts: LocalizedText[], weight: number): WeightedField[] {
  return texts.flatMap((text) => [text.ar, text.en]).filter(Boolean).map((text) => field(text, weight));
}

function fieldMatches(field: WeightedField, alternatives: string[]): boolean {
  return alternatives.some((alternative) => field.text.includes(alternative) || field.compact.includes(compact(alternative)));
}

/** How many query terms the item covers, and how strongly. */
function scoreFields(terms: string[][], fields: WeightedField[]) {
  let covered = 0;
  let score = 0;
  for (const alternatives of terms) {
    const best = fields.reduce((max, field) => (field.weight > max && fieldMatches(field, alternatives) ? field.weight : max), 0);
    if (best > 0) {
      covered += 1;
      score += best;
    }
  }
  return { covered, score };
}

function categoryOf(catalog: AssistantCatalog, categoryId: number | null): LocalizedText | null {
  const category = catalog.categories.find((row) => row.id === categoryId);
  return category ? category.name : null;
}

function categoryLineageNames(catalog: AssistantCatalog, categoryId: number | null): LocalizedText[] {
  return buildLineage(categoryId, catalog.categories).map((category) => category.name);
}

/** The cheapest size: its price, and its price before the discount when it is on sale. */
function lowestPrice(product: AssistantProduct): { price: number; originalPrice?: number } {
  const cheapest = product.variants.reduce<AssistantProduct["variants"][number] | null>(
    (best, variant) => (best == null || variant.price < best.price ? variant : best),
    null
  );
  if (!cheapest) return { price: 0 };
  return { price: cheapest.price, ...withOriginal(cheapest.price, cheapest.originalPrice) };
}

function withOriginal(price: number, originalPrice: number | undefined): { originalPrice?: number } {
  return originalPrice != null && originalPrice > price ? { originalPrice } : {};
}

function productInStock(product: AssistantProduct): boolean {
  return product.variants.some((variant) => variant.stock > 0);
}

type Candidate = { row: CatalogSearchRow; fields: WeightedField[]; categoryId: number | null; order: number; onSale: boolean };

function productCandidates(catalog: AssistantCatalog): Candidate[] {
  return catalog.products.map((product, order) => ({
    order,
    categoryId: product.categoryId,
    onSale: product.variants.some((variant) => withOriginal(variant.price, variant.originalPrice).originalPrice != null),
    row: {
      type: "product",
      slug: product.slug,
      name: product.name,
      category: categoryOf(catalog, product.categoryId),
      ...lowestPrice(product),
      inStock: productInStock(product)
    },
    fields: [
      ...localizedFields([product.name], NAME_WEIGHT),
      ...product.keywords.map((keyword) => field(keyword, NAME_WEIGHT)),
      ...localizedFields(categoryLineageNames(catalog, product.categoryId), CATEGORY_WEIGHT),
      ...localizedFields([product.description, product.ingredients], TEXT_WEIGHT)
    ]
  }));
}

function bundleCandidates(catalog: AssistantCatalog, type: "offer" | "collection", bundles: AssistantBundle[], offset: number): Candidate[] {
  return bundles.map((bundle, index) => ({
    order: offset + index,
    categoryId: bundle.categoryId,
    onSale: withOriginal(bundle.price, bundle.originalPrice).originalPrice != null,
    row: {
      type,
      slug: bundle.slug,
      name: bundle.name,
      category: categoryOf(catalog, bundle.categoryId),
      price: bundle.price,
      ...withOriginal(bundle.price, bundle.originalPrice),
      inStock: bundle.stock > 0
    },
    fields: [
      ...localizedFields([bundle.name], NAME_WEIGHT),
      ...localizedFields(categoryLineageNames(catalog, bundle.categoryId), CATEGORY_WEIGHT),
      ...localizedFields([bundle.description], TEXT_WEIGHT)
    ]
  }));
}

/**
 * Word search over names, keywords, category names (with their parents), descriptions and ingredients, in both languages.
 * Only items covering the most query words are kept, ranked by how strongly they match, then by storefront order — so "hair care" returns hair items, not every item that merely says "care".
 */
export function searchCatalog(catalog: AssistantCatalog, input: CatalogSearchInput): CatalogSearchRow[] {
  const terms = queryTerms(input.query);
  const kind = input.kind ?? "any";
  // An empty query lists a category, one kind ("what offers do you have") or what is on sale, but never the whole catalog at once.
  if (terms.length === 0 && input.categoryId == null && kind === "any" && !input.onSale) return [];

  const limit = Math.min(Math.max(1, input.limit ?? DEFAULT_LIMIT), MAX_LIMIT);
  const branch = input.categoryId == null ? null : new Set(collectBranchIds(input.categoryId, catalog.categories));

  const candidates = [
    ...(kind === "any" || kind === "product" ? productCandidates(catalog) : []),
    ...(kind === "any" || kind === "offer" ? bundleCandidates(catalog, "offer", catalog.offers, catalog.products.length) : []),
    ...(kind === "any" || kind === "collection"
      ? bundleCandidates(catalog, "collection", catalog.collections, catalog.products.length + catalog.offers.length)
      : [])
  ]
    .filter((candidate) => branch == null || (candidate.categoryId != null && branch.has(candidate.categoryId)))
    .filter((candidate) => !input.onSale || candidate.onSale);

  const scored = candidates.map((candidate) => ({ candidate, ...scoreFields(terms, candidate.fields) }));
  const matched = terms.length === 0 ? scored : scored.filter((entry) => entry.covered > 0);
  const bestCoverage = Math.max(0, ...matched.map((entry) => entry.covered));

  return matched
    .filter((entry) => entry.covered === bestCoverage)
    .sort((a, b) => b.score - a.score || a.candidate.order - b.candidate.order)
    .slice(0, limit)
    .map((entry) => entry.candidate.row);
}

function trimText(value: string): string {
  return value.length > MAX_TEXT_LENGTH ? `${value.slice(0, MAX_TEXT_LENGTH)}…` : value;
}

function trimLocalized(text: LocalizedText): LocalizedText {
  return { ar: trimText(text.ar), en: trimText(text.en) };
}

export type CatalogProductDetails = CatalogSearchRow & {
  type: "product";
  description: LocalizedText;
  ingredients: LocalizedText;
  howToUse: LocalizedText;
  precautions: LocalizedText;
  sizes: Array<{ size: string; price: number; originalPrice?: number; inStock: boolean }>;
};

export type CatalogBundleDetails = CatalogSearchRow & {
  type: "offer" | "collection";
  description: LocalizedText;
  items: Array<{ name: LocalizedText; size: string; qty: number }>;
};

function bundleItems(catalog: AssistantCatalog, bundle: AssistantBundle) {
  const variants = new Map(
    catalog.products.flatMap((product) => product.variants.map((variant) => [variant.id, { product, variant }] as const))
  );
  return bundle.items.flatMap((item) => {
    const match = variants.get(item.variantId);
    // An item whose product is no longer on sale can't be described; the bundle's own stock already accounts for it.
    return match ? [{ name: match.product.name, size: match.variant.size, qty: item.qty }] : [];
  });
}

/** One item's full details, or null when the shop doesn't sell that slug as that type. */
export function getCatalogItem(
  catalog: AssistantCatalog,
  input: { type: CatalogItemType; slug: string }
): CatalogProductDetails | CatalogBundleDetails | null {
  if (input.type === "product") {
    const product = catalog.products.find((row) => row.slug === input.slug);
    if (!product) return null;
    return {
      type: "product",
      slug: product.slug,
      name: product.name,
      category: categoryOf(catalog, product.categoryId),
      ...lowestPrice(product),
      inStock: productInStock(product),
      description: trimLocalized(product.description),
      ingredients: trimLocalized(product.ingredients),
      howToUse: trimLocalized(product.howToUse),
      precautions: trimLocalized(product.warnings),
      sizes: product.variants.map((variant) => ({
        size: variant.size,
        price: variant.price,
        ...withOriginal(variant.price, variant.originalPrice),
        inStock: variant.stock > 0
      }))
    };
  }

  const bundles = input.type === "offer" ? catalog.offers : catalog.collections;
  const bundle = bundles.find((row) => row.slug === input.slug);
  if (!bundle) return null;
  return {
    type: input.type,
    slug: bundle.slug,
    name: bundle.name,
    category: categoryOf(catalog, bundle.categoryId),
    price: bundle.price,
    ...withOriginal(bundle.price, bundle.originalPrice),
    inStock: bundle.stock > 0,
    description: trimLocalized(bundle.description),
    items: bundleItems(catalog, bundle)
  };
}

export function listCatalogCategories(catalog: AssistantCatalog): AssistantCategory[] {
  return catalog.categories;
}
