import { NextResponse, type NextRequest } from "next/server";
import { defaultLanguage } from "@capella/shared";

const locales = new Set(["ar", "en"]);
const defaultLocale = defaultLanguage;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/checkout/payment-result") {
    return NextResponse.next();
  }
  if (pathname === "/") {
    return NextResponse.redirect(new URL(`/${defaultLocale}`, request.url));
  }

  const first = pathname.split("/")[1];
  if (!locales.has(first)) {
    return NextResponse.redirect(new URL(`/${defaultLocale}${pathname}`, request.url));
  }

  if (pathname === `/${first}/products` &&
      ["q", "category", "categoryId"].some((key) => request.nextUrl.searchParams.has(key))) {
    const target = new URL(request.url);
    target.pathname = `/${first}/filtered-products`;
    return NextResponse.rewrite(target);
  }
  return NextResponse.next();
}

// Files with an extension (public/ images, icons, robots.txt, sitemap.xml) are served as they are, never redirected to a language.
export const config = { matcher: ["/((?!_next|api|.*\\..*).*)"] };
