"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { authHref } from "@/features/auth/lib/auth-redirect";
import { compareHeaderCategoryEntries, type HeaderMenuEntry } from "@/shell/lib/header-menu";
import { buildCategoryHref } from "@/shared/lib/category-links";
import { Icon } from "@/shared/components/ui/icons";
import { useCart } from "@/features/cart/state/cart-provider";
import { useWishlist } from "@/features/wishlist/state/wishlist-provider";
import { useAuth } from "@/features/auth/state/auth-provider";
import { HeaderMobileDrawer } from "@/shell/header/mobile-drawer";
import { AnnouncementBar } from "@/shell/header/announcement-bar";
import { ShopMegaMenu } from "@/shell/header/shop-mega-menu";
import { SearchOverlay } from "@/features/search/components/search-overlay";
import { useLanguageSwitch } from "@/shell/hooks/use-language-switch";
import type { HeaderProps } from "@/shell/types/header.types";

export function Header({ lang, dict, menuEntries, announcements: cmsAnnouncements, bestsellers }: HeaderProps) {
  const { count } = useCart();
  const { ids } = useWishlist();
  const { user } = useAuth();
  // Signing in from the header should return the customer to the page they were reading, not drop them on the locale home.
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const accountHref = user
    ? `/${lang}/orders`
    : authHref("login", lang, `${pathname}${search ? `?${search}` : ""}`);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<HeaderProps["bestsellers"]>();
  useEffect(() => {
    if (!searchOpen || bestsellers || suggestions) return;
    const controller = new AbortController();
    void fetch(`/api/suggestions?lang=${lang}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const items = await response.json();
        if (!controller.signal.aborted && Array.isArray(items)) setSuggestions(items);
      }).catch(() => {});
    return () => controller.abort();
  }, [searchOpen, lang, bestsellers, suggestions]);
  // The header outlives navigation, so close search whenever the page changes, including code-driven moves such as a signed-out wishlist tap.
  const [searchPathname, setSearchPathname] = useState(pathname);
  if (searchPathname !== pathname) {
    setSearchPathname(pathname);
    setSearchOpen(false);
  }
  const isAr = lang === "ar";
  const { switchLang } = useLanguageSwitch(lang);

  // Main categories in the same order as the menu, for the search screen's category buttons.
  const searchCategories = useMemo(() => menuEntries
    .filter((entry): entry is Extract<HeaderMenuEntry, { type: "category" }> => entry.type === "category")
    .slice()
    .sort(compareHeaderCategoryEntries)
    .map((category) => ({ key: category.key, label: category.label, href: buildCategoryHref(lang, { id: category.id, slug: category.slug }) })), [menuEntries, lang]);

  const announcements: string[] = cmsAnnouncements
    ?? (Array.isArray(dict.nav.announcements) ? dict.nav.announcements : [dict.nav.announcement]);

  // Non-shifting scroll lock: freeze <html> with overflow:hidden and pad for the removed scrollbar, so the page never moves and the sticky header/measured drawer height stay valid regardless of scroll offset.
  // (A position:fixed/top:-scrollY lock fights globals' `overflow-x: clip` body + sticky header — it shifts the drawer on a scrolled reopen and breaks its inner scroll.)
  useEffect(() => {
    if (!mobileOpen) return;
    const html = document.documentElement;
    const scrollbarWidth = window.innerWidth - html.clientWidth;
    const prevOverflow = html.style.overflow;
    const prevPaddingRight = html.style.paddingRight;
    html.style.overflow = "hidden";
    if (scrollbarWidth > 0) html.style.paddingRight = `${scrollbarWidth}px`;
    return () => {
      html.style.overflow = prevOverflow;
      html.style.paddingRight = prevPaddingRight;
    };
  }, [mobileOpen]);

  // The announcement bar scrolls away with the page; only the nav row below is sticky. They must be siblings (not nested) because a sticky element can never escape its parent's box — wrapping both in one sticky <header> would pin the announcement bar too.
  return (
    <>
      {announcements.length > 0 ? (
      <div className="container">
        <AnnouncementBar items={announcements} isAr={isAr} pauseLabel={dict.nav.pause} playLabel={dict.nav.play} />
      </div>
      ) : null}

      <header
        className={[
          // bg-surface matches the white page body: it fills the notches outside the nav row's rounded top corners so scrolling content can't peek through them while the header is stuck.
          "container sticky top-0 z-30 bg-surface transition-[background,box-shadow] duration-200"
        ].join(" ")}
      >
      <div className="grid items-center bg-canvas rounded-t-lg min-[880px]:rounded-t-lg gap-2 sm:gap-4 px-3 py-4 grid-cols-[1fr_auto_1fr]">
        <div className="flex items-center">
          {/* Mobile left cluster: menu · search */}
          <div className="inline-flex items-center justify-center gap-0.5 min-[880px]:hidden scale-110">
            <button
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border-0 bg-transparent p-1 text-ink sm:h-10 sm:w-10 scale-130"
              onClick={() => setMobileOpen((open) => !open)}
              aria-label="Menu"
              aria-expanded={mobileOpen}
            >
              <MenuToggle open={mobileOpen} />
            </button>
            <button
              type="button"
              data-testid="mobile-search"
              className="grid h-9 w-9 place-items-center rounded-full border-0 bg-transparent text-ink transition-colors hover:bg-(--warm-soft)"
              onClick={() => setSearchOpen(true)}
              aria-label={dict.nav.search}
              aria-expanded={searchOpen}
            >
              <Icon.Search size={24} />
            </button>
          </div>

          {/* Desktop left cluster: lang · search · shop */}
          <div className="hidden min-[880px]:flex items-center gap-0.5">
            <button
              className="relative grid h-10 w-10 place-items-center rounded-full border-0 bg-transparent text-ink transition-colors hover:bg-(--warm-soft)"
              onClick={switchLang}
              aria-label="Language"
              title="Language"
            >
              <Icon.Globe size={24} />
              <span className="absolute bottom-1 right-1 text-xs font-semibold">{dict.langSwitch.short}</span>
            </button>
            <button
              className="grid h-10 w-10 place-items-center rounded-full border-0 bg-transparent text-ink transition-colors hover:bg-(--warm-soft)"
              onClick={() => setSearchOpen((s) => !s)}
              aria-label={dict.nav.search}
              aria-expanded={searchOpen}
              title={dict.nav.search}
            >
              <Icon.Search size={24} />
            </button>
            <ShopMegaMenu lang={lang} dict={dict} menuEntries={menuEntries} isAr={isAr} />
          </div>
        </div>

        <Link
          href={`/${lang}/shop`}
          className="group flex items-center justify-self-center scale-130"
          aria-label={dict.brand}
        >
          <Image
            src="/logoblack.png"
            alt={dict.brand}
            width={400}
            height={100}
            className=" w-auto object-contain transition-transform duration-200 h-10 sm:h-14 "
          />
        </Link>

        <div className="flex items-center justify-end">
          {/* Mobile cluster: orders (login when signed out) · cart; the wishlist lives in the menu */}
          <div className="inline-flex items-center gap-0.5 min-[880px]:hidden  scale-110">
            <Link
              href={accountHref}
              className="relative grid h-9 w-9 place-items-center rounded-full border-0 bg-transparent text-ink transition-colors hover:bg-(--warm-soft)"
              aria-label={user ? dict.nav.orders : dict.nav.account}
            >
              <Icon.User size={24} />
            </Link>
            <Link href={`/${lang}/cart`} className="relative grid h-9 w-9 place-items-center rounded-full border-0 bg-transparent text-ink transition-colors hover:bg-(--warm-soft)" aria-label={dict.nav.cart}>
              <Icon.Cart size={24} />
              <span className="absolute right-1/4 top-1/8 grid min-h-4 min-w-4 place-items-center text-xs font-semibold leading-none">{count}</span>
            </Link>
          </div>

          {/* Desktop right cluster: wishlist · cart · login */}
          <div className="hidden min-[880px]:inline-flex items-center gap-0.5 sm:gap-1">
            <Link href={`/${lang}/wishlist`} className="relative grid h-10 w-10 place-items-center rounded-full border-0 bg-transparent text-ink transition-colors hover:bg-(--warm-soft)" aria-label={dict.nav.wishlist}>
              <Icon.Heart size={24} />
              {ids.length > 0 && <span className="absolute right-1 top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-ink px-1 text-xs font-semibold leading-none text-canvas">{ids.length}</span>}
            </Link>
            <Link href={`/${lang}/cart`} className="relative grid h-10 w-10 place-items-center rounded-full bg-transparent text-ink transition-colors hover:bg-(--warm-soft)" aria-label={dict.nav.cart}>
              <Icon.Cart size={24} />
              <span className="absolute right-1/4 top-1 grid min-h-4 min-w-4 place-items-center text-md font-bold leading-none  ">{count}</span>
            </Link>
            <Link
              href={accountHref}
              className="relative grid h-10 w-10 place-items-center rounded-full border-0 bg-transparent text-ink transition-colors hover:bg-(--warm-soft)"
              aria-label={user ? dict.nav.orders : dict.nav.account}
            >
              <Icon.User size={24} />
            </Link>
          </div>
        </div>
      </div>

      <SearchOverlay lang={lang} dict={dict} open={searchOpen} onClose={() => setSearchOpen(false)} bestsellers={bestsellers ?? suggestions} categories={searchCategories} />

      <HeaderMobileDrawer
        lang={lang}
        wishlistCount={ids.length}
        dict={dict}
        menuEntries={menuEntries}
        isAr={isAr}
        mobileOpen={mobileOpen}
        user={user}
        onClose={() => setMobileOpen(false)}
        onSwitchLang={switchLang}
        onOpenSearch={() => {
          setMobileOpen(false);
          setSearchOpen(true);
        }}
      />
      </header>
    </>
  );
}

// Hamburger ⇄ minus morph, mirroring Rhode: the icon spins 180° while the top/bottom bars fade out, leaving the middle bar as a single "-", with the same cubic-bezier(0.76, 0, 0.24, 1) as the drawer reveal so they feel like one gesture; reverses on close.
function MenuToggle({ open }: { open: boolean }) {
  const bar = "transition-opacity duration-500 ease-[cubic-bezier(0.76,0,0.24,1)]";
  const barOpacity = open ? "opacity-0" : "opacity-100";
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden="true"
      className={`transition-transform duration-700 ease-[cubic-bezier(0.76,0,0.24,1)] ${open ? "rotate-180" : "rotate-0"}`}
    >
      <line x1="4" y1="7" x2="20" y2="7" className={`${bar} ${barOpacity}`} />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" className={`${bar} ${barOpacity}`} />
    </svg>
  );
}
