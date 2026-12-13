import { afterEach, describe, expect, it, vi } from "vitest";

import { API_BASE } from "@/infrastructure/api/client/http";
import { AskCapellaAiError, askCapellaAi } from "@/features/ask-capella/api/ask-capella-ai";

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

  it("sends the signed-in customer's login so the assistant can read their bag, and no login for a guest", async () => {
    const fetchMock = stubFetch(200, { reply: "Hi" });

    await askCapellaAi([{ role: "user", text: "my bag" }], "en", { accessToken: "customer-token" });
    await askCapellaAi([{ role: "user", text: "my bag" }], "en");

    const [, signedIn] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const [, guest] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(new Headers(signedIn.headers).get("authorization")).toBe("Bearer customer-token");
    expect(new Headers(guest.headers).get("authorization")).toBeNull();
  });

  it("says whether the reply points to customer service, false when the API leaves it out", async () => {
    stubFetch(200, { reply: "Our team can help.", customerService: true });
    expect((await askCapellaAi([{ role: "user", text: "help" }], "en")).customerService).toBe(true);

    stubFetch(200, { reply: "Hi" });
    expect((await askCapellaAi([{ role: "user", text: "hi" }], "en")).customerService).toBe(false);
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

  describe("streamed", () => {
    /** A response that arrives in pieces, the way a streamed answer does (a line may be split across pieces). */
    function stubStream(chunks: string[], status = 200) {
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
          controller.close();
        }
      });
      const fetchMock = vi.fn(async () => new Response(body, { status, headers: { "content-type": "application/x-ndjson; charset=utf-8" } }));
      vi.stubGlobal("fetch", fetchMock);
      return fetchMock;
    }

    it("asks for a stream, reports each progress step, and returns the answer", async () => {
      const fetchMock = stubStream([
        "{\"type\":\"progress\",\"step\":\"search\",\"query\":\"dandruff\"}\n{\"type\":\"progr",
        "ess\",\"step\":\"details\",\"name\":\"Rose Serum\"}\n{\"type\":\"progress\",\"step\":\"cart\"}\n",
        JSON.stringify({ type: "answer", reply: "Try this.", products: [product], offers: [], collections: [], followUps: ["How?"] }) + "\n"
      ]);
      const steps: unknown[] = [];

      const answer = await askCapellaAi([{ role: "user", text: "dandruff" }], "en", { onProgress: (step) => steps.push(step) });

      const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(new Headers(init.headers).get("accept")).toContain("application/x-ndjson");
      expect(steps).toEqual([{ step: "search", query: "dandruff" }, { step: "details", name: "Rose Serum" }, { step: "cart" }]);
      expect(answer.reply).toBe("Try this.");
      expect(answer.products.map((item) => item.slug)).toEqual(["rose-serum"]);
      expect(answer.followUps).toEqual(["How?"]);
    });

    it("an error line ends the stream with an AskCapellaAiError carrying its code", async () => {
      stubStream(["{\"type\":\"progress\",\"step\":\"browse\"}\n", "{\"type\":\"error\",\"code\":\"AI_ASSISTANT_FAILED\"}\n"]);

      await expect(askCapellaAi([{ role: "user", text: "hi" }], "en", { onProgress: () => {} })).rejects.toMatchObject({
        name: "AskCapellaAiError",
        status: 502,
        code: "AI_ASSISTANT_FAILED"
      });
    });

    it("a stream that stops before the answer is an AskCapellaAiError", async () => {
      stubStream(["{\"type\":\"progress\",\"step\":\"browse\"}\n"]);

      await expect(askCapellaAi([{ role: "user", text: "hi" }], "en", { onProgress: () => {} })).rejects.toBeInstanceOf(AskCapellaAiError);
    });

    it("a refusal sent as plain JSON is still read, with its status and code", async () => {
      stubFetch(429, { code: "RATE_LIMITED" });

      await expect(askCapellaAi([{ role: "user", text: "hi" }], "en", { onProgress: () => {} })).rejects.toMatchObject({ status: 429 });
    });

    it("without a progress callback, no stream is asked for", async () => {
      const fetchMock = stubFetch(200, { reply: "Hi" });

      await askCapellaAi([{ role: "user", text: "hi" }], "en");

      const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(new Headers(init.headers).get("accept")).toBeNull();
    });
  });
});
