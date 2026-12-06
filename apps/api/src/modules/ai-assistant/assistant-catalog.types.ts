/** The read-only slice of the shop the assistant's tools search: only what a shopper could buy right now, with live prices. Loaded once per chat request so repeated tool calls don't re-query the database. */

export type LocalizedText = { ar: string; en: string };

export type AssistantCategory = {
  id: number;
  parentId: number | null;
  name: LocalizedText;
};

export type AssistantVariant = {
  id: number;
  size: string;
  /** The selling price after any live discount. */
  price: number;
  /** The price before a live discount; only present while the size is on sale. */
  originalPrice?: number;
  stock: number;
};

export type AssistantProduct = {
  id: number;
  slug: string;
  name: LocalizedText;
  categoryId: number;
  keywords: string[];
  description: LocalizedText;
  ingredients: LocalizedText;
  howToUse: LocalizedText;
  /** Shown to shoppers as Precautions (احتياطات). */
  warnings: LocalizedText;
  /** Marked New in the shop. */
  isNew?: boolean;
  /** Marked Bestseller in the shop. */
  isBestseller?: boolean;
  variants: AssistantVariant[];
};

export type AssistantBundle = {
  id: number;
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  categoryId: number | null;
  /** The selling price after any live discount. */
  price: number;
  /** What its items cost bought separately, when that is more than its price. */
  originalPrice?: number;
  /** How many whole bundles the stock of its items allows. */
  stock: number;
  items: Array<{ variantId: number; qty: number }>;
};

export type AssistantCatalog = {
  categories: AssistantCategory[];
  /** In storefront order. */
  products: AssistantProduct[];
  offers: AssistantBundle[];
  collections: AssistantBundle[];
};
