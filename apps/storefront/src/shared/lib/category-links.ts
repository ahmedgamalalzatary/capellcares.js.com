import type { Language } from "@capella/shared";

/** Whether shoppers are shown this category in menus, filters, search and the sitemap: not deleted, and not empty. A category with no visible product stays reachable by link, where its page says "coming soon". */
export function isListedCategory(category: { deletedAt?: string | null; hasProducts?: boolean }) {
  return !category.deletedAt && category.hasProducts !== false;
}

type CategoryLinkable = {
  id?: number;
  slug: string;
};

/** A category's path without the language: `/category/<slug>-<id>`. Slugs repeat across branches (one per parent), so the id rides in the path rather than a query string — a query string would keep the page out of the page cache. */
export function buildCategoryPath(category: CategoryLinkable) {
  return category.id == null ? `/category/${category.slug}` : `/category/${category.slug}-${category.id}`;
}

export function buildCategoryHref(lang: Language, category: CategoryLinkable) {
  return `/${lang}${buildCategoryPath(category)}`;
}

/** Splits a category path segment into its slug and trailing id. A slug can end in digits itself ("spf-50"), so the caller must check the id's category really has this slug before trusting it. */
export function parseCategoryParam(param: string): { slug: string; id?: number } {
  const match = /^(.+)-(\d+)$/.exec(param);
  return match ? { slug: match[1], id: Number(match[2]) } : { slug: param };
}
