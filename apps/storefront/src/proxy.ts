import { NextResponse, type NextRequest } from "next/server";
import { defaultLanguage } from "@capella/shared";

const locales = new Set(["ar", "en"]);
const defaultLocale = defaultLanguage;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/checkout/payment-result") {
    return NextResponse.next();
  }
  // The home page is the shop. Redirecting here, not in the page, sends no page body and keeps the query (ad tracking).
  const first = pathname.split("/")[1];
  if (pathname === "/" || pathname === `/${first}` && locales.has(first)) {
    const target = new URL(request.url);
    target.pathname = `/${first || defaultLocale}/shop`;
    return NextResponse.redirect(target);
  }

  if (!locales.has(first)) {
    return NextResponse.redirect(new URL(`/${defaultLocale}${pathname}`, request.url));
  }

  // Old category links carried the id as ?categoryId= (or ?id=); the id now lives in the path so the page can be cached.
  const categoryMatch = /^\/(?:ar|en)\/category\/([^/]+)$/.exec(pathname);
  const legacyCategoryId = request.nextUrl.searchParams.get("categoryId") ?? request.nextUrl.searchParams.get("id");
  if (categoryMatch && legacyCategoryId && /^\d+$/.test(legacyCategoryId)) {
    const target = new URL(request.url);
    target.pathname = `/${first}/category/${categoryMatch[1]}-${legacyCategoryId}`;
    target.searchParams.delete("categoryId");
    target.searchParams.delete("id");
    return NextResponse.redirect(target, 308);
  }

  return NextResponse.next();
}

// Files with an extension (public/ images, icons, robots.txt, sitemap.xml) are served as they are, never redirected to a language.
export const config = { matcher: ["/((?!_next|api|.*\\..*).*)"] };
