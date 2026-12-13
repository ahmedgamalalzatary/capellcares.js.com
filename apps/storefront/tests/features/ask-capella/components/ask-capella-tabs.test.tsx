import { createElement } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Collection, Offer, Product } from "@capella/shared";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => createElement("a", { href, ...rest }, children)
}));

vi.mock("@/infrastructure/api/client", () => ({
  fetchProducts: vi.fn(async () => []),
  fetchCategories: vi.fn(async () => []),
  fetchOffers: vi.fn(async () => []),
  fetchCollections: vi.fn(async () => [])
}));

const auth = vi.hoisted(() => ({ accessToken: null as string | null }));

vi.mock("@/features/auth/state/auth-provider", () => ({
  useAuth: () => ({ user: null, accessToken: auth.accessToken })
}));

vi.mock("@/features/ask-capella/api/ask-capella-ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/ask-capella/api/ask-capella-ai")>();
  return { ...actual, askCapellaAi: vi.fn() };
});

import { AskCapellaAiError, askCapellaAi } from "@/features/ask-capella/api/ask-capella-ai";
import { fetchProducts } from "@/infrastructure/api/client";
import { AskCapellaOverlay } from "@/features/ask-capella/components/ask-capella-overlay";
import { CartProvider, useCart } from "@/features/cart/state/cart-provider";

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

const sizes = { ...serum, id: 2, slug: "aloe-gel", name: { ar: "جل الصبار", en: "Aloe Gel" }, variants: [
  { id: 21, productId: 2, size: "200ml", price: 150, stock: 0 },
  { id: 22, productId: 2, size: "400ml", price: 250, stock: 3 }
] } as Product;
const soldOut = { ...serum, id: 3, slug: "sold-out", name: { ar: "نفد", en: "Sold Out Cream" }, variants: [{ id: 31, productId: 3, size: "50ml", price: 90, stock: 0 }] } as Product;
const offer = { id: 5, slug: "hair-offer", name: { ar: "عرض الشعر", en: "Hair Offer" }, price: 300, originalTotal: 400, stock: 2 } as Offer;
const collection = { id: 6, slug: "dry-set", name: { ar: "مجموعة", en: "Dry Set" }, price: 380, originalTotal: 450, stock: 0 } as Collection;

/** Shows what is really in the bag, so the add buttons are checked against the cart itself. */
function CartProbe() {
  const { lines } = useCart();
  return createElement("div", { "data-testid": "cart" }, JSON.stringify(lines));
}

const cartLines = () => JSON.parse(screen.getByTestId("cart").textContent || "[]");

