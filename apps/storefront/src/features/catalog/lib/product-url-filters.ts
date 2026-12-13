import type { Category } from "@capella/shared";
import { getCategoryBySlug } from "@/infrastructure/api/client/selectors";

/** The search text and category a products-list URL asks for (`?q=`, `?categoryId=`, or the older `?category=<slug>`). Read in the browser, so every filtered URL is served by the same cached page. A duplicate slug or unknown id applies no category rather than guessing a branch. */
export function resolveProductUrlFilters(params: URLSearchParams, categories: Category[]) {
  const initialSearch = params.get("q") ?? "";
  const rawId = params.get("categoryId");
  const byId = rawId && /^\d+$/.test(rawId)
    ? categories.find((category) => category.id === Number(rawId) && !category.deletedAt)
    : undefined;
  const slug = params.get("category");
  const category = byId ?? (slug ? getCategoryBySlug(categories, slug) : undefined);
  return { initialSearch, initialCategory: category?.id };
}
