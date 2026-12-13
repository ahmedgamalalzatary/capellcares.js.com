import type { Metadata } from "next";
import { getDict } from "@capella/shared";
import { ProductGrid } from "@/features/catalog/components/grid/product-grid";
import { Breadcrumb } from "@/shared/components/breadcrumb";
import { fetchCategories, fetchProducts } from "@/infrastructure/api/client";
import { resolveStorefrontLang } from "@/server/storefront-page-context";

export async function generateMetadata({
  params
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const lang = await resolveStorefrontLang(params);
  const dict = getDict(lang);
  return { title: dict.nav.bestsellers };
}

export default async function BestsellersPage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = await resolveStorefrontLang(params);
  const dict = getDict(lang);

  let products: Awaited<ReturnType<typeof fetchProducts>> = [];
  let categories: Awaited<ReturnType<typeof fetchCategories>> = [];
  try {
    products = await fetchProducts({ lang });
  } catch (error) {
    console.error("Failed to load bestsellers products", error);
  }
  try {
    categories = await fetchCategories({ lang });
  } catch (error) {
    console.error("Failed to load bestsellers categories", error);
  }
  const bestsellers = products.filter((p) => p.status === "active" && !p.deletedAt && p.isBestseller);

  return (
    <main className="container">
      <Breadcrumb
        items={[
          { label: dict.common.breadcrumbHome, href: `/${lang}/shop` },
          { label: dict.nav.bestsellers }
        ]}
      />
      <header className="page-head uppercase">
        <h1>{dict.shop.bestsellers}</h1>
      </header>

      <ProductGrid
        products={bestsellers}
        categories={categories.filter((c) => !c.deletedAt)}
        lang={lang}
        dict={dict}
      />
    </main>
  );
}
