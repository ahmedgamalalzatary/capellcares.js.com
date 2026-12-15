import { z } from "zod";
import { getDict, type Language } from "@capella/shared";
import type { StoredCartLine } from "@capella/database/drizzle/schema";
import type { AiChatMessage, AiCompletion, AiToolCall, AiToolDefinition } from "./ai-provider.js";
import type { AssistantCatalog } from "./assistant-catalog.types.js";
import {
  ANSWER_NOW_INSTRUCTION,
  CARDS_AS_JSON_INSTRUCTION,
  MAX_FOLLOW_UPS,
  MAX_FOLLOW_UP_LENGTH,
  MAX_PICKS_PER_TYPE,
  answerToolDefinition,
  buildSystemPrompt
} from "./assistant-prompt.js";
import { assistantToolDefinitions, cartToolDefinition, runAssistantTool, type AssistantToolResult } from "./assistant-tools.js";

export type AssistantTurn = { role: "user" | "assistant"; text: string };

export type AssistantPicks = { products: string[]; offers: string[]; collections: string[] };

/** `customerService`: the reply points the customer to customer service, so the chat shows the support links under it. */
export type AssistantChatResult = { reply: string; picks: AssistantPicks; followUps: string[]; customerService: boolean };

/** What the assistant is doing right now, for the customer to see while they wait. */
export type AssistantProgress =
  | { step: "search"; query: string }
  | { step: "browse" }
  | { step: "details"; name: string }
  | { step: "categories" }
  | { step: "cart" };

const MAX_PROGRESS_QUERY_LENGTH = 80;

/** The step a tool call is about to take, or null when there is nothing worth showing (an unknown tool, or an item we don't sell). */
function progressOf(catalog: AssistantCatalog, lang: Language, name: string, rawArguments: string): AssistantProgress | null {
  let args: Record<string, unknown> = {};
  try {
    const parsed: unknown = rawArguments.trim() ? JSON.parse(rawArguments) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) args = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  if (name === "list_categories") return { step: "categories" };
  if (name === "get_cart") return { step: "cart" };
  if (name === "search_catalog") {
    const query = typeof args.query === "string" ? args.query.trim().slice(0, MAX_PROGRESS_QUERY_LENGTH) : "";
    return query ? { step: "search", query } : { step: "browse" };
  }
  if (name === "get_item") {
    const items = args.type === "offer" ? catalog.offers : args.type === "collection" ? catalog.collections : args.type === "product" ? catalog.products : [];
    const item = (items as Array<{ slug: string; name: { ar: string; en: string } }>).find((row) => row.slug === args.slug);
    if (!item) return null;
    const itemName = (item.name[lang] || item.name.ar || item.name.en).trim();
    return itemName ? { step: "details", name: itemName } : null;
  }
  return null;
}

/** The model did not produce a usable answer (none in time, empty, or never called answer). Provider failures stay AiProviderError. */
export class AssistantChatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssistantChatError";
  }
}

/** No round limit by default: the model decides how many search turns it needs. The time budget is the stop. */
const DEFAULT_MAX_ROUNDS = Number.POSITIVE_INFINITY;
/** Under nginx's 60s proxy timeout. A slow model can take 35s+ for a question it searches widely. */
const DEFAULT_DEADLINE_MS = 55_000;
/** The longest reply the assistant may give; the chat route accepts it back as history. */
export const MAX_REPLY_LENGTH = 2000;
/** With this little of the budget left, the next turn must answer, so a model still searching doesn't run out the clock. */
const FINAL_TURN_RESERVE_MS = 25_000;

const slugList = z.array(z.string().trim().min(1).max(191)).optional();
const answerArgs = z.object({
  reply: z.string().trim().min(1).max(MAX_REPLY_LENGTH),
  products: slugList,
  offers: slugList,
  collections: slugList,
  // Read loosely: a bad suggestion is dropped, it never spoils the answer.
  followUps: z.unknown().optional(),
  // Read loosely too: some models quote booleans ("true").
  customerService: z.unknown().optional()
});

/** The support buttons' names in both languages (the footer's own words), plus WhatsApp. */
const SUPPORT_WORDS = [getDict("ar"), getDict("en")]
  .flatMap((dict) => [dict.footer.connectWhatsapp, dict.footer.helpcenter, dict.footer.whatsapp])
  .map((word) => word.toLowerCase());

/** A reply that sends the customer to the support buttons by name shows them, even when a small model forgot to set customerService. */
function namesSupport(reply: string): boolean {
  const text = reply.toLowerCase();
  return SUPPORT_WORDS.some((word) => text.includes(word));
}

function readFollowUps(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const texts = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item.length <= MAX_FOLLOW_UP_LENGTH);
  return [...new Set(texts)].slice(0, MAX_FOLLOW_UPS);
}

