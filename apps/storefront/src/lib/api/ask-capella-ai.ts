import type { Collection, Language, Offer, Product } from "@capella/shared";
import { API_BASE } from "./client/http";
import { normalizeProduct } from "./client/normalizers";
import type { ProductApiShape } from "./client/types";

export type AskCapellaAiTurn = { role: "user" | "assistant"; text: string };

export type AskCapellaAiAnswer = {
  reply: string;
  products: Product[];
  offers: Offer[];
  collections: Collection[];
  /** Short questions the customer might ask next, shown as buttons under the reply. */
  followUps: string[];
};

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

/** Asks the shop's AI assistant; always fresh (no-store), in the page's language. */
export async function askCapellaAi(messages: AskCapellaAiTurn[], lang: Language): Promise<AskCapellaAiAnswer> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/v1/ai-chat`, {
      method: "POST",
      cache: "no-store",
      headers: { "content-type": "application/json", "x-lang": lang },
      body: JSON.stringify({ messages })
    });
  } catch {
    throw new AskCapellaAiError(0, null);
  }

  const body: unknown = await response.json().catch(() => null);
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
    followUps: list(body.followUps).filter((item): item is string => typeof item === "string" && item.trim().length > 0)
  };
}
