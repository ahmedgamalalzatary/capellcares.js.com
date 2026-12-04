import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "@capella/shared";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => createElement("a", { href, ...rest }, children)
}));

vi.mock("@/lib/api/client", () => ({
  fetchProducts: vi.fn(async () => []),
  fetchCategories: vi.fn(async () => []),
  fetchOffers: vi.fn(async () => []),
  fetchCollections: vi.fn(async () => [])
}));

vi.mock("@/lib/api/ask-capella-ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/ask-capella-ai")>();
  return { ...actual, askCapellaAi: vi.fn() };
});

import { AskCapellaAiError, askCapellaAi } from "@/lib/api/ask-capella-ai";
import { fetchProducts } from "@/lib/api/client";
import { AskCapellaOverlay } from "@/components/ask-capella/ask-capella-overlay";

Element.prototype.scrollIntoView = vi.fn();

const serum = {
  id: 1,
  sku: "SKU-1",
  slug: "rose-serum",
  name: { ar: "سيروم الورد", en: "Rose Serum" },
  description: { ar: "", en: "" },
  ingredients: { ar: "", en: "" },
  howToUse: { ar: "", en: "" },
  warnings: { ar: "", en: "" },
  keywords: [],
  buyingPrice: 0,
  imagePath: "/rose.png",
  status: "active",
  isNew: false,
  isBestseller: false,
  categoryId: 1,
  variants: [{ id: 11, productId: 1, size: "30ml", price: 200, stock: 4 }],
  createdAt: "",
  updatedAt: ""
} as Product;

function renderOverlay(lang: "en" | "ar" = "en") {
  return render(createElement(AskCapellaOverlay, { lang, onClose: vi.fn() }));
}

function openAiTab() {
  fireEvent.click(screen.getByRole("tab", { name: "Ask AI" }));
  return screen.getByPlaceholderText("Ask about your hair or skin…") as HTMLInputElement;
}

function ask(input: HTMLInputElement, text: string) {
  fireEvent.change(input, { target: { value: text } });
  fireEvent.submit(input.closest("form")!);
}

