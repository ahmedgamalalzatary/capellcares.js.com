import assert from "node:assert/strict";
import test from "node:test";

import type { AiChatMessage, AiCompletion, AiToolCall, AiToolDefinition } from "../../src/modules/ai-assistant/ai-provider.js";
import { AiProviderError } from "../../src/modules/ai-assistant/ai-provider.js";
import { AssistantChatError, runAssistantChat } from "../../src/modules/ai-assistant/assistant-chat.service.js";
import type { AssistantCatalog } from "../../src/modules/ai-assistant/assistant-catalog.types.js";

const catalog: AssistantCatalog = {
  categories: [{ id: 1, parentId: null, name: { ar: "العناية بالشعر", en: "Hair Care" } }],
  products: [{
    slug: "shampoo-anti-dandruff",
    name: { ar: "شامبو ضد القشرة", en: "Anti-Dandruff Shampoo" },
    categoryId: 1,
    keywords: ["dandruff"],
    description: { ar: "", en: "Calms an itchy scalp." },
    ingredients: { ar: "", en: "" },
    howToUse: { ar: "", en: "" },
    warnings: { ar: "", en: "" },
    variants: [{ id: 11, size: "250ml", price: 200, stock: 4 }]
  }],
  offers: [],
  collections: []
};

let callCounter = 0;
function call(name: string, args: unknown): AiToolCall {
  callCounter += 1;
  return { id: `call_${callCounter}`, type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } };
}

const toolReply = (...toolCalls: AiToolCall[]): AiCompletion => ({ content: null, toolCalls, finishReason: "tool_calls" });
const textReply = (content: string): AiCompletion => ({ content, toolCalls: [], finishReason: "stop" });

/** A fake model that answers from a script and records what it was sent. */
function scriptedModel(script: AiCompletion[]) {
  const requests: Array<{ messages: AiChatMessage[]; tools: string[] }> = [];
  const complete = async (messages: AiChatMessage[], tools: AiToolDefinition[]) => {
    requests.push({ messages: structuredClone(messages), tools: tools.map((tool) => tool.function.name) });
    const next = script.shift();
    if (!next) throw new Error("script exhausted");
    return next;
  };
  return { complete, requests };
}

function countingLoader() {
  const loads = { count: 0 };
  return { loads, loadCatalog: async () => { loads.count += 1; return catalog; } };
}

const history = [{ role: "user" as const, text: "My scalp is itchy and flaky" }];

