import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => createElement("a", { href, ...rest }, children)
}));

vi.mock("@/infrastructure/api/client", () => ({
  fetchProducts: vi.fn(async () => []),
  fetchCategories: vi.fn(async () => []),
  fetchOffers: vi.fn(async () => []),
  fetchCollections: vi.fn(async () => [])
}));

// On the site the panel sits inside AuthProvider (its login lets the assistant read a signed-in customer's bag); here the visitor is a guest.
vi.mock("@/features/auth/state/auth-provider", () => ({
  useAuth: () => ({ user: null, accessToken: null })
}));

import { fetchProducts } from "@/infrastructure/api/client";
import { AskCapellaOverlay } from "@/features/ask-capella/components/ask-capella-overlay";
import { AskCapellaButton } from "@/features/ask-capella/components/ask-capella-button";

// jsdom has no layout, so the transcript's auto-scroll is a no-op here.
Element.prototype.scrollIntoView = vi.fn();

function renderOverlay() {
  render(createElement(AskCapellaOverlay, { lang: "en", onClose: vi.fn() }));
  return screen.getByPlaceholderText("Type a message…") as HTMLInputElement;
}

describe("AskCapellaOverlay", () => {
  // The transcript is kept in sessionStorage so it survives the overlay closing (e.g. when a result is clicked); clear it so cases don't inherit each other.
  // These cases cover the Search tab's field; Ask AI is the default tab, so start on Search.
  beforeEach(() => {
    window.sessionStorage.clear();
    window.sessionStorage.setItem("capella:ask:tab", "search");
  });

  it("puts focus back in the field after a question is answered", async () => {
    const input = renderOverlay();
    input.focus();

    fireEvent.change(input, { target: { value: "hair loss" } });
    fireEvent.submit(input.closest("form")!);
    // The browser drops focus when the field is disabled mid-send, so the next question could not be typed without clicking the field again.
    input.blur();

    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it("waits for the answer before taking focus back", async () => {
    let releaseAnswer!: (products: never[]) => void;
    vi.mocked(fetchProducts).mockImplementationOnce(
      () => new Promise((resolve) => { releaseAnswer = resolve; })
    );

    const input = renderOverlay();
    const send = input.closest("form")!.querySelector("button")!;

    fireEvent.change(input, { target: { value: "hair loss" } });
    // Tapping send is what moves focus off the field on a touch device. Pulling it straight back would raise the keyboard over the answer being awaited.
    send.focus();
    fireEvent.click(send);

    await screen.findByText("hair loss");
    expect(document.activeElement).not.toBe(input);

    releaseAnswer([]);
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it("keeps the field usable for a second question without another click", async () => {
    const input = renderOverlay();
    input.focus();

    fireEvent.change(input, { target: { value: "hair loss" } });
    fireEvent.submit(input.closest("form")!);
    input.blur();
    await waitFor(() => expect(document.activeElement).toBe(input));

    fireEvent.change(input, { target: { value: "dry skin" } });

    expect(input).toHaveValue("dry skin");
    expect(input).not.toBeDisabled();
  });

  it("keeps the conversation when the overlay is closed and reopened", async () => {
    const input = renderOverlay();

    fireEvent.change(input, { target: { value: "hair loss" } });
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByText("hair loss")).toBeInTheDocument();

    // Clicking a result closes the overlay, which unmounts it. Reopening must not drop what the customer asked for.
    cleanup();
    renderOverlay();

    expect(await screen.findByText("hair loss")).toBeInTheDocument();
  });

  it("leaves focus alone when the overlay first opens on a touch device", () => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }) as MediaQueryList);

    const input = renderOverlay();

    expect(document.activeElement).not.toBe(input);
    matchMedia.mockRestore();
  });

  it("on a wide screen the panel docks beside the page, and the page gets its room back on close", () => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
      matches: query.includes("min-width: 1280px") || query.includes("pointer: fine"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }) as MediaQueryList);

    const { unmount } = render(createElement(AskCapellaOverlay, { lang: "en", onClose: vi.fn() }));
    expect(document.documentElement).toHaveAttribute("data-ask-docked");

    unmount();
    expect(document.documentElement).not.toHaveAttribute("data-ask-docked");
    matchMedia.mockRestore();
  });

  describe("resizing the docked panel", () => {
    let matchMedia: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      window.localStorage.clear();
      Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 1440 });
      matchMedia = vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
        matches: query.includes("min-width: 1280px"),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn()
      }) as MediaQueryList);
    });
    afterEach(() => {
      matchMedia.mockRestore();
      delete (document.documentElement as { clientWidth?: number }).clientWidth;
    });

    const dockWidth = () => document.documentElement.style.getPropertyValue("--ask-dock-width");

    it("starts at 400px, with a handle on its inner edge that the arrow keys widen and narrow", () => {
      render(createElement(AskCapellaOverlay, { lang: "en", onClose: vi.fn() }));
      const handle = screen.getByRole("separator", { name: "Resize the chat" });

      expect(handle).toHaveAttribute("aria-valuenow", "400");
      expect(dockWidth()).toBe("400px");
      // In English the handle is on the panel's left edge, so moving left widens it.
      fireEvent.keyDown(handle, { key: "ArrowLeft" });
      expect(dockWidth()).toBe("416px");
      fireEvent.keyDown(handle, { key: "ArrowRight" });
      fireEvent.keyDown(handle, { key: "ArrowRight" });
      expect(dockWidth()).toBe("384px");
    });

    it("stays between 300px and half the window", () => {
      render(createElement(AskCapellaOverlay, { lang: "en", onClose: vi.fn() }));
      const handle = screen.getByRole("separator", { name: "Resize the chat" });

      fireEvent.keyDown(handle, { key: "Home" });
      expect(dockWidth()).toBe("300px");
      fireEvent.keyDown(handle, { key: "End" });
      // The test window is 1440px wide.
      expect(dockWidth()).toBe("720px");
    });

    it("remembers the chosen width the next time it opens", () => {
      const { unmount } = render(createElement(AskCapellaOverlay, { lang: "en", onClose: vi.fn() }));
      fireEvent.keyDown(screen.getByRole("separator", { name: "Resize the chat" }), { key: "ArrowLeft" });
      unmount();
      expect(dockWidth()).toBe("");

      render(createElement(AskCapellaOverlay, { lang: "en", onClose: vi.fn() }));
      expect(dockWidth()).toBe("416px");
    });

    it("in Arabic the handle is on the right edge, so the right arrow widens it", () => {
      document.documentElement.setAttribute("dir", "rtl");
      try {
        render(createElement(AskCapellaOverlay, { lang: "ar", onClose: vi.fn() }));
        fireEvent.keyDown(screen.getByRole("separator", { name: "تغيير عرض المحادثة" }), { key: "ArrowRight" });
        expect(dockWidth()).toBe("416px");
      } finally {
        document.documentElement.removeAttribute("dir");
      }
    });
  });

  it("on a narrower screen the page is left as it is", () => {
    render(createElement(AskCapellaOverlay, { lang: "en", onClose: vi.fn() }));
    expect(document.documentElement).not.toHaveAttribute("data-ask-docked");
  });

  it("switching tabs on a touch device never focuses the field, even when its last message is an answer", () => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }) as MediaQueryList);
    // An earlier answer on the Search tab; focusing its field would raise the phone keyboard over half the chat.
    window.sessionStorage.setItem("capella:ask:v1", JSON.stringify([
      { role: "user", text: "hair loss" },
      { role: "capella", query: "hair loss", results: { products: [], categories: [], offers: [], collections: [] } }
    ]));
    window.sessionStorage.setItem("capella:ask:tab", "ai");

    const input = renderOverlay();
    fireEvent.click(screen.getByRole("tab", { name: "Search" }));

    expect(document.activeElement).not.toBe(input);
    fireEvent.click(screen.getByRole("tab", { name: "Ask AI" }));
    fireEvent.click(screen.getByRole("tab", { name: "Search" }));
    expect(document.activeElement).not.toBe(input);
    matchMedia.mockRestore();
  });

  describe("on a phone, where the panel covers the page", () => {
    let matchMedia: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      matchMedia = vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
        matches: query.includes("max-width: 639px"),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn()
      }) as MediaQueryList);
    });
    afterEach(() => matchMedia.mockRestore());

    it("is a named modal dialog that keeps Tab inside it", () => {
      render(createElement(AskCapellaOverlay, { lang: "en", onClose: vi.fn() }));
      const dialog = screen.getByRole("dialog", { name: "Your smart assistant" });
      expect(dialog).toHaveAttribute("aria-modal", "true");

      const tabs = screen.getAllByRole("tab");
      const field = screen.getByPlaceholderText("Type a message…");
      field.focus();
      fireEvent.keyDown(field, { key: "Tab" });
      expect(dialog.contains(document.activeElement)).toBe(true);
      expect(document.activeElement).not.toBe(field);
      tabs[0]!.focus();
      fireEvent.keyDown(tabs[0]!, { key: "Tab", shiftKey: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    it("gives focus back to the Ask button when it closes", () => {
      render(createElement(AskCapellaButton, { lang: "en" }));
      fireEvent.click(screen.getByRole("button", { name: "Ask" }));
      fireEvent.keyDown(window, { key: "Escape" });
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ask" }));
    });
  });

  it("on a wider screen the floating panel is not a modal dialog", () => {
    render(createElement(AskCapellaOverlay, { lang: "en", onClose: vi.fn() }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  describe("staying open across a page refresh", () => {
    it("a panel left open comes back open after a refresh", async () => {
      const { unmount } = render(createElement(AskCapellaButton, { lang: "en" }));
      fireEvent.click(screen.getByRole("button", { name: "Ask" }));
      expect(screen.getByRole("tablist")).toBeInTheDocument();

      // A refresh: the page and everything on it mount again.
      unmount();
      render(createElement(AskCapellaButton, { lang: "en" }));

      expect(await screen.findByRole("tablist")).toBeInTheDocument();
    });

    it("a closed panel stays closed after a refresh", () => {
      const { unmount } = render(createElement(AskCapellaButton, { lang: "en" }));
      fireEvent.click(screen.getByRole("button", { name: "Ask" }));
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
      unmount();

      render(createElement(AskCapellaButton, { lang: "en" }));

      expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Ask" })).toBeInTheDocument();
    });
  });
});
