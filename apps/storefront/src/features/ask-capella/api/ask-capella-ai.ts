import type { Collection, Language, Offer, Product } from "@capella/shared";
import { API_BASE } from "@/infrastructure/api/client/http";
import { normalizeProduct } from "@/infrastructure/api/client/normalizers";
import type { ProductApiShape } from "@/infrastructure/api/client/types";

export type AskCapellaAiTurn = { role: "user" | "assistant"; text: string };

export type AskCapellaAiAnswer = {
  reply: string;
  products: Product[];
  offers: Offer[];
  collections: Collection[];
  /** Short questions the customer might ask next, shown as buttons under the reply. */
  followUps: string[];
  /** The reply points to customer service: the chat shows the WhatsApp and help center buttons under it. */
  customerService?: boolean;
};

/** What the assistant is doing while the customer waits (sent in a streamed answer). */
export type AskCapellaAiProgress =
  | { step: "search"; query: string }
  | { step: "browse" }
  | { step: "details"; name: string }
  | { step: "categories" }
  | { step: "cart" };

const STREAM_TYPE = "application/x-ndjson";

/** status 0 means the request never reached the API (offline, blocked). `code` is the API's error code when it sent one. */
export class AskCapellaAiError extends Error {
  constructor(readonly status: number, readonly code: string | null) {
    super(`Ask Capella AI failed with status ${status}`);
    this.name = "AskCapellaAiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readProgress(event: Record<string, unknown>): AskCapellaAiProgress | null {
  if (event.step === "search" && typeof event.query === "string") return { step: "search", query: event.query };
  if (event.step === "details" && typeof event.name === "string") return { step: "details", name: event.name };
  if (event.step === "browse" || event.step === "categories" || event.step === "cart") return { step: event.step };
  return null;
}

/** Reads a streamed answer line by line: progress steps go to `onProgress`, and the answer (or the error) ends it. */
async function readStream(response: Response, onProgress: (progress: AskCapellaAiProgress) => void): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new AskCapellaAiError(response.status, null);
  const decoder = new TextDecoder();
  let buffered = "";

  const handle = (line: string): { done: true; body: unknown } | null => {
    if (!line.trim()) return null;
    let event: unknown;
    try {
      event = JSON.parse(line);
    } catch {
      return null;
    }
    if (!isRecord(event)) return null;
    if (event.type === "answer") return { done: true, body: event };
    if (event.type === "error") throw new AskCapellaAiError(502, typeof event.code === "string" ? event.code : null);
    if (event.type === "progress") {
      const progress = readProgress(event);
      if (progress) onProgress(progress);
    }
    return null;
  };

  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch {
      throw new AskCapellaAiError(0, null);
    }
    buffered += decoder.decode(chunk.value, { stream: !chunk.done });
    const parts = buffered.split("\n");
    buffered = chunk.done ? "" : parts.pop() ?? "";
    for (const line of parts) {
      const result = handle(line);
      if (result) {
        void reader.cancel().catch(() => {});
        return result.body;
      }
    }
    // The connection closed before the answer came.
    if (chunk.done) throw new AskCapellaAiError(response.status, null);
  }
}

/**
 * Asks the shop's AI assistant; always fresh (no-store), in the page's language.
 * With `onProgress`, the answer is streamed and each step the assistant takes (a search, reading an item) is reported as it happens.
 * With `accessToken` (a signed-in customer), the assistant may read their saved bag.
 */
export async function askCapellaAi(
  messages: AskCapellaAiTurn[],
  lang: Language,
  options: { onProgress?: (progress: AskCapellaAiProgress) => void; accessToken?: string | null } = {}
): Promise<AskCapellaAiAnswer> {
  const headers: Record<string, string> = { "content-type": "application/json", "x-lang": lang };
  if (options.onProgress) headers.accept = `${STREAM_TYPE}, application/json`;
  if (options.accessToken) headers.authorization = `Bearer ${options.accessToken}`;

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/v1/ai-chat`, {
      method: "POST",
      cache: "no-store",
      headers,
      body: JSON.stringify({ messages })
    });
  } catch {
    throw new AskCapellaAiError(0, null);
  }

  // Refusals (not configured, bad request, rate limit) are plain JSON even when a stream was asked for.
  const streamed = options.onProgress && response.ok && (response.headers.get("content-type") ?? "").includes(STREAM_TYPE);
  const body: unknown = streamed
    ? await readStream(response, options.onProgress!)
    : await response.json().catch(() => null);
  if (!response.ok) {
    throw new AskCapellaAiError(response.status, isRecord(body) && typeof body.code === "string" ? body.code : null);
  }
  if (!isRecord(body) || typeof body.reply !== "string") {
    throw new AskCapellaAiError(response.status, null);
  }

  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  return {
    reply: body.reply,
    // Same rule as the product listings: one card that can't be read is dropped, the rest still show.
    products: list(body.products).flatMap((product) => {
      try {
        return [normalizeProduct(product as ProductApiShape)];
      } catch {
        return [];
      }
    }),
    offers: list(body.offers) as Offer[],
    collections: list(body.collections) as Collection[],
    followUps: list(body.followUps).filter((item): item is string => typeof item === "string" && item.trim().length > 0),
    customerService: body.customerService === true
  };
}