describe("Ask Capella tabs", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.mocked(askCapellaAi).mockReset();
  });

  it("opens on the Ask AI tab, with Search next to it", () => {
    renderOverlay();

    const tabs = within(screen.getByRole("tablist")).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Ask AI", "Search"]);
    expect(screen.getByRole("tab", { name: "Ask AI" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Search" })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Capella's AI assistant");
  });

  it("switching to Search shows the search welcome and hides Ask AI", () => {
    renderOverlay();

    fireEvent.click(screen.getByRole("tab", { name: "Search" }));

    expect(screen.getByRole("tab", { name: "Search" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("I'm Capella");
    expect(screen.getByPlaceholderText("Ask about your hair or skin…").closest("[role=tabpanel]")).not.toBeVisible();
  });

  it("switching back to Ask AI shows the AI welcome and its note, and hides Search", () => {
    renderOverlay();
    fireEvent.click(screen.getByRole("tab", { name: "Search" }));

    openAiTab();

    expect(screen.getByRole("tab", { name: "Ask AI" })).toHaveAttribute("aria-selected", "true");
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveTextContent("Capella's AI assistant");
    expect(panel).toHaveTextContent("not medical advice");
    expect(screen.getByPlaceholderText("Type a message…").closest("[role=tabpanel]")).not.toBeVisible();
  });

  it("shows the tabs in Arabic on the Arabic site", () => {
    renderOverlay("ar");

    expect(screen.getByRole("tab", { name: "بحث" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "المساعد الذكي" })).toBeInTheDocument();
  });

  it("remembers the last tab when the panel is reopened", () => {
    renderOverlay();
    fireEvent.click(screen.getByRole("tab", { name: "Search" }));

    cleanup();
    renderOverlay();

    expect(screen.getByRole("tab", { name: "Search" })).toHaveAttribute("aria-selected", "true");
  });

  it("the Search tab still searches the catalog as before", async () => {
    renderOverlay();
    fireEvent.click(screen.getByRole("tab", { name: "Search" }));

    ask(screen.getByPlaceholderText("Type a message…") as HTMLInputElement, "hair loss");

    await waitFor(() => expect(fetchProducts).toHaveBeenCalled());
    expect(askCapellaAi).not.toHaveBeenCalled();
  });
});

describe("Ask AI panel", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.mocked(askCapellaAi).mockReset();
  });

  it("sends the question and shows the AI's reply with its cards", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "This serum suits dry skin.", products: [serum], offers: [], collections: [] });
    renderOverlay();
    const input = openAiTab();

    ask(input, "My skin is dry");

    expect(await screen.findByText("This serum suits dry skin.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Rose Serum/ })).toHaveAttribute("href", "/en/products/rose-serum");
    expect(askCapellaAi).toHaveBeenCalledWith([{ role: "user", text: "My skin is dry" }], "en");
  });

  it("a reply with no cards shows just the text", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "Could you tell me your hair type?", products: [], offers: [], collections: [] });
    renderOverlay();

    ask(openAiTab(), "Shampoo please");

    expect(await screen.findByText("Could you tell me your hair type?")).toBeInTheDocument();
    expect(screen.queryByText("Here's what I found for you 🌿")).not.toBeInTheDocument();
  });

  it("disables the field while the AI answers", async () => {
    let release!: (value: Awaited<ReturnType<typeof askCapellaAi>>) => void;
    vi.mocked(askCapellaAi).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    renderOverlay();
    const input = openAiTab();

    ask(input, "Dandruff");

    await screen.findByText("Dandruff");
    expect(input).toBeDisabled();
    release({ reply: "Done.", products: [], offers: [], collections: [] });
    await waitFor(() => expect(input).not.toBeDisabled());
  });

  it("a follow-up sends the earlier question and reply too", async () => {
    vi.mocked(askCapellaAi)
      .mockResolvedValueOnce({ reply: "Is it dry or oily?", products: [], offers: [], collections: [] })
      .mockResolvedValueOnce({ reply: "Then try this.", products: [], offers: [], collections: [] });
    renderOverlay();
    const input = openAiTab();

    ask(input, "Shampoo please");
    await screen.findByText("Is it dry or oily?");
    ask(input, "Dry");
    await screen.findByText("Then try this.");

    expect(vi.mocked(askCapellaAi).mock.calls[1]![0]).toEqual([
      { role: "user", text: "Shampoo please" },
      { role: "assistant", text: "Is it dry or oily?" },
      { role: "user", text: "Dry" }
    ]);
  });

  it.each([
    [503, "AI_ASSISTANT_UNAVAILABLE", "The AI assistant isn't available right now. Try the Search tab."],
    [429, null, "You've asked a lot of questions. Please wait a few minutes and try again."],
    [502, "AI_ASSISTANT_FAILED", "Something went wrong. Please try again, or use the Search tab."]
  ])("a %s error shows a clear message", async (status, code, message) => {
    vi.mocked(askCapellaAi).mockRejectedValueOnce(new AskCapellaAiError(status, code));
    renderOverlay();

    ask(openAiTab(), "Dandruff");

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("a failed answer is not sent back as part of the conversation", async () => {
    vi.mocked(askCapellaAi)
      .mockRejectedValueOnce(new AskCapellaAiError(502, "AI_ASSISTANT_FAILED"))
      .mockResolvedValueOnce({ reply: "Here you go.", products: [], offers: [], collections: [] });
    renderOverlay();
    const input = openAiTab();

    ask(input, "Dandruff");
    await screen.findByText("Something went wrong. Please try again, or use the Search tab.");
    ask(input, "Dandruff again");
    await screen.findByText("Here you go.");

    expect(vi.mocked(askCapellaAi).mock.calls[1]![0]).toEqual([
      { role: "user", text: "Dandruff" },
      { role: "user", text: "Dandruff again" }
    ]);
  });

  it("keeps its own conversation across reopening, separate from Search", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "Try the serum.", products: [], offers: [], collections: [] });
    renderOverlay();
    ask(openAiTab(), "Dry skin help");
    await screen.findByText("Try the serum.");

    cleanup();
    renderOverlay();

    expect(await screen.findByText("Try the serum.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Search" }));
    const searchPanel = screen.getByRole("tabpanel");
    expect(within(searchPanel).queryByText("Dry skin help")).not.toBeInTheDocument();
  });
});
