import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/en/products";
let searchParams = new URLSearchParams("sort=new");
let searchParamsUnavailable = false;

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => {
    if (searchParamsUnavailable) throw new Error("useSearchParams is unavailable while prerendering");
    return searchParams;
  }
}));

vi.mock("next/link", () => ({
  default: ({ children, href, prefetch: _prefetch, ...rest }: any) => createElement("a", { href, ...rest }, children)
}));

vi.mock("@/features/cart/state/cart-provider", () => ({
  useCart: () => ({ count: 2 })
}));

vi.mock("@/features/wishlist/state/wishlist-provider", () => ({
  useWishlist: () => ({ ids: [11] })
}));

vi.mock("@/features/auth/state/auth-provider", () => ({
  useAuth: () => ({ user: null })
}));

vi.mock("@/shell/header/mobile-drawer", () => ({
  HeaderMobileDrawer: () => createElement("div", { "data-testid": "phone-menu" })
}));

vi.mock("@/shell/header/announcement-bar", () => ({
  AnnouncementBar: ({ items }: { items: string[] }) => createElement("div", { "data-testid": "announcement-bar" }, items.join("|"))
}));

vi.mock("@/shell/header/shop-mega-menu", () => ({
  ShopMegaMenu: () => null
}));

vi.mock("@/features/search/components/search-overlay", () => ({
  SearchOverlay: ({ open }: { open: boolean }) => (open ? createElement("div", { role: "dialog", "aria-label": "Search overlay" }) : null)
}));

vi.mock("@/shell/hooks/use-language-switch", () => ({
  useLanguageSwitch: () => ({ switchLang: vi.fn() })
}));

import { Header } from "@/shell/header";

beforeEach(() => {
  pathname = "/en/products";
  searchParams = new URLSearchParams("sort=new");
  searchParamsUnavailable = false;
});

const dict = {
  brand: "Capella",
  nav: {
    announcement: "Notice",
    announcements: ["Notice"],
    pause: "Pause",
    play: "Play",
    search: "Search",
    wishlist: "Wishlist",
    cart: "Cart",
    account: "Account",
    orders: "Orders"
  },
  langSwitch: {
    short: "AR"
  }
};

describe("Header layout stability", () => {
  it("points the logo link at the shop home instead of the locale root", () => {
    const { rerender } = render(<Header lang="en" dict={dict} menuEntries={[]} />);

    expect(screen.getByRole("link", { name: "Capella" })).toHaveAttribute("href", "/en/shop");

    rerender(<Header lang="ar" dict={dict} menuEntries={[]} />);

    expect(screen.getByRole("link", { name: "Capella" })).toHaveAttribute("href", "/ar/shop");
  });

  it("keeps account redirects current across query-only navigation", () => {
    const { rerender } = render(<Header lang="en" dict={dict} menuEntries={[]} />);

    expect(screen.getAllByRole("link", { name: "Account" })[0]).toHaveAttribute(
      "href",
      "/en/login?next=%2Fen%2Fproducts%3Fsort%3Dnew"
    );

    searchParams = new URLSearchParams("sort=price-desc");
    rerender(<Header lang="en" dict={dict} menuEntries={[]} />);

    expect(screen.getAllByRole("link", { name: "Account" })[0]).toHaveAttribute(
      "href",
      "/en/login?next=%2Fen%2Fproducts%3Fsort%3Dprice-desc"
    );
  });

  it("is in the cached page's HTML, where the query string is not known yet", () => {
    // Next.js throws from useSearchParams while prerendering; only the nearest Suspense boundary may be left out of the HTML.
    searchParamsUnavailable = true;
    const markup = renderToString(<Header lang="en" dict={dict} menuEntries={[]} announcements={["Sale"]} />);

    expect(markup).toContain("Sale");
    expect(markup).toContain('aria-label="Capella"');
    expect(markup).toContain('data-testid="mobile-search"');
    expect(markup).toContain('href="/en/login?next=%2Fen%2Fproducts"');
  });

  it("leaves the closed phone menu out of the page's HTML and adds it once the browser takes over", () => {
    const header = <Header lang="en" dict={dict} menuEntries={[]} />;

    expect(renderToString(header)).not.toContain("phone-menu");
    render(header);
    expect(screen.getByTestId("phone-menu")).toBeInTheDocument();
  });

  it("renders CMS announcement texts when provided", () => {
    render(<Header lang="en" dict={dict} menuEntries={[]} announcements={["Free shipping", "New season"]} />);
    expect(screen.getByTestId("announcement-bar")).toHaveTextContent("Free shipping|New season");
  });

  it("hides the announcement bar when the CMS list is empty", () => {
    render(<Header lang="en" dict={dict} menuEntries={[]} announcements={[]} />);
    expect(screen.queryByTestId("announcement-bar")).not.toBeInTheDocument();
  });

  it("on phones puts search on the left and orders on the right, with no wishlist icon", () => {
    render(<Header lang="en" dict={dict} menuEntries={[]} />);
    expect(screen.getByTestId("mobile-search")).toHaveAttribute("aria-label", "Search");
    const accountLinks = screen.getAllByRole("link", { name: "Account" });
    // One in the phone cluster, one in the desktop cluster.
    expect(accountLinks).toHaveLength(2);
    // Only the desktop cluster still carries a wishlist icon.
    expect(screen.getAllByRole("link", { name: "Wishlist" })).toHaveLength(1);
  });
});

describe("Header search overlay", () => {
  it("closes search when the page changes without a link click, such as a signed-out wishlist redirect", () => {
    const { rerender } = render(<Header lang="en" dict={dict} menuEntries={[]} />);

    fireEvent.click(screen.getByTestId("mobile-search"));
    expect(screen.getByRole("dialog", { name: "Search overlay" })).toBeInTheDocument();

    pathname = "/en/wishlist";
    rerender(<Header lang="en" dict={dict} menuEntries={[]} />);

    expect(screen.queryByRole("dialog", { name: "Search overlay" })).not.toBeInTheDocument();
  });

  it("keeps search open while the page stays the same", () => {
    const { rerender } = render(<Header lang="en" dict={dict} menuEntries={[]} />);

    fireEvent.click(screen.getByTestId("mobile-search"));
    rerender(<Header lang="en" dict={dict} menuEntries={[]} />);

    expect(screen.getByRole("dialog", { name: "Search overlay" })).toBeInTheDocument();
  });
});
