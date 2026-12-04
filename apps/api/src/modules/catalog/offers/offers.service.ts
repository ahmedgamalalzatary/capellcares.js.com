import type { Language } from "@capella/shared";
import { computeBundleInventoryFromMap, loadBundleVariantMap } from "../../inventory/bundle-inventory.js";
import { listVisibleOffersRepo } from "./offer.repository.js";
import { toStorefrontOffer } from "./offers.mapper.js";

/** The offers a shopper can buy, priced and stocked exactly as the storefront shows them (ratings are attached by the caller that needs them). */
export async function listStorefrontOffers(lang: Language = "ar") {
  const offers = await listVisibleOffersRepo(lang);
  const variantMap = await loadBundleVariantMap(offers);
  return offers.map((offer) => {
    const inventory = computeBundleInventoryFromMap(offer.items, variantMap);
    return toStorefrontOffer({ ...offer, stock: inventory.stock }, inventory.originalTotal);
  });
}
