import { Router } from "express";
import { z } from "zod";
import { wrapAsync } from "../../lib/async-route.js";
import type { LocalizedRequest } from "../../middlewares/locale.middleware.js";
import { rateLimit } from "../../middlewares/rate-limit.middleware.js";
import { AiProviderError, createChatCompletion, readAiProviderConfig, type AiProviderConfig } from "./ai-provider.js";
import { buildAssistantCards } from "./assistant-cards.js";
import { getAssistantCatalog } from "./assistant-catalog.repository.js";
import { AssistantChatError, runAssistantChat } from "./assistant-chat.service.js";

/** Only the latest turns go to the provider: enough context for a follow-up, without a long thread growing every request. */
const MAX_TURNS_SENT = 10;

const chatRequest = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    text: z.string().trim().min(1).max(1000)
  })).min(1).max(20)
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
          loadCatalog: getAssistantCatalog
        });
        const cards = await buildAssistantCards(lang, answer.picks);
        return res.json({ reply: answer.reply, ...cards, followUps: answer.followUps });
      } catch (error) {
        if (error instanceof AiProviderError || error instanceof AssistantChatError) {
          // The message is ours (status or reason only), never the provider's body, so it is safe to log.
          console.warn(`AI assistant failed: ${error.message}`);
          return res.status(502).json({ code: "AI_ASSISTANT_FAILED", message: "The assistant could not answer right now" });
        }
        throw error;
      }
    })
  );

  return router;
}