function renderOverlay(lang: "en" | "ar" = "en") {
  return render(createElement(CartProvider, null, createElement(AskCapellaOverlay, { lang, onClose: vi.fn() }), createElement(CartProbe)));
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
    window.localStorage.clear();
    vi.mocked(askCapellaAi).mockReset();
  });

  it("sends the question and shows the AI's reply with its cards", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "This serum suits dry skin.", products: [serum], offers: [], collections: [], followUps: [] });
    renderOverlay();
    const input = openAiTab();

    ask(input, "My skin is dry");

    expect(await screen.findByText("This serum suits dry skin.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Rose Serum/ })).toHaveAttribute("href", "/en/products/rose-serum");
    expect(askCapellaAi).toHaveBeenCalledWith([{ role: "user", text: "My skin is dry" }], "en", expect.objectContaining({ onProgress: expect.any(Function) }));
  });

  it("a reply with no cards shows just the text", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "Could you tell me your hair type?", products: [], offers: [], collections: [], followUps: [] });
    renderOverlay();

    ask(openAiTab(), "Shampoo please");

    expect(await screen.findByText("Could you tell me your hair type?")).toBeInTheDocument();
    expect(screen.queryByText("Here's what I found for you 🌿")).not.toBeInTheDocument();
  });

  it("the question field stops at 1000 characters, the most the AI chat accepts", () => {
    renderOverlay();
    expect(openAiTab()).toHaveAttribute("maxLength", "1000");
  });

  it("while the AI answers, the field stays writable but the next question can't be sent until the answer lands", async () => {
    let release!: (value: Awaited<ReturnType<typeof askCapellaAi>>) => void;
    vi.mocked(askCapellaAi)
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }))
      .mockResolvedValueOnce({ reply: "Second answer.", products: [], offers: [], collections: [], followUps: [] });
    renderOverlay();
    const input = openAiTab();

    ask(input, "Dandruff");
    await screen.findByText("Dandruff");
    expect(input).not.toBeDisabled();

    ask(input, "And for dry hair?");
    expect(input).toHaveValue("And for dry hair?");
    expect(askCapellaAi).toHaveBeenCalledTimes(1);
    const sendButton = input.closest("form")!.querySelector("button")!;
    expect(sendButton).toBeDisabled();

    release({ reply: "Done.", products: [], offers: [], collections: [], followUps: [] });
    await screen.findByText("Done.");
    // What was typed meanwhile is kept, ready to send.
    expect(input).toHaveValue("And for dry hair?");
    await waitFor(() => expect(sendButton).not.toBeDisabled());
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByText("Second answer.")).toBeInTheDocument();
    expect(askCapellaAi).toHaveBeenCalledTimes(2);
  });

  it("each message reads in its own language's direction: Arabic right-to-left, English left-to-right", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "جربي شامبو ضد القشرة.", products: [], offers: [], collections: [], followUps: [] });
    renderOverlay("en");

    ask(openAiTab(), "عندي قشرة");

    expect((await screen.findByText("جربي شامبو ضد القشرة.")).closest("p")).toHaveAttribute("dir", "rtl");
    expect(screen.getByText("عندي قشرة")).toHaveAttribute("dir", "rtl");
  });

  it("an English reply on the Arabic page reads left-to-right", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "Try the shampoo.", products: [], offers: [], collections: [], followUps: [] });
    renderOverlay("ar");

    ask(screen.getByPlaceholderText("اسألي عن شعرك أو بشرتك…") as HTMLInputElement, "dandruff");

    expect((await screen.findByText("Try the shampoo.")).closest("p")).toHaveAttribute("dir", "ltr");
  });

  it("a reply pointing to customer service shows the footer's WhatsApp and help center buttons under it", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({
      reply: "Our team will sort out your order, just tap a button below.",
      products: [], offers: [], collections: [], followUps: [], customerService: true
    });
    renderOverlay("ar");

    ask(screen.getByPlaceholderText("اسألي عن شعرك أو بشرتك…") as HTMLInputElement, "طلبي اتأخر");

    const whatsapp = await screen.findByRole("link", { name: "خدمة العملاء" });
    expect(whatsapp).toHaveAttribute("href", "https://wa.me/201034668590");
    expect(whatsapp).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("link", { name: "مركز المساعدة" })).toHaveAttribute("href", "/ar/contact");
  });

  it("a shopping reply shows no support buttons", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "Try the shampoo.", products: [], offers: [], collections: [], followUps: [], customerService: false });
    renderOverlay("en");

    ask(openAiTab(), "dandruff");

    await screen.findByText("Try the shampoo.");
    expect(screen.queryByRole("link", { name: "Customer Service" })).not.toBeInTheDocument();
  });

  it("customer service links in a reply open: WhatsApp in a new tab, the help center in the shop", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({
      reply: "Our team can help on https://wa.me/201034668590 or at /en/contact.",
      products: [], offers: [], collections: [], followUps: []
    });
    renderOverlay("en");

    ask(openAiTab(), "I need customer service");

    const whatsapp = await screen.findByRole("link", { name: "Customer Service" });
    expect(whatsapp).toHaveAttribute("href", "https://wa.me/201034668590");
    expect(whatsapp).toHaveAttribute("target", "_blank");
    expect(whatsapp).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(screen.getByRole("link", { name: "Help Center" })).toHaveAttribute("href", "/en/contact");
  });

  it("a follow-up sends the earlier question and reply too", async () => {
    vi.mocked(askCapellaAi)
      .mockResolvedValueOnce({ reply: "Is it dry or oily?", products: [], offers: [], collections: [], followUps: [] })
      .mockResolvedValueOnce({ reply: "Then try this.", products: [], offers: [], collections: [], followUps: [] });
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
      .mockResolvedValueOnce({ reply: "Here you go.", products: [], offers: [], collections: [], followUps: [] });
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

  it("suggested follow-ups under the latest reply send that question when tapped", async () => {
    vi.mocked(askCapellaAi)
      .mockResolvedValueOnce({ reply: "Try the serum.", products: [], offers: [], collections: [], followUps: ["How do I use it?", "Anything cheaper?"] })
      .mockResolvedValueOnce({ reply: "Twice a day.", products: [], offers: [], collections: [], followUps: [] });
    renderOverlay();
    ask(openAiTab(), "Dry skin help");

    const suggestions = await screen.findByRole("group", { name: "Suggested questions" });
    expect(within(suggestions).getAllByRole("button").map((button) => button.textContent)).toEqual(["How do I use it?", "Anything cheaper?"]);

    fireEvent.click(within(suggestions).getByRole("button", { name: "How do I use it?" }));

    await screen.findByText("Twice a day.");
    expect(vi.mocked(askCapellaAi).mock.calls[1]![0]).toEqual([
      { role: "user", text: "Dry skin help" },
      { role: "assistant", text: "Try the serum." },
      { role: "user", text: "How do I use it?" }
    ]);
    // Only the latest reply offers suggestions; the earlier ones are gone.
    expect(screen.queryByRole("group", { name: "Suggested questions" })).not.toBeInTheDocument();
  });

  it("New chat clears the conversation, so the next question starts fresh", async () => {
    vi.mocked(askCapellaAi)
      .mockResolvedValueOnce({ reply: "Try the serum.", products: [], offers: [], collections: [], followUps: ["How do I use it?"] })
      .mockResolvedValueOnce({ reply: "Here is a shampoo.", products: [], offers: [], collections: [], followUps: [] });
    renderOverlay();
    const input = openAiTab();
    expect(screen.queryByRole("button", { name: "New chat" })).not.toBeInTheDocument();

    ask(input, "Dry skin help");
    await screen.findByText("Try the serum.");
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));

    expect(screen.queryByText("Try the serum.")).not.toBeInTheDocument();
    expect(screen.queryByText("Dry skin help")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Suggested questions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New chat" })).not.toBeInTheDocument();

    ask(input, "Shampoo");
    await screen.findByText("Here is a shampoo.");
    expect(vi.mocked(askCapellaAi).mock.calls[1]![0]).toEqual([{ role: "user", text: "Shampoo" }]);

    cleanup();
    renderOverlay();
    expect(await screen.findByText("Here is a shampoo.")).toBeInTheDocument();
    expect(screen.queryByText("Try the serum.")).not.toBeInTheDocument();
  });

  it("shows New chat and the suggestions label in Arabic on the Arabic site", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "جربي السيروم.", products: [], offers: [], collections: [], followUps: ["طريقة الاستخدام؟"] });
    renderOverlay("ar");
    ask(screen.getByPlaceholderText("اسألي عن شعرك أو بشرتك…") as HTMLInputElement, "بشرتي جافة");

    expect(await screen.findByRole("group", { name: "أسئلة مقترحة" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "محادثة جديدة" })).toBeInTheDocument();
  });

  it("a product card in the reply puts its cheapest in-stock size in the bag", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "Try these.", products: [serum, sizes], offers: [], collections: [], followUps: [] });
    renderOverlay();
    ask(openAiTab(), "Dry skin");
    await screen.findByText("Try these.");

    fireEvent.click(screen.getByRole("button", { name: "Add to cart: Aloe Gel" }));

    expect(cartLines()).toEqual([{ type: "product", productId: 2, variantId: 22, qty: 1 }]);
    expect(screen.getByRole("link", { name: /Aloe Gel/ })).toHaveAttribute("href", "/en/products/aloe-gel");
    // The row shows the size the button adds, not the sold-out first size.
    expect(screen.getByRole("link", { name: /Aloe Gel/ })).toHaveTextContent("400ml");
  });

  it("after adding, the card shows the quantity in the bag and can change it", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "Try this.", products: [serum], offers: [], collections: [], followUps: [] });
    renderOverlay();
    ask(openAiTab(), "Dry skin");
    await screen.findByText("Try this.");

    fireEvent.click(screen.getByRole("button", { name: "Add to cart: Rose Serum" }));
    expect(await screen.findByText("Added")).toBeInTheDocument();

    const more = await screen.findByRole("button", { name: "+: Rose Serum" }, { timeout: 3000 });
    fireEvent.click(more);
    expect(cartLines()).toEqual([{ type: "product", productId: 1, variantId: 11, qty: 2 }]);
    fireEvent.click(screen.getByRole("button", { name: "−: Rose Serum" }));
    fireEvent.click(screen.getByRole("button", { name: "−: Rose Serum" }));
    expect(cartLines()).toEqual([]);
    expect(screen.getByRole("button", { name: "Add to cart: Rose Serum" })).toBeInTheDocument();
  });

  it("offers can be added from the reply; sold-out items have no add button", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "Some picks.", products: [soldOut], offers: [offer], collections: [collection], followUps: [] });
    renderOverlay();
    ask(openAiTab(), "Deals");
    await screen.findByText("Some picks.");

    expect(screen.queryByRole("button", { name: "Add to cart: Sold Out Cream" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add to cart: Dry Set" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add to cart: Hair Offer" }));

    expect(cartLines()).toEqual([{ type: "offer", offerId: 5, qty: 1 }]);
  });

  it("while the AI works, the waiting bubble says what it is doing", async () => {
    let release!: (value: Awaited<ReturnType<typeof askCapellaAi>>) => void;
    vi.mocked(askCapellaAi).mockImplementationOnce((_messages, _lang, options) => {
      options?.onProgress?.({ step: "search", query: "dandruff" });
      return new Promise((resolve) => { release = resolve; });
    });
    renderOverlay();

    ask(openAiTab(), "Flakes");

    expect(await screen.findByText("Searching for “dandruff”…")).toBeInTheDocument();
    release({ reply: "Try the shampoo.", products: [], offers: [], collections: [], followUps: [] });
    expect(await screen.findByText("Try the shampoo.")).toBeInTheDocument();
    expect(screen.queryByText("Searching for “dandruff”…")).not.toBeInTheDocument();
  });

  it("each kind of step has its own words, in Arabic too", async () => {
    let release!: (value: Awaited<ReturnType<typeof askCapellaAi>>) => void;
    let report!: (step: Parameters<NonNullable<NonNullable<Parameters<typeof askCapellaAi>[2]>["onProgress"]>>[0]) => void;
    vi.mocked(askCapellaAi).mockImplementationOnce((_messages, _lang, options) => {
      report = options!.onProgress!;
      return new Promise((resolve) => { release = resolve; });
    });
    renderOverlay("ar");
    ask(screen.getByPlaceholderText("اسألي عن شعرك أو بشرتك…") as HTMLInputElement, "قشرة");
    await screen.findByText("قشرة");

    act(() => report({ step: "details", name: "شامبو ضد القشرة" }));
    expect(screen.getByText("أقرأ عن شامبو ضد القشرة…")).toBeInTheDocument();
    act(() => report({ step: "categories" }));
    expect(screen.getByText("أراجع الأقسام…")).toBeInTheDocument();
    act(() => report({ step: "browse" }));
    expect(screen.getByText("أتصفح المتجر…")).toBeInTheDocument();
    act(() => report({ step: "cart" }));
    expect(screen.getByText("أراجع سلتك…")).toBeInTheDocument();
    release({ reply: "تم.", products: [], offers: [], collections: [], followUps: [] });
    await screen.findByText("تم.");
  });

  it("a signed-in customer's question carries their login, so the assistant can read their bag", async () => {
    vi.mocked(askCapellaAi).mockResolvedValue({ reply: "Done.", products: [], offers: [], collections: [], followUps: [] });
    auth.accessToken = "customer-token";
    try {
      renderOverlay();
      ask(openAiTab(), "What's in my bag?");
      await screen.findByText("Done.");
      expect(askCapellaAi).toHaveBeenLastCalledWith(expect.any(Array), "en", expect.objectContaining({ accessToken: "customer-token" }));
    } finally {
      auth.accessToken = null;
    }
  });

  it("a guest's question is sent without a login", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "Done.", products: [], offers: [], collections: [], followUps: [] });
    renderOverlay();
    ask(openAiTab(), "Hi");
    await screen.findByText("Done.");
    expect(vi.mocked(askCapellaAi).mock.calls[0]![2]?.accessToken ?? null).toBeNull();
  });

  it("keeps its own conversation across reopening, separate from Search", async () => {
    vi.mocked(askCapellaAi).mockResolvedValueOnce({ reply: "Try the serum.", products: [], offers: [], collections: [], followUps: [] });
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
