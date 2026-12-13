import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import { dir, getDict } from "@capella/shared";
import { CartProvider } from "@/components/providers/cart-provider";
import { WishlistProvider } from "@/components/providers/wishlist-provider";
import { AuthProvider } from "@/components/providers/auth-provider";
import { ReviewPromptProvider } from "@/components/providers/review-prompt-provider";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { AskCapellaButton } from "@/components/ask-capella/ask-capella-button";
import { BackToTop } from "@/components/shop/back-to-top";
import { fetchAnnouncements, fetchCategories, fetchCollections, fetchOffers } from "@/lib/api/client";
import { buildHeaderMenu } from "@/lib/header-menu";
import { buildNav } from "@/lib/nav";
import { buildLocaleMetadata, organizationJsonLd, websiteJsonLd, serializeJsonLd } from "@/lib/seo";
import { resolveStorefrontLang } from "@/lib/storefront-page-context";

import { Document, metadata } from "../document";

// Generate locale pages on first visit so builds never cache an unavailable API.
export function generateStaticParams() {
  return [];
}

// Cached pages are rebuilt at most once a minute; edits made in the ERP still show at once, because the ERP calls /api/revalidate right after saving. (Was 10 s: under load, rebuilding every visited page every 10 s kept the storefront near a full core, 2026-12-13 load test.)
export const revalidate = 60;

export async function generateMetadata({
  params
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const lang = await resolveStorefrontLang(params);
  return { ...metadata, ...buildLocaleMetadata(lang) };
}

export default async function LocaleLayout({
  children,
  params
}: {
  children: ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const lang = await resolveStorefrontLang(params);
  const dict = getDict(lang);
  const [categories, offers, collections, announcements] = await Promise.all([
    fetchCategories({ lang }).catch(() => []),
    fetchOffers({ lang }).catch(() => []),
    fetchCollections({ lang }).catch(() => []),
    fetchAnnouncements({ lang }).catch(() => null)
  ]);
  const navGroups = buildNav(categories, lang);
  const menuEntries = buildHeaderMenu({ navGroups, products: [], offers, collections, dict, lang });
  return (
    <Document lang={lang}>
    <AuthProvider>
      <ReviewPromptProvider lang={lang} dict={dict}>
        <WishlistProvider>
          <CartProvider>
          <div className="shell" lang={lang} dir={dir(lang)}>
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd()) }}
            />
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationJsonLd()) }}
            />
            <Suspense fallback={null}>
              <Header lang={lang} dict={dict} menuEntries={menuEntries} announcements={announcements} />
            </Suspense>
            <div className="flex-1">{children}</div>
            <Footer lang={lang} dict={dict} />
            <BackToTop label={dict.common.backToTop} />
            <AskCapellaButton lang={lang} />
          </div>
          </CartProvider>
        </WishlistProvider>
      </ReviewPromptProvider>
    </AuthProvider>
    </Document>
  );
}
