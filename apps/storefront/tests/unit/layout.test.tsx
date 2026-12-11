import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("storefront root layout", () => {
  afterEach(() => vi.resetModules());

  it.each([["ar", "rtl"], ["en", "ltr"]] as const)("uses the %s route for document direction", async (lang, direction) => {
    const { Document } = await import("@/app/document");
    expect(renderToStaticMarkup(<Document lang={lang}>hello</Document>))
      .toContain(`<html lang="${lang}" dir="${direction}"`);
  });

  it("keeps locale attributes on the shell wrapper for locale-scoped storefront styles", async () => {
    vi.doMock("@/lib/storefront-page-context", () => ({
      resolveStorefrontLang: vi.fn().mockResolvedValue("ar")
    }));
    vi.doMock("@/lib/api/client", () => ({
      fetchCategories: vi.fn().mockResolvedValue([]),
      fetchProducts: vi.fn().mockResolvedValue([]),
      fetchOffers: vi.fn().mockResolvedValue([]),
      fetchCollections: vi.fn().mockResolvedValue([]),
      fetchAnnouncements: vi.fn().mockResolvedValue(null)
    }));
    vi.doMock("@/lib/nav", () => ({
      buildNav: vi.fn().mockReturnValue([])
    }));
    vi.doMock("@/lib/header-menu", () => ({
      buildHeaderMenu: vi.fn().mockReturnValue([])
    }));
    vi.doMock("@/components/providers/cart-provider", () => ({
      CartProvider: ({ children }: { children: React.ReactNode }) => createElement("div", null, children)
    }));
    vi.doMock("@/components/providers/wishlist-provider", () => ({
      WishlistProvider: ({ children }: { children: React.ReactNode }) => createElement("div", null, children)
    }));
    vi.doMock("@/components/providers/auth-provider", () => ({
      AuthProvider: ({ children }: { children: React.ReactNode }) => createElement("div", null, children)
    }));
    vi.doMock("@/components/providers/review-prompt-provider", () => ({
      ReviewPromptProvider: ({ children }: { children: React.ReactNode }) => createElement("div", { "data-review-prompt-provider": true }, children)
    }));
    vi.doMock("@/components/layout/header", () => ({
      Header: () => createElement("header", null, "header")
    }));
    vi.doMock("@/components/layout/footer", () => ({
      Footer: () => createElement("footer", null, "footer")
    }));
    vi.doMock("@/components/ask-capella/ask-capella-button", () => ({
      AskCapellaButton: () => createElement("button", null, "ask")
    }));

    const { default: LocaleLayout } = await import("@/app/[lang]/layout");
    const markup = renderToStaticMarkup(await LocaleLayout({
      children: createElement("div", null, "hello"),
      params: Promise.resolve({ lang: "ar" })
    }));

    expect((await import("@/lib/api/client")).fetchProducts).not.toHaveBeenCalled();
    expect(markup).toContain('<html lang="ar" dir="rtl"');
    expect(markup).toContain('data-review-prompt-provider="true"');
  });
});
