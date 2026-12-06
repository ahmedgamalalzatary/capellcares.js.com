import { Router } from "express";
import { z } from "zod";
import { wrapAsync } from "../../lib/async-route.js";
import { softAuthMiddleware, type AuthenticatedRequest } from "../../middlewares/auth.middleware.js";
import type { LocalizedRequest } from "../../middlewares/locale.middleware.js";
import { getCart } from "../cart/cart.service.js";
import { rateLimit } from "../../middlewares/rate-limit.middleware.js";
import { AiProviderError, createChatCompletion, readAiProviderConfig, type AiProviderConfig } from "./ai-provider.js";
import { buildAssistantCards } from "./assistant-cards.js";
import { getAssistantCatalog } from "./assistant-catalog.repository.js";
import { AssistantChatError, MAX_REPLY_LENGTH, runAssistantChat, type AssistantProgress } from "./assistant-chat.service.js";

const STREAM_TYPE = "application/x-ndjson";

/** Only the latest turns go to the provider: enough context for a follow-up, without a long thread growing every request. */
const MAX_TURNS_SENT = 10;
const MAX_QUESTION_LENGTH = 1000;

// A question is capped at 1000 characters; the assistant's own replies (sent back as history) may be as long as it is allowed to write.
const chatRequest = z.object({
  messages: z.array(z.discriminatedUnion("role", [
    z.object({ role: z.literal("user"), text: z.string().trim().min(1).max(MAX_QUESTION_LENGTH) }),
    z.object({ role: z.literal("assistant"), text: z.string().trim().min(1).max(MAX_REPLY_LENGTH) })
  ])).min(1).max(20)
}).refine((body) => body.messages.at(-1)?.role === "user", { message: "The last message must be the customer's" });

type AssistantRouterOptions = {
  readConfig?: () => AiProviderConfig | null;
  fetchImpl?: typeof fetch;
  rateLimit?: { max: number; windowMs: number; keyPrefix: string };
};

export function createAssistantRouter(options: AssistantRouterOptions = {}) {
  const readConfig = options.readConfig ?? (() => readAiProviderConfig());
  const router = Router();

  router.post(
    "/ai-chat",
    rateLimit(options.rateLimit ?? { max: 20, windowMs: 10 * 60 * 1000, keyPrefix: "ai-chat" }),
    // A signed-in customer's assistant may read their saved bag; a guest, or a token that has expired, is answered without it.
    softAuthMiddleware,
    wrapAsync(async (req, res) => {
      res.set("Cache-Control", "no-store");

      const config = readConfig();
      if (!config) {
        return res.status(503).json({ code: "AI_ASSISTANT_UNAVAILABLE", message: "The assistant is not available" });
      }

      const parsed = chatRequest.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ code: "INVALID_REQUEST", message: parsed.error.issues[0]?.message ?? "Invalid request" });
      }

      const lang = (req as LocalizedRequest).locale ?? "ar";
      const customerId = (req as AuthenticatedRequest).user?.id;
      // A client that asks for a stream gets one JSON object per line: progress steps while the assistant works, then the answer or an error.
      // Refusals above stay plain JSON with their status, since nothing has been sent yet.
      const stream = (req.get("accept") ?? "").includes(STREAM_TYPE);
      const writeLine = (event: Record<string, unknown>) => {
        if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(event)}\n`);
      };
      if (stream) {
        res.status(200);
        res.set({ "Content-Type": `${STREAM_TYPE}; charset=utf-8`, "X-Accel-Buffering": "no" });
        res.flushHeaders();
      }

      try {
        const answer = await runAssistantChat({
          lang,
          history: parsed.data.messages.slice(-MAX_TURNS_SENT),
          complete: (messages, tools, callOptions) =>
            createChatCompletion({
              config,
              messages,
              tools,
              json: callOptions?.json,
              timeoutMs: callOptions?.timeoutMs,
              fetchImpl: options.fetchImpl
            }),
          loadCatalog: getAssistantCatalog,
          loadCart: customerId == null ? undefined : () => getCart(customerId),
          onProgress: stream ? (progress: AssistantProgress) => writeLine({ type: "progress", ...progress }) : undefined
        });
        const cards = await buildAssistantCards(lang, answer.picks);
        const body = { reply: answer.reply, ...cards, followUps: answer.followUps, customerService: answer.customerService };
        if (!stream) return res.json(body);
        writeLine({ type: "answer", ...body });
        return res.end();
      } catch (error) {
        const known = error instanceof AiProviderError || error instanceof AssistantChatError;
        // The message is ours (status or reason only), never the provider's body, so it is safe to log.
        if (known) console.warn(`AI assistant failed: ${error.message}`);
        if (!stream) {
          if (known) return res.status(502).json({ code: "AI_ASSISTANT_FAILED", message: "The assistant could not answer right now" });
          throw error;
        }
        // The status is already sent, so a failure mid-stream is told in the last line.
        if (!known) console.error("AI assistant stream failed", error);
        writeLine({ type: "error", code: "AI_ASSISTANT_FAILED" });
        return res.end();
      }
    })
  );

  return router;
}
