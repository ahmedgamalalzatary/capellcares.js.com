import { afterEach, describe, expect, it, vi } from "vitest";

import { API_BASE } from "@/lib/api/client/http";
import { AskCapellaAiError, askCapellaAi } from "@/lib/api/ask-capella-ai";

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const product = {
  id: 1,
  slug: "rose-serum",
  name: { ar: "سيروم الورد", en: "Rose Serum" },
  categoryId: 3,
  variants: [{ id: 11, productId: 1, size: "30ml", price: 200, stock: 4 }]
};

describe("askCapellaAi", () => {
  it("posts the conversation to /api/v1/ai-chat in the page language, never cached", async () => {
    const fetchMock = stubFetch(200, { reply: "Hi", products: [], offers: [], collections: [] });

    await askCapellaAi([{ role: "user", text: "dry skin" }], "ar");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${API_BASE}/api/v1/ai-chat`);
    expect(init.method).toBe("POST");
    expect(init.cache).toBe("no-store");
    expect(new Headers(init.headers).get("x-lang")).toBe("ar");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(String(init.body))).toEqual({ messages: [{ role: "user", text: "dry skin" }] });
  });

  it("returns the reply with its product, offer and collection cards", async () => {
    stubFetch(200, { reply: "Try this.", products: [product], offers: [{ id: 5, slug: "set" }], collections: [] });

    const answer = await askCapellaAi([{ role: "user", text: "dry skin" }], "en");

    expect(answer.reply).toBe("Try this.");
    expect(answer.products.map((item) => item.slug)).toEqual(["rose-serum"]);
    expect(answer.offers.map((item) => item.slug)).toEqual(["set"]);
    expect(answer.collections).toEqual([]);
  });

  it("returns the suggested follow-up questions, keeping only text", async () => {
    stubFetch(200, { reply: "Hi", products: [], followUps: ["How do I use it?", 7, "", "Cheaper?"] });

    const answer = await askCapellaAi([{ role: "user", text: "hi" }], "en");

    expect(answer.followUps).toEqual(["How do I use it?", "Cheaper?"]);
  });

  it("an answer without follow-ups has an empty list", async () => {
    stubFetch(200, { reply: "Hi" });

    const answer = await askCapellaAi([{ role: "user", text: "hi" }], "en");

    expect(answer.followUps).toEqual([]);
  });

  it("a malformed product card is skipped rather than losing the whole answer", async () => {
    stubFetch(200, { reply: "Two picks.", products: [{ ...product, categoryId: null }, { ...product, id: 2, slug: "good" }] });

    const answer = await askCapellaAi([{ role: "user", text: "hi" }], "en");

    expect(answer.products.map((item) => item.slug)).toEqual(["good"]);
  });

  it("an error status comes back as an AskCapellaAiError with the status and the API's code", async () => {
    stubFetch(503, { code: "AI_ASSISTANT_UNAVAILABLE", message: "x" });

    await expect(askCapellaAi([{ role: "user", text: "hi" }], "en")).rejects.toMatchObject({
      name: "AskCapellaAiError",
      status: 503,
      code: "AI_ASSISTANT_UNAVAILABLE"
    });
  });

  it("a network failure or an unreadable answer is an AskCapellaAiError too", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(askCapellaAi([{ role: "user", text: "hi" }], "en")).rejects.toBeInstanceOf(AskCapellaAiError);

    stubFetch(200, { products: [] });
    await expect(askCapellaAi([{ role: "user", text: "hi" }], "en")).rejects.toBeInstanceOf(AskCapellaAiError);

    stubFetch(200, "<html>proxy error</html>");
    await expect(askCapellaAi([{ role: "user", text: "hi" }], "en")).rejects.toBeInstanceOf(AskCapellaAiError);
  });
});