function uniqueCapped(slugs: string[] | undefined): string[] {
  return [...new Set(slugs ?? [])].slice(0, MAX_PICKS_PER_TYPE);
}

/** Some providers wrap JSON in a Markdown code fence. */
function unfence(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1");
}

function parseAnswer(rawArguments: string): { ok: true; result: AssistantChatResult } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(unfence(rawArguments));
  } catch {
    return { ok: false, error: "Arguments are not valid JSON." };
  }
  const parsed = answerArgs.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "arguments"}: ${issue.message}`).join("; ");
    return { ok: false, error: `Invalid arguments: ${issues}` };
  }
  return {
    ok: true,
    result: {
      reply: parsed.data.reply,
      picks: {
        products: uniqueCapped(parsed.data.products),
        offers: uniqueCapped(parsed.data.offers),
        collections: uniqueCapped(parsed.data.collections)
      },
      followUps: readFollowUps(parsed.data.followUps),
      customerService: parsed.data.customerService === true || parsed.data.customerService === "true" || namesSupport(parsed.data.reply)
    }
  };
}

function toolMessage(call: AiToolCall, result: AssistantToolResult): AiChatMessage {
  return { role: "tool", tool_call_id: call.id, content: JSON.stringify(result.ok ? result.data : { error: result.error }) };
}

/** Arabic when the message has at least as many Arabic letters as Latin ones; null when it has neither (numbers, emoji). */
function messageLanguage(text: string): "Arabic" | "English" | null {
  const arabic = text.match(/[؀-ۿ]/g)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  if (arabic === 0 && latin === 0) return null;
  return arabic >= latin ? "Arabic" : "English";
}

const noPicks = (): AssistantPicks => ({ products: [], offers: [], collections: [] });

/** A text reply: a JSON answer object when the model wrote one (always on the final turn), otherwise the words themselves with no cards. */
function readTextReply(content: string | null, finalRound: boolean): AssistantChatResult {
  const text = content?.trim() ?? "";
  if (!text) throw new AssistantChatError("The assistant gave an empty reply");

  const looksLikeJson = unfence(text).startsWith("{");
  if (finalRound || looksLikeJson) {
    const answer = parseAnswer(text);
    if (answer.ok) return answer.result;
    // Broken JSON must never reach the customer as their reply.
    if (looksLikeJson || finalRound) throw new AssistantChatError("The assistant's final answer was not valid JSON");
  }
  return { reply: text, picks: noPicks(), followUps: [], customerService: namesSupport(text) };
}

/**
 * One customer question: the model searches the catalog for as many turns as it decides (or up to `maxRounds` when given).
 * When the rounds or the time budget run low, it gets one last turn with no tools where it must answer as a JSON object.
 * (Tools are removed rather than narrowed to "answer" because some models, such as Xiaomi MiMo, call tools they were not offered.)
 * The catalog is loaded on the first tool call and reused, and the whole question shares one time budget.
 */
export async function runAssistantChat(input: {
  lang: Language;
  history: AssistantTurn[];
  complete: (messages: AiChatMessage[], tools: AiToolDefinition[], options: { json?: boolean; timeoutMs: number }) => Promise<AiCompletion>;
  loadCatalog: () => Promise<AssistantCatalog>;
  /** Given only for a signed-in customer: their saved bag, read on the first get_cart call. */
  loadCart?: () => Promise<StoredCartLine[]>;
  maxRounds?: number;
  deadlineMs?: number;
  now?: () => number;
  /** Called as each catalog step starts, so the customer can see the assistant working. */
  onProgress?: (progress: AssistantProgress) => void;
}): Promise<AssistantChatResult> {
  const now = input.now ?? Date.now;
  const deadline = now() + (input.deadlineMs ?? DEFAULT_DEADLINE_MS);
  const maxRounds = input.maxRounds ?? DEFAULT_MAX_ROUNDS;
  // Every model call is cut off when the question's budget ends, so the whole question never runs past it.
  const timeLeft = () => Math.max(1, deadline - now());

  let catalog: Promise<AssistantCatalog> | null = null;
  const getCatalog = () => (catalog ??= input.loadCatalog());
  // A failed read is kept as null, so the model is told once per call that the bag can't be read, without retrying the database every time.
  let cart: Promise<StoredCartLine[] | null> | null = null;
  const loadCart = input.loadCart;
  const getCart = () => (cart ??= loadCart ? loadCart().catch(() => null) : Promise.resolve(null));
  // Loads are shared by every tool call, so they are never cancelled; this question just stops waiting for them when its budget ends.
  const withinBudget = <T>(load: Promise<T>) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new AssistantChatError("The assistant ran out of time")), timeLeft());
    });
    return Promise.race([load, expired]).finally(() => clearTimeout(timer));
  };
  const signedIn = loadCart !== undefined;
  const tools = [...assistantToolDefinitions, ...(signedIn ? [cartToolDefinition] : []), answerToolDefinition];

  const messages: AiChatMessage[] = [
    { role: "system", content: buildSystemPrompt(input.lang, { signedIn }) },
    ...input.history.map((turn): AiChatMessage => ({ role: turn.role, content: turn.text }))
  ];
  // Models drift into the language of the catalog data (mostly Arabic), so the reply language is stated right before they answer.
  const latest = [...input.history].reverse().find((turn) => turn.role === "user");
  const language = (latest && messageLanguage(latest.text)) ?? (input.lang === "ar" ? "Arabic" : "English");
  messages.push({ role: "system", content: `The customer's latest message is in ${language}. Reply in ${language}.` });
  // Models open every reply with a greeting unless told otherwise; once the chat has started, the reply goes straight to the answer.
  if (input.history.some((turn) => turn.role === "assistant")) {
    messages.push({ role: "system", content: "This is a follow-up in an ongoing chat: do not greet the customer again, answer directly." });
  }

  // Set when a search turn was cut off at the reserve: the next turn must answer.
  let cutOff = false;
  for (let round = 0; round <= maxRounds; round += 1) {
    if (now() > deadline) throw new AssistantChatError("The assistant ran out of time");

    const finalRound = cutOff || round === maxRounds || deadline - now() <= FINAL_TURN_RESERVE_MS;
    if (finalRound) messages.push({ role: "system", content: ANSWER_NOW_INSTRUCTION });
    let completion: AiCompletion;
    if (finalRound) {
      completion = await input.complete(messages, [], { json: true, timeoutMs: timeLeft() });
    } else {
      // A search turn stops where the answer's reserve begins, so a slow model can't use up the time the answer needs.
      try {
        completion = await input.complete(messages, tools, { timeoutMs: Math.max(1, deadline - now() - FINAL_TURN_RESERVE_MS) });
      } catch (error) {
        // Failing early (a provider error) still ends the question; cut off at the reserve, it answers from what it found so far.
        if (deadline - now() > FINAL_TURN_RESERVE_MS) throw error;
        cutOff = true;
        continue;
      }
    }

    if (completion.toolCalls.length === 0) {
      const result = readTextReply(completion.content, finalRound);
      const searched = catalog !== null;
      const hasPicks = result.picks.products.length + result.picks.offers.length + result.picks.collections.length > 0;
      // A plain-text reply after searching usually names items but gives no slugs, so it would show no cards: ask once for the same answer as JSON.
      if (finalRound || !searched || hasPicks || now() > deadline) return result;
      messages.push({ role: "assistant", content: result.reply }, { role: "system", content: CARDS_AS_JSON_INSTRUCTION });
      // The reply is already good: if asking for its cards fails, it is shown without them.
      const withCards = await input.complete(messages, [], { json: true, timeoutMs: timeLeft() }).catch(() => null);
      const answer = withCards?.content ? parseAnswer(withCards.content) : null;
      return answer?.ok ? answer.result : result;
    }

    // A valid answer ends the question, even when the model batched it with other calls.
    const answerCall = completion.toolCalls.find((call) => call.function.name === "answer");
    const answer = answerCall ? parseAnswer(answerCall.function.arguments) : null;
    if (answer?.ok) return answer.result;

    messages.push({ role: "assistant", content: completion.content, tool_calls: completion.toolCalls });
    for (const call of completion.toolCalls) {
      if (call.function.name === "answer") {
        messages.push(toolMessage(call, { ok: false, error: answer && !answer.ok ? answer.error : "Invalid answer." }));
      } else if (finalRound) {
        messages.push(toolMessage(call, { ok: false, error: "No more searches. Call answer." }));
      } else {
        const loaded = await withinBudget(getCatalog());
        const progress = input.onProgress ? progressOf(loaded, input.lang, call.function.name, call.function.arguments) : null;
        if (progress) input.onProgress?.(progress);
        if (call.function.name === "get_cart" && signedIn) {
          const lines = await withinBudget(getCart());
          if (!lines) {
            messages.push(toolMessage(call, { ok: false, error: "The bag could not be read right now." }));
            continue;
          }
          messages.push(toolMessage(call, runAssistantTool(loaded, call.function.name, call.function.arguments, { cart: lines })));
          continue;
        }
        messages.push(toolMessage(call, runAssistantTool(loaded, call.function.name, call.function.arguments)));
      }
    }
    // The final turn gets one chance; a model that still won't answer ends the question.
    if (finalRound) break;
  }

  throw new AssistantChatError("The assistant did not answer");
}
