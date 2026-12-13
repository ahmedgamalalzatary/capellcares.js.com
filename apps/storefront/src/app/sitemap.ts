import type { MetadataRoute } from "next";
import { languages, type Language } from "@capella/shared";
import { buildCategoryPath, isListedCategory } from "@/shared/lib/category-links";
import { absoluteUrl, localizePath } from "@/server/seo";
import { loadSitemapData } from "@/server/storefront-static-data";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { products, categories, offers, collections } = await loadSitemapData();

  const productEntries = products
    .filter((product) => product.status === "active" && !product.deletedAt)
    .flatMap((product) =>
      languages.map((lang) => ({
        url: absoluteUrl(localizePath(lang as Language, `/products/${product.slug}`))
      }))
    );

  const categoryEntries = categories
    .filter(isListedCategory)
    .flatMap((category) =>
      languages.map((lang) => ({
        url: absoluteUrl(localizePath(lang as Language, buildCategoryPath(category)))
      }))
    );

  const offerEntries = offers
    .filter((offer) => offer.status === "active" && !offer.deletedAt)
    .flatMap((offer) =>
      languages.map((lang) => ({
        url: absoluteUrl(localizePath(lang as Language, `/offers/${offer.slug}`))
      }))
    );

  const collectionEntries = collections
    .filter((collection) => collection.status === "active" && collection.visibility === "visible" && !collection.deletedAt)
    .flatMap((collection) =>
      languages.map((lang) => ({
        url: absoluteUrl(localizePath(lang as Language, `/collections/${collection.slug}`))
      }))
    );

  const staticEntries = languages.flatMap((lang) => {
    const locale = lang as Language;
    return [
      { url: absoluteUrl(localizePath(locale)) },
      { url: absoluteUrl(localizePath(locale, "/products")) },
      { url: absoluteUrl(localizePath(locale, "/offers")) },
      { url: absoluteUrl(localizePath(locale, "/collections")) },
      { url: absoluteUrl(localizePath(locale, "/contact")) }
    ];
  });

  return [...staticEntries, ...categoryEntries, ...productEntries, ...offerEntries, ...collectionEntries];
}