test("the model searches, reads the results, then answers with its reply and picks", async () => {
  const search = call("search_catalog", { query: "dandruff" });
  const { complete, requests } = scriptedModel([
    toolReply(search),
    toolReply(call("answer", { reply: "Try our anti-dandruff shampoo.", products: ["shampoo-anti-dandruff"] }))
  ]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.deepEqual(result, {
    reply: "Try our anti-dandruff shampoo.",
    picks: { products: ["shampoo-anti-dandruff"], offers: [], collections: [] }
  });
  assert.deepEqual(requests[0]!.tools, ["list_categories", "search_catalog", "get_item", "answer"]);

  const second = requests[1]!.messages;
  const echoed = second.find((message) => message.role === "assistant");
  assert.deepEqual(echoed, { role: "assistant", content: null, tool_calls: [search] });
  const toolMessage = second.find((message) => message.role === "tool");
  assert.ok(toolMessage && toolMessage.role === "tool");
  assert.equal(toolMessage.tool_call_id, search.id);
  assert.equal(JSON.parse(toolMessage.content)[0].slug, "shampoo-anti-dandruff");
});

test("the system prompt comes first, names the shop language and the history follows in order", async () => {
  const { complete, requests } = scriptedModel([toolReply(call("answer", { reply: "أهلاً" }))]);
  const { loadCatalog } = countingLoader();

  await runAssistantChat({
    lang: "ar",
    history: [
      { role: "user", text: "مرحبا" },
      { role: "assistant", text: "أهلاً، كيف أساعدك؟" },
      { role: "user", text: "عندي قشرة" }
    ],
    complete,
    loadCatalog
  });

  const [system, ...rest] = requests[0]!.messages;
  assert.equal(system?.role, "system");
  assert.match(system?.role === "system" ? system.content : "", /Arabic/);
  assert.deepEqual(rest, [
    { role: "user", content: "مرحبا" },
    { role: "assistant", content: "أهلاً، كيف أساعدك؟" },
    { role: "user", content: "عندي قشرة" }
  ]);
});

test("a model that replies in plain text instead of calling answer still gets its reply through, with no picks", async () => {
  const { complete } = scriptedModel([textReply("Hello! What does your skin need?")]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.deepEqual(result, { reply: "Hello! What does your skin need?", picks: { products: [], offers: [], collections: [] } });
});

test("the catalog is loaded once for many tool calls, and not at all when no tool needs it", async () => {
  const many = scriptedModel([
    toolReply(call("search_catalog", { query: "dandruff" }), call("list_categories", {})),
    toolReply(call("get_item", { type: "product", slug: "shampoo-anti-dandruff" })),
    toolReply(call("answer", { reply: "Done." }))
  ]);
  const counted = countingLoader();
  await runAssistantChat({ lang: "en", history, complete: many.complete, loadCatalog: counted.loadCatalog });
  assert.equal(counted.loads.count, 1);

  const direct = scriptedModel([toolReply(call("answer", { reply: "Hi!" }))]);
  const untouched = countingLoader();
  await runAssistantChat({ lang: "en", history, complete: direct.complete, loadCatalog: untouched.loadCatalog });
  assert.equal(untouched.loads.count, 0);
});

test("every tool call in a turn gets its own result, in order, under its call id", async () => {
  const first = call("search_catalog", { query: "dandruff" });
  const second = call("delete_order", {});
  const { complete, requests } = scriptedModel([toolReply(first, second), toolReply(call("answer", { reply: "ok" }))]);
  const { loadCatalog } = countingLoader();

  await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  const toolMessages = requests[1]!.messages.filter((message) => message.role === "tool");
  assert.deepEqual(toolMessages.map((message) => message.role === "tool" && message.tool_call_id), [first.id, second.id]);
  assert.match(toolMessages[1]!.content ?? "", /Unknown tool/);
});

test("an answer with bad arguments is sent back as an error so the model can fix it", async () => {
  const bad = call("answer", { reply: "", products: "shampoo" });
  const { complete, requests } = scriptedModel([toolReply(bad), toolReply(call("answer", { reply: "Fixed." }))]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.equal(result.reply, "Fixed.");
  const errorMessage = requests[1]!.messages.find((message) => message.role === "tool");
  assert.ok(errorMessage && errorMessage.role === "tool" && errorMessage.tool_call_id === bad.id);
  assert.match(errorMessage.content, /Invalid arguments/);
});

test("picks are de-duplicated and capped at six per type", async () => {
  const slugs = Array.from({ length: 9 }, (_, index) => `item-${index}`);
  const { complete } = scriptedModel([toolReply(call("answer", { reply: "ok", products: [...slugs, "item-0"], offers: ["a", "a"] }))]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.deepEqual(result.picks.products, slugs.slice(0, 6));
  assert.deepEqual(result.picks.offers, ["a"]);
});

test("after the search rounds run out the model is offered only answer, and is told to answer now", async () => {
  const { complete, requests } = scriptedModel([
    toolReply(call("search_catalog", { query: "a" })),
    toolReply(call("search_catalog", { query: "b" })),
    toolReply(call("answer", { reply: "Here is what I found." }))
  ]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog, maxRounds: 2 });

  assert.equal(result.reply, "Here is what I found.");
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[2]!.tools, ["answer"]);
  const last = requests[2]!.messages.at(-1);
  assert.equal(last?.role, "system");
});

test("a model that never answers ends the chat with an assistant error, not an endless loop", async () => {
  const { complete, requests } = scriptedModel([
    toolReply(call("search_catalog", { query: "a" })),
    toolReply(call("search_catalog", { query: "b" })),
    toolReply(call("search_catalog", { query: "c" }))
  ]);
  const { loadCatalog } = countingLoader();

  await assert.rejects(
    runAssistantChat({ lang: "en", history, complete, loadCatalog, maxRounds: 2 }),
    AssistantChatError
  );
  assert.equal(requests.length, 3);
});

test("an empty reply from the model is an assistant error", async () => {
  const { complete } = scriptedModel([textReply("   ")]);
  const { loadCatalog } = countingLoader();

  await assert.rejects(runAssistantChat({ lang: "en", history, complete, loadCatalog }), AssistantChatError);
});

test("the whole question has a time budget; past it, no further model call is made", async () => {
  let clock = 0;
  const { complete, requests } = scriptedModel([
    toolReply(call("search_catalog", { query: "a" })),
    toolReply(call("answer", { reply: "late" }))
  ]);
  const slowComplete = async (messages: AiChatMessage[], tools: AiToolDefinition[]) => {
    const reply = await complete(messages, tools);
    clock += 40_000;
    return reply;
  };
  const { loadCatalog } = countingLoader();

  await assert.rejects(
    runAssistantChat({ lang: "en", history, complete: slowComplete, loadCatalog, deadlineMs: 30_000, now: () => clock }),
    (error: unknown) => error instanceof AssistantChatError && /time/i.test(error.message)
  );
  assert.equal(requests.length, 1);
});

test("a provider failure is passed up unchanged for the endpoint to report", async () => {
  const complete = async () => {
    throw new AiProviderError("AI provider request failed with status 500", { status: 500 });
  };
  const { loadCatalog } = countingLoader();

  await assert.rejects(runAssistantChat({ lang: "en", history, complete, loadCatalog }), AiProviderError);
});
