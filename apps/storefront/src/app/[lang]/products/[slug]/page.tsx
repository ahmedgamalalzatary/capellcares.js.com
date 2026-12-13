import type { Metadata } from "next";
import { pickLang } from "@capella/shared";
import { ProductDetail } from "@/features/products/components/product-detail";
import { Breadcrumb } from "@/shared/components/breadcrumb";
import { buildCategoryHref } from "@/shared/lib/category-links";
import { buildSetOptions } from "@/features/products/lib/complete-set";
import {
  fetchProductBySlug,
  fetchProductDetailBySlug,
  fetchCategories,
  fetchCollections,
  fetchOffers,
  fetchProducts,
  getCategoryById,
  getCategoryPath,
  getOffersForProduct
} from "@/infrastructure/api/client";
import { requireStorefrontValue, resolveStorefrontSlugPageContext, StorefrontJsonLd } from "@/server/storefront-detail-page";
import { breadcrumbJsonLd, buildProductMetadata, productJsonLd } from "@/server/seo";

export async function generateMetadata({
  params
}: {
  params: Promise<{ lang: string; slug: string }>;
}): Promise<Metadata> {
  const { lang, slug } = await resolveStorefrontSlugPageContext(params);
  const product = requireStorefrontValue(
    await fetchProductBySlug(slug, { lang }),
    (candidate) => !candidate || candidate.status !== "active" || Boolean(candidate.deletedAt)
  );
  const categories = await fetchCategories({ lang });
  const category = getCategoryById(categories, product.categoryId);
  const path = category ? getCategoryPath(categories, category.id) : [];
  return buildProductMetadata(lang, product, category, path);
}

export default async function ProductDetailsPage({
  params
}: {
  params: Promise<{ lang: string; slug: string }>;
}) {
  const { lang, slug, dict } = await resolveStorefrontSlugPageContext(params);
  const product = requireStorefrontValue(
    await fetchProductDetailBySlug(slug, { lang }),
    (candidate) => !candidate || candidate.status !== "active" || Boolean(candidate.deletedAt)
  );
  const sizes = new Set(product.variants.filter(item => item.stock > 0).map(item => item.id));
  const [categories, allOffers, allProducts, collections] = await Promise.all([
    fetchCategories({ lang }),
    fetchOffers({ lang }),
    fetchProducts({ lang }),
    sizes.size ? fetchCollections({ lang }).catch(() => []) : []
  ]);
  const category = getCategoryById(categories, product.categoryId);
  const path = category ? getCategoryPath(categories, category.id) : [];
  const offers = getOffersForProduct(allOffers, allProducts, product.id);
  const matching = collections.filter(collection => collection.items.some(item => sizes.has(item.variantId)));

  return (
    <main className="container">
      <StorefrontJsonLd payloads={[
        breadcrumbJsonLd([
          { name: dict.common.breadcrumbHome, url: `/${lang}/shop` },
          { name: dict.nav.products, url: `/${lang}/products` },
          ...path.map((c) => ({
            name: pickLang(c.name, lang),
            url: buildCategoryHref(lang, c)
          })),
          { name: pickLang(product.name, lang) }
        ]),
        productJsonLd(lang, product, category)
      ]} />
      <Breadcrumb
        items={[
          { label: dict.common.breadcrumbHome, href: `/${lang}/shop` },
          { label: dict.nav.products, href: `/${lang}/products` },
          ...path.map((c) => ({
            label: pickLang(c.name, lang),
            href: buildCategoryHref(lang, c)
          })),
          { label: pickLang(product.name, lang) }
        ]}
      />
      <ProductDetail
        product={product}
        offers={offers}
        setOptions={matching.length ? buildSetOptions(allProducts, matching, lang) : []}
        lang={lang}
        dict={dict}
        categoryName={category ? pickLang(category.name, lang) : undefined}
        relatedItems={product.relatedItems ?? []}
      />
    </main>
  );
}

export function generateStaticParams() {
  return [];
}
