import type { Metadata } from "next";
import { pickLang, type Category, type Language } from "@capella/shared";
import { Breadcrumb } from "@/shared/components/breadcrumb";
import { CategoryPageContent } from "@/features/products/components/category-page-content";
import { CategoryComingSoon } from "@/features/products/components/category-coming-soon";
import { buildCategoryHref, isListedCategory, parseCategoryParam } from "@/shared/lib/category-links";
import {
  fetchCategories,
  fetchProducts,
  getCategoryById,
  getCategoryBySlug,
  getCategoryPath
} from "@/infrastructure/api/client";
import { requireStorefrontValue, resolveStorefrontSlugPageContext, StorefrontJsonLd } from "@/server/storefront-detail-page";
import { buildCategoryMetadata, breadcrumbJsonLd } from "@/server/seo";

/** The category a path segment names: `<slug>-<id>` when the id's category has that slug, otherwise an old bare-slug link, which only resolves while that slug is unique. */
function resolveCategory(categories: Category[], param: string) {
  const { slug, id } = parseCategoryParam(param);
  if (id != null) {
    const byId = getCategoryById(categories, id);
    if (byId?.slug === slug) {
      return byId;
    }
  }
  return getCategoryBySlug(categories, param);
}

async function loadCategoryPage(lang: Language, param: string) {
  const categories = await fetchCategories({ lang });
  const category = requireStorefrontValue(resolveCategory(categories, param));
  const products = await fetchProducts({ lang, category: category.slug, categoryId: String(category.id) });
  return { categories, category, products, path: getCategoryPath(categories, category.id) };
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ lang: string; slug: string }>;
}): Promise<Metadata> {
  const { lang, slug } = await resolveStorefrontSlugPageContext(params);
  const { category, products, path } = await loadCategoryPage(lang, slug);
  return buildCategoryMetadata(lang, category, path, products.filter((p) => p.status === "active").length);
}

export default async function CategoryPage({
  params
}: {
  params: Promise<{ lang: string; slug: string }>;
}) {
  const { lang, slug, dict } = await resolveStorefrontSlugPageContext(params);
  const { categories, category, products, path } = await loadCategoryPage(lang, slug);
  const categoryName = pickLang(category.name, lang);
  const subCats = categories.filter((c) => c.parentId === category.id && isListedCategory(c));
  const subtreeCategoryIds = new Set<number>([category.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const candidate of categories) {
      if (!candidate.deletedAt && candidate.parentId != null && subtreeCategoryIds.has(candidate.parentId) && !subtreeCategoryIds.has(candidate.id)) {
        subtreeCategoryIds.add(candidate.id);
        changed = true;
      }
    }
  }
  const subtreeCategories = categories.filter((candidate) => isListedCategory(candidate) && subtreeCategoryIds.has(candidate.id));

  return (
    <main className="container">
      <StorefrontJsonLd payloads={[
        breadcrumbJsonLd([
          { name: dict.common.breadcrumbHome, url: `/${lang}/shop` },
          { name: dict.nav.products, url: `/${lang}/products` },
          ...path.map((c, i) => ({
            name: pickLang(c.name, lang),
            url: i === path.length - 1 ? undefined : buildCategoryHref(lang, c)
          }))
        ])
      ]} />
      <Breadcrumb
        items={[
          { label: dict.common.breadcrumbHome, href: `/${lang}/shop` },
          { label: dict.nav.products, href: `/${lang}/products` },
          ...path.map((c, i) => ({
            label: pickLang(c.name, lang),
            href: i === path.length - 1 ? undefined : buildCategoryHref(lang, c)
          }))
        ]}
      />
      <header className="page-head uppercase">
        <h1>{categoryName}</h1>
      </header>
      {/* An empty category is left out of every menu; reached by an old link or a search engine, it says "coming soon" rather than showing an empty grid. */}
      {category.hasProducts === false ? (
        <CategoryComingSoon lang={lang} dict={dict} />
      ) : (
        <CategoryPageContent
          category={category}
          subCats={subCats}
          products={products}
          lang={lang}
          dict={dict}
          categories={subtreeCategories}
          categoryLookupCategories={categories}
        />
      )}
    </main>
  );
}

// Category pages are built on first visit and then served from the page cache.
export function generateStaticParams() {
  return [];
}
