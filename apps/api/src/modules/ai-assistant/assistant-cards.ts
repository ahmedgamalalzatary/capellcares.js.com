import type { Language } from "@capella/shared";
import { listStorefrontCollections } from "../catalog/collections/collections.service.js";
import { listStorefrontOffers } from "../catalog/offers/offers.service.js";
import { listStorefrontProducts } from "../catalog/products/products.service.js";
import { attachRatings } from "../catalog/review-data.js";
import type { AssistantPicks } from "./assistant-chat.service.js";

/** Keeps the model's order and drops any slug the shop does not list right now, so an invented or stale pick never becomes a card. */
function pickBySlug<T extends { slug: string }>(items: T[], slugs: string[]): T[] {
  const bySlug = new Map(items.map((item) => [item.slug, item]));
  return slugs.flatMap((slug) => {
    const item = bySlug.get(slug);
    return item ? [item] : [];
  });
}

/** The cards under a reply, in the same shapes (live price, stock, rating) the storefront listings return. */
export async function buildAssistantCards(lang: Language, picks: AssistantPicks) {
  const [products, offers, collections] = await Promise.all([
    picks.products.length > 0 ? listStorefrontProducts({ lang }) : Promise.resolve([]),
    picks.offers.length > 0 ? listStorefrontOffers(lang).then((items) => attachRatings("offer", items)) : Promise.resolve([]),
    picks.collections.length > 0 ? listStorefrontCollections(lang) : Promise.resolve([])
  ]);
  return {
    products: pickBySlug(products, picks.products),
    offers: pickBySlug(offers, picks.offers),
    collections: pickBySlug(collections, picks.collections)
  };
}
