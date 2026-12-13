import { describe, expect, it } from "vitest";
import { defaultLanguage } from "@capella/shared";

import { config, proxy } from "@/proxy";

const request = (path: string) => ({ nextUrl: new URL(`http://localhost${path}`), url: `http://localhost${path}` }) as any;
const matches = (path: string) => config.matcher.some((pattern) => new RegExp(`^${pattern}$`).test(path));

describe("storefront proxy", () => {
  it("skips API, crawler endpoints and every public file (anything with an extension) in the matcher", () => {
    for (const path of ["/_next/static/a.js", "/api/revalidate", "/sitemap.xml", "/robots.txt", "/favicon.ico", "/icon.png", "/logo-header.png"]) {
      expect(matches(path)).toBe(false);
    }
    for (const path of ["/", "/shop", "/en/shop", "/ar/products/rose-serum"]) {
      expect(matches(path)).toBe(true);
    }
  });

  it("sends the bare domain to the app's default language, the same one the root page uses", () => {
    const response = proxy(request("/"));
    expect(response?.status).toBe(307);
    expect(response?.headers.get("location")).toBe(`http://localhost/${defaultLanguage}`);
  });

  it("redirects paths without a language to the default language", () => {
    const response = proxy(request("/products"));
    expect(response?.status).toBe(307);
    expect(response?.headers.get("location")).toBe(`http://localhost/${defaultLanguage}/products`);
  });

  it("keeps product filters out of cached listings", () => {
    expect(proxy(request("/en/products")).headers.get("x-middleware-rewrite")).toBeNull();
    expect(proxy(request("/ar/products?q=care")).headers.get("x-middleware-rewrite"))
      .toBe("http://localhost/ar/filtered-products?q=care");
  });

  it("moves old ?categoryId= category links to the cacheable path with the id in it", () => {
    const response = proxy(request("/en/category/curly-hair?categoryId=62&utm_source=x"));
    expect(response?.status).toBe(308);
    expect(response?.headers.get("location")).toBe("http://localhost/en/category/curly-hair-62?utm_source=x");
    expect(proxy(request("/ar/category/curly-hair?id=62")).headers.get("location")).toBe("http://localhost/ar/category/curly-hair-62");
    expect(proxy(request("/en/category/curly-hair-62")).headers.get("location")).toBeNull();
    expect(proxy(request("/en/category/curly-hair?categoryId=abc")).headers.get("location")).toBeNull();
  });

  it("lets the locale-neutral Paymob return page restore its browser session", () => {
    const response = proxy(request("/checkout/payment-result?checkoutId=checkout_abc"));
    expect(response?.status).toBe(200);
  });
});
