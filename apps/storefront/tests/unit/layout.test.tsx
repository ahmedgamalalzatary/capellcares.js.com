import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

function htmlTag(markup: string) {
  return markup.match(/<html[^>]*>/)?.[0] ?? "";
}

describe("storefront root layout", () => {
  afterEach(() => vi.resetModules());

  it.each([["ar", "rtl"], ["en", "ltr"]] as const)("uses the %s route for document direction", async (lang, direction) => {
    const { Document } = await import("@/app/document");
    const tag = htmlTag(renderToStaticMarkup(<Document lang={lang}>hello</Document>));

    expect(tag).toMatch(new RegExp(`lang="${lang}"`));
    expect(tag).toMatch(new RegExp(`dir="${direction}"`));
  });

  it("keeps locale attributes on the shell wrapper for locale-scoped storefront styles", async () => {
    vi.doMock("@/server/storefront-page-context", () => ({
      resolveStorefrontLang: vi.fn().mockResolvedValue("ar")
    }));
    vi.doMock("@/infrastructure/api/client", () => ({
      fetchCategories: vi.fn().mockResolvedValue([]),
      fetchProducts: vi.fn().mockResolvedValue([]),
      fetchOffers: vi.fn().mockResolvedValue([]),
      fetchCollections: vi.fn().mockResolvedValue([]),
      fetchAnnouncements: vi.fn().mockResolvedValue(null)
    }));
    vi.doMock("@/shell/lib/nav", () => ({
      buildNav: vi.fn().mockReturnValue([])
    }));
    vi.doMock("@/shell/lib/header-menu", () => ({
      buildHeaderMenu: vi.fn().mockReturnValue([])
    }));
    vi.doMock("@/features/cart/state/cart-provider", () => ({
      CartProvider: ({ children }: { children: React.ReactNode }) => createElement("div", null, children)
    }));
    vi.doMock("@/features/wishlist/state/wishlist-provider", () => ({
      WishlistProvider: ({ children }: { children: React.ReactNode }) => createElement("div", null, children)
    }));
    vi.doMock("@/features/auth/state/auth-provider", () => ({
      AuthProvider: ({ children }: { children: React.ReactNode }) => createElement("div", null, children)
    }));
    vi.doMock("@/features/reviews/state/review-prompt-provider", () => ({
      ReviewPromptProvider: ({ children }: { children: React.ReactNode }) => createElement("div", { "data-review-prompt-provider": true }, children)
    }));
    vi.doMock("@/shell/header", () => ({
      Header: () => createElement("header", null, "header")
    }));
    vi.doMock("@/shell/footer", () => ({
      Footer: () => createElement("footer", null, "footer")
    }));
    vi.doMock("@/features/ask-capella/components/ask-capella-button", () => ({
      AskCapellaButton: () => createElement("button", null, "ask")
    }));

    const { default: LocaleLayout } = await import("@/app/[lang]/layout");
    const markup = renderToStaticMarkup(await LocaleLayout({
      children: createElement("div", null, "hello"),
      params: Promise.resolve({ lang: "ar" })
    }));

    expect((await import("@/infrastructure/api/client")).fetchProducts).not.toHaveBeenCalled();
    const tag = htmlTag(markup);
    expect(tag).toMatch(/lang="ar"/);
    expect(tag).toMatch(/dir="rtl"/);
    expect(markup).toContain('data-review-prompt-provider="true"');
  });
});
