import { Suspense } from "react";
import type { Metadata } from "next";
import { getDict } from "@capella/shared";
import { AdviceSection } from "@/features/products/components/advice-section";
import { ProductGrid } from "@/features/catalog/components/grid/product-grid";
import { ProductGridFromUrl } from "@/features/catalog/components/grid/product-grid-from-url";
import { Breadcrumb } from "@/shared/components/breadcrumb";
import { fetchAdvices, fetchCategories, fetchProducts } from "@/infrastructure/api/client";
import { resolveStorefrontLang } from "@/server/storefront-page-context";
import { buildProductsMetadata } from "@/server/seo";

export async function generateMetadata({
  params
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const lang = await resolveStorefrontLang(params);
  return buildProductsMetadata(lang);
}

/** All products. The search text and category in the URL (?q=, ?categoryId=) are applied in the browser, so every filtered URL is served from this one cached page; the server-rendered HTML always carries the full, unfiltered list. */
export default async function ProductsPage({
  params
}: {
  params: Promise<{ lang: string }>;
}) {
  const lang = await resolveStorefrontLang(params);
  const dict = getDict(lang);

  const [categories, products, advices] = await Promise.all([
    fetchCategories({ lang }),
    fetchProducts({ lang }),
    fetchAdvices({ lang })
  ]);
  const activeProducts = products.filter((p) => p.status === "active");
  const gridProps = {
    products: activeProducts,
    categories: categories.filter((c) => !c.deletedAt),
    lang,
    dict
  };

  return (
    <main className="container">
      <Breadcrumb
        items={[
          { label: dict.common.breadcrumbHome, href: `/${lang}/shop` },
          { label: dict.nav.products }
        ]}
      />
      <header className="page-head uppercase">
        <h1>{dict.nav.allProducts}</h1>
      </header>
      <Suspense fallback={<ProductGrid {...gridProps} />}>
        <ProductGridFromUrl {...gridProps} />
      </Suspense>
      <AdviceSection advices={advices} lang={lang} dict={dict} />
    </main>
  );
}
