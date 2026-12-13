import type { Metadata } from "next";
import { getDict } from "@capella/shared";
import { CollectionGrid } from "@/features/collections/components/collection-grid";
import { Breadcrumb } from "@/shared/components/breadcrumb";
import { fetchCategories, fetchCollections } from "@/infrastructure/api/client";
import { resolveStorefrontLang } from "@/server/storefront-page-context";
import { breadcrumbJsonLd, buildCollectionsMetadata, serializeJsonLd } from "@/server/seo";

export async function generateMetadata({
  params
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const lang = await resolveStorefrontLang(params);
  return buildCollectionsMetadata(lang);
}

export default async function CollectionsPage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = await resolveStorefrontLang(params);
  const dict = getDict(lang);
  const allCollections = await fetchCollections({ lang });
  const categories = await fetchCategories({ lang }).catch(() => []);
  const collections = allCollections.filter(
    (collection) => collection.status === "active" && collection.visibility === "visible" && !collection.deletedAt
  );

  return (
    <main className="container">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(
            breadcrumbJsonLd([
              { name: dict.common.breadcrumbHome, url: `/${lang}/shop` },
              { name: dict.collections.title }
            ])
          )
        }}
      />
      <Breadcrumb
        items={[
          { label: dict.common.breadcrumbHome, href: `/${lang}/shop` },
          { label: dict.collections.title }
        ]}
      />
      <header className="page-head uppercase">
        <h1>{dict.collections.title}</h1>
      </header>

      <CollectionGrid collections={collections} categories={categories.filter((category) => !category.deletedAt)} lang={lang} dict={dict} />
    </main>
  );
}
