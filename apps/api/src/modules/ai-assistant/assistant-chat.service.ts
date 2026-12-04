import { z } from "zod";
import type { Language } from "@capella/shared";
import type { AiChatMessage, AiCompletion, AiToolCall, AiToolDefinition } from "./ai-provider.js";
import type { AssistantCatalog } from "./assistant-catalog.types.js";
import { ANSWER_NOW_INSTRUCTION, MAX_PICKS_PER_TYPE, answerToolDefinition, buildSystemPrompt } from "./assistant-prompt.js";
import { assistantToolDefinitions, runAssistantTool, type AssistantToolResult } from "./assistant-tools.js";

export type AssistantTurn = { role: "user" | "assistant"; text: string };

export type AssistantPicks = { products: string[]; offers: string[]; collections: string[] };

export type AssistantChatResult = { reply: string; picks: AssistantPicks };

/** The model did not produce a usable answer (none in time, empty, or never called answer). Provider failures stay AiProviderError. */
export class AssistantChatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssistantChatError";
  }
}

const DEFAULT_MAX_ROUNDS = 4;
const DEFAULT_DEADLINE_MS = 60_000;

const slugList = z.array(z.string().trim().min(1).max(191)).optional();
const answerArgs = z.object({
  reply: z.string().trim().min(1).max(2000),
  products: slugList,
  offers: slugList,
  collections: slugList
});

function uniqueCapped(slugs: string[] | undefined): string[] {
  return [...new Set(slugs ?? [])].slice(0, MAX_PICKS_PER_TYPE);
}

function parseAnswer(rawArguments: string): { ok: true; result: AssistantChatResult } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(rawArguments);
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
      }
    }
  };
}

function toolMessage(call: AiToolCall, result: AssistantToolResult): AiChatMessage {
  return { role: "tool", tool_call_id: call.id, content: JSON.stringify(result.ok ? result.data : { error: result.error }) };
}

/**
 * One customer question: the model may search the catalog for up to `maxRounds` turns, then gets one last turn where answering is the only option.
 * The catalog is loaded on the first tool call and reused, and the whole question shares one time budget.
 */
export async function runAssistantChat(input: {
  lang: Language;
  history: AssistantTurn[];
  complete: (messages: AiChatMessage[], tools: AiToolDefinition[]) => Promise<AiCompletion>;
  loadCatalog: () => Promise<AssistantCatalog>;
  maxRounds?: number;
  deadlineMs?: number;
  now?: () => number;
}): Promise<AssistantChatResult> {
  const now = input.now ?? Date.now;
  const deadline = now() + (input.deadlineMs ?? DEFAULT_DEADLINE_MS);
  const maxRounds = input.maxRounds ?? DEFAULT_MAX_ROUNDS;

  let catalog: Promise<AssistantCatalog> | null = null;
  const getCatalog = () => (catalog ??= input.loadCatalog());

  const messages: AiChatMessage[] = [
    { role: "system", content: buildSystemPrompt(input.lang) },
    ...input.history.map((turn): AiChatMessage => ({ role: turn.role, content: turn.text }))
  ];

  for (let round = 0; round <= maxRounds; round += 1) {
    if (now() > deadline) throw new AssistantChatError("The assistant ran out of time");

    const finalRound = round === maxRounds;
    if (finalRound) messages.push({ role: "system", content: ANSWER_NOW_INSTRUCTION });
    const tools = finalRound ? [answerToolDefinition] : [...assistantToolDefinitions, answerToolDefinition];
    const completion = await input.complete(messages, tools);

    if (completion.toolCalls.length === 0) {
      const reply = completion.content?.trim();
      if (!reply) throw new AssistantChatError("The assistant gave an empty reply");
      return { reply, picks: { products: [], offers: [], collections: [] } };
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
        messages.push(toolMessage(call, runAssistantTool(await getCatalog(), call.function.name, call.function.arguments)));
      }
    }
  }

  throw new AssistantChatError("The assistant did not answer");
}
