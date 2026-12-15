import assert from "node:assert/strict";
import test from "node:test";

import type { AiChatMessage, AiCompletion, AiToolCall, AiToolDefinition } from "../../src/modules/ai-assistant/ai-provider.js";
import { AiProviderError } from "../../src/modules/ai-assistant/ai-provider.js";
import { AssistantChatError, runAssistantChat } from "../../src/modules/ai-assistant/assistant-chat.service.js";
import type { AssistantCatalog } from "../../src/modules/ai-assistant/assistant-catalog.types.js";

const catalog: AssistantCatalog = {
  categories: [{ id: 1, parentId: null, name: { ar: "العناية بالشعر", en: "Hair Care" } }],
  products: [{
    id: 7,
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
  const requests: Array<{ messages: AiChatMessage[]; tools: string[]; json: boolean }> = [];
  const complete = async (messages: AiChatMessage[], tools: AiToolDefinition[], options?: { json?: boolean }) => {
    requests.push({ messages: structuredClone(messages), tools: tools.map((tool) => tool.function.name), json: options?.json === true });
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
    picks: { products: ["shampoo-anti-dandruff"], offers: [], collections: [] },
    followUps: [],
    customerService: false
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
  assert.deepEqual(rest.slice(0, 3), [
    { role: "user", content: "مرحبا" },
    { role: "assistant", content: "أهلاً، كيف أساعدك؟" },
    { role: "user", content: "عندي قشرة" }
  ]);
  // Only notes follow the history (the reply language, and in a follow-up, no second greeting).
  assert.ok(rest.slice(3).length > 0 && rest.slice(3).every((message) => message.role === "system"));
});

test("a note naming the language of the customer's latest message follows the history", async () => {
  for (const [text, language] of [["My skin is dry", "English"], ["بشرتي جافة جدا", "Arabic"], ["عندي dandruff في الشعر", "Arabic"]] as const) {
    const { complete, requests } = scriptedModel([toolReply(call("answer", { reply: "ok" }))]);
    const { loadCatalog } = countingLoader();

    await runAssistantChat({ lang: "ar", history: [{ role: "user", text }], complete, loadCatalog });

    const last = requests[0]!.messages.at(-1);
    assert.equal(last?.role, "system", text);
    assert.match(last?.role === "system" ? last.content : "", new RegExp(`Reply in ${language}`), text);
  }
});

test("a plain-text reply after searching is turned into cards by asking once for the same answer as JSON", async () => {
  const { complete, requests } = scriptedModel([
    toolReply(call("search_catalog", { query: "dandruff" })),
    textReply("Try our Anti-Dandruff Shampoo."),
    textReply(JSON.stringify({ reply: "Try our Anti-Dandruff Shampoo.", products: ["shampoo-anti-dandruff"] }))
  ]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.deepEqual(result, {
    reply: "Try our Anti-Dandruff Shampoo.",
    picks: { products: ["shampoo-anti-dandruff"], offers: [], collections: [] },
    followUps: [],
    customerService: false
  });
  assert.equal(requests.length, 3);
  assert.equal(requests[2]!.json, true);
  assert.deepEqual(requests[2]!.tools, []);
  const asked = requests[2]!.messages.slice(-2);
  assert.deepEqual(asked[0], { role: "assistant", content: "Try our Anti-Dandruff Shampoo." });
  assert.equal(asked[1]?.role, "system");
});

test("if that JSON follow-up fails, the plain-text reply is still shown, without cards", async () => {
  const { complete } = scriptedModel([
    toolReply(call("search_catalog", { query: "dandruff" })),
    textReply("Try our Anti-Dandruff Shampoo."),
    textReply("{broken")
  ]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.deepEqual(result, { reply: "Try our Anti-Dandruff Shampoo.", picks: { products: [], offers: [], collections: [] }, followUps: [], customerService: false });
});

test("if the JSON follow-up request itself fails, the plain-text reply is still shown", async () => {
  const replies: AiCompletion[] = [toolReply(call("search_catalog", { query: "dandruff" })), textReply("Try our Anti-Dandruff Shampoo.")];
  const complete = async () => {
    const next = replies.shift();
    if (!next) throw new AiProviderError("timed out");
    return next;
  };
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.deepEqual(result, { reply: "Try our Anti-Dandruff Shampoo.", picks: { products: [], offers: [], collections: [] }, followUps: [], customerService: false });
});

test("a catalog load that outlasts the time budget ends the question with an assistant error", async () => {
  let clock = 0;
  const { complete: scripted } = scriptedModel([toolReply(call("search_catalog", { query: "dandruff" }))]);
  // The model's turn uses up all but 50ms of the 55s budget, then asks for a search while the catalog load hangs.
  const complete: typeof scripted = async (...args) => { clock = 55_000 - 50; return scripted(...args); };
  const stalled = () => new Promise<AssistantCatalog>(() => {});

  await assert.rejects(
    runAssistantChat({ lang: "en", history, complete, loadCatalog: stalled, now: () => clock }),
    AssistantChatError
  );
});

test("a model that replies in plain text instead of calling answer still gets its reply through, with no picks", async () => {
  const { complete } = scriptedModel([textReply("Hello! What does your skin need?")]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.deepEqual(result, { reply: "Hello! What does your skin need?", picks: { products: [], offers: [], collections: [] }, followUps: [], customerService: false });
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

test("after the search rounds run out the model gets no tools and must answer as JSON", async () => {
  // Some providers (Xiaomi MiMo) call tools that were not offered, so the last turn removes tools entirely and asks for a JSON answer instead.
  const { complete, requests } = scriptedModel([
    toolReply(call("search_catalog", { query: "a" })),
    toolReply(call("search_catalog", { query: "b" })),
    textReply(JSON.stringify({ reply: "Here is what I found.", products: ["shampoo-anti-dandruff"] }))
  ]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog, maxRounds: 2 });

  assert.deepEqual(result, {
    reply: "Here is what I found.",
    picks: { products: ["shampoo-anti-dandruff"], offers: [], collections: [] },
    followUps: [],
    customerService: false
  });
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[2]!.tools, []);
  assert.equal(requests[2]!.json, true);
  assert.equal(requests[0]!.json, false);
  const last = requests[2]!.messages.at(-1);
  assert.equal(last?.role, "system");
  assert.match(last?.role === "system" ? last.content : "", /JSON/);
});

test("by default the model decides how many search turns it needs; there is no round limit", async () => {
  const searches = Array.from({ length: 6 }, (_, index) => toolReply(call("search_catalog", { query: `q${index}` })));
  const { complete, requests } = scriptedModel([...searches, toolReply(call("answer", { reply: "After six searches." }))]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.equal(result.reply, "After six searches.");
  assert.equal(requests.length, 7);
  assert.ok(requests.every((request) => !request.json && request.tools.includes("search_catalog")));
});

test("when the time budget runs low, the model gets the final JSON turn so the customer still gets an answer", async () => {
  let clock = 0;
  const searches = Array.from({ length: 10 }, (_, index) => toolReply(call("search_catalog", { query: `q${index}` })));
  const { complete, requests } = scriptedModel([...searches]);
  const timedComplete = async (messages: AiChatMessage[], tools: AiToolDefinition[], options?: { json?: boolean }) => {
    if (options?.json) {
      requests.push({ messages: structuredClone(messages), tools: [], json: true });
      return textReply("{\"reply\":\"Best I found in time.\"}");
    }
    const reply = await complete(messages, tools, options);
    clock += 16_000;
    return reply;
  };
  const { loadCatalog } = countingLoader();

  // Calls at 0s, 16s and 32s search; at 48s only 12s of the 60s budget is left (under the 15s reserve), so the next turn must answer.
  const result = await runAssistantChat({ lang: "en", history, complete: timedComplete, loadCatalog, deadlineMs: 60_000, now: () => clock });

  assert.equal(result.reply, "Best I found in time.");
  assert.equal(requests.length, 4);
  assert.equal(requests[3]!.json, true);
});

test("the default budget is 55s: with 15s left the model must answer", async () => {
  let clock = 0;
  const searches = Array.from({ length: 10 }, (_, index) => toolReply(call("search_catalog", { query: `q${index}` })));
  const { complete, requests } = scriptedModel([...searches]);
  const timedComplete = async (messages: AiChatMessage[], tools: AiToolDefinition[], options?: { json?: boolean }) => {
    if (options?.json) {
      requests.push({ messages: structuredClone(messages), tools: [], json: true });
      return textReply("{\"reply\":\"Answered at 40s.\"}");
    }
    const reply = await complete(messages, tools, options);
    clock += 10_000;
    return reply;
  };
  const { loadCatalog } = countingLoader();

  // Searches at 0s, 10s, 20s and 30s; at 40s only 15s of the 55s budget is left, so that turn must answer.
  const result = await runAssistantChat({ lang: "en", history, complete: timedComplete, loadCatalog, now: () => clock });

  assert.equal(result.reply, "Answered at 40s.");
  assert.equal(requests.length, 5);
  assert.equal(requests[4]!.json, true);
});

test("a search turn that is cut off where the answer's reserve starts still ends in an answer from what was found", async () => {
  let clock = 0;
  const limits: Array<number | undefined> = [];
  const requests: Array<{ tools: string[]; json: boolean; last: AiChatMessage | undefined }> = [];
  const timedComplete = async (messages: AiChatMessage[], tools: AiToolDefinition[], options?: { json?: boolean; timeoutMs?: number }) => {
    limits.push(options?.timeoutMs);
    requests.push({ tools: tools.map((tool) => tool.function.name), json: options?.json === true, last: messages.at(-1) });
    if (requests.length === 1) {
      clock += 10_000;
      return toolReply(call("search_catalog", { query: "dandruff" }));
    }
    if (requests.length === 2) {
      // The slow model is still thinking when its search turn's time runs out, 15s before the end of the budget.
      clock = 55_000 - 15_000;
      throw new AiProviderError("AI provider request timed out");
    }
    return textReply(JSON.stringify({ reply: "Best I found in time.", products: ["shampoo-anti-dandruff"] }));
  };
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete: timedComplete, loadCatalog, now: () => clock });

  assert.equal(result.reply, "Best I found in time.");
  assert.deepEqual(result.picks.products, ["shampoo-anti-dandruff"]);
  // Search turns stop where the last 15s begin; the answer turn gets those 15s.
  assert.deepEqual(limits, [40_000, 30_000, 15_000]);
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[2]!.tools, []);
  assert.equal(requests[2]!.json, true);
  assert.equal(requests[2]!.last?.role, "system");
});

test("search turns may only use the budget up to the answer's 15s reserve", async () => {
  let clock = 0;
  const limits: Array<number | undefined> = [];
  const { complete } = scriptedModel([
    toolReply(call("search_catalog", { query: "dandruff" })),
    toolReply(call("answer", { reply: "Done." }))
  ]);
  const timedComplete = async (messages: AiChatMessage[], tools: AiToolDefinition[], options?: { json?: boolean; timeoutMs?: number }) => {
    limits.push(options?.timeoutMs);
    const reply = await complete(messages, tools, options);
    clock += 12_000;
    return reply;
  };
  const { loadCatalog } = countingLoader();

  await runAssistantChat({ lang: "en", history, complete: timedComplete, loadCatalog, now: () => clock });

  // 55s budget minus the 15s reserve: 40s for the first turn, 28s after it took 12s.
  assert.deepEqual(limits, [40_000, 28_000]);
});

test("a JSON answer wrapped in a Markdown code fence is still read", async () => {
  const { complete } = scriptedModel([textReply("```json\n{\"reply\":\"Fenced.\",\"offers\":[\"hair-care-offer\"]}\n```")]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.deepEqual(result, { reply: "Fenced.", picks: { products: [], offers: ["hair-care-offer"], collections: [] }, followUps: [], customerService: false });
});

test("a final turn that still calls answer as a tool is accepted", async () => {
  const { complete } = scriptedModel([
    toolReply(call("search_catalog", { query: "a" })),
    toolReply(call("answer", { reply: "Via the tool." }))
  ]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog, maxRounds: 1 });

  assert.equal(result.reply, "Via the tool.");
});

test("broken JSON on the final turn is an assistant error, not shown to the customer", async () => {
  const { complete } = scriptedModel([
    toolReply(call("search_catalog", { query: "a" })),
    textReply("{\"reply\": \"cut off")
  ]);
  const { loadCatalog } = countingLoader();

  await assert.rejects(runAssistantChat({ lang: "en", history, complete, loadCatalog, maxRounds: 1 }), AssistantChatError);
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

test("an answer pointing the customer to customer service says so, for the chat to show the support links; otherwise it doesn't", async () => {
  const support = scriptedModel([toolReply(call("answer", { reply: "Our team can help.", customerService: true }))]);
  const helped = await runAssistantChat({ lang: "en", history, complete: support.complete, loadCatalog: countingLoader().loadCatalog });
  assert.equal(helped.customerService, true);

  const plain = scriptedModel([toolReply(call("answer", { reply: "Try the shampoo." }))]);
  const shopping = await runAssistantChat({ lang: "en", history, complete: plain.complete, loadCatalog: countingLoader().loadCatalog });
  assert.equal(shopping.customerService, false);

  // Read loosely, like follow-ups: a quoted or odd value never spoils the answer.
  const quoted = scriptedModel([textReply("{\"reply\": \"Our team can help.\", \"customerService\": \"true\"}")]);
  const fromJson = await runAssistantChat({ lang: "en", history, complete: quoted.complete, loadCatalog: countingLoader().loadCatalog });
  assert.equal(fromJson.customerService, true);
});

test("a reply that names the support buttons shows them, even when the model forgot to set customerService", async () => {
  for (const reply of [
    "Tap \"Customer Service\" below to reach our team.",
    "تقدري تكلمي خدمة العملاء من الزرار اللي تحت.",
    "Use the Help Center button below.",
    "كلمينا على واتساب من الزرار اللي تحت"
  ]) {
    const { complete } = scriptedModel([toolReply(call("answer", { reply, customerService: false }))]);
    const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog: countingLoader().loadCatalog });
    assert.equal(result.customerService, true, reply);
  }
});

test("the answer can suggest up to three follow-up questions; blank, overlong or non-text ones are dropped", async () => {
  const { complete } = scriptedModel([toolReply(call("answer", {
    reply: "Try the shampoo.",
    followUps: ["How do I use it?", "", 42, "x".repeat(101), "Is there a cheaper one?", "Anything for dry hair?", "A fourth one?"]
  }))]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.deepEqual(result.followUps, ["How do I use it?", "Is there a cheaper one?", "Anything for dry hair?"]);
});

test("follow-ups that are not a list don't spoil the answer", async () => {
  const { complete } = scriptedModel([textReply("{\"reply\":\"Hi.\",\"followUps\":\"How?\"}")]);
  const { loadCatalog } = countingLoader();

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog });

  assert.deepEqual(result, { reply: "Hi.", picks: { products: [], offers: [], collections: [] }, followUps: [], customerService: false });
});

test("each catalog step is reported as it starts: a search with its words, an item by its name, the category list", async () => {
  const { complete } = scriptedModel([
    toolReply(call("list_categories", {}), call("search_catalog", { query: "  dandruff  " })),
    toolReply(call("get_item", { type: "product", slug: "shampoo-anti-dandruff" }), call("get_item", { type: "product", slug: "nope" })),
    toolReply(call("answer", { reply: "Done." }))
  ]);
  const { loadCatalog } = countingLoader();
  const steps: unknown[] = [];

  await runAssistantChat({ lang: "ar", history, complete, loadCatalog, onProgress: (step) => steps.push(step) });

  assert.deepEqual(steps, [
    { step: "categories" },
    { step: "search", query: "dandruff" },
    { step: "details", name: "شامبو ضد القشرة" }
  ]);
});

test("in a follow-up the model is told not to greet again; the first reply may greet", async () => {
  const first = scriptedModel([textReply("Hi! What does your hair need?")]);
  await runAssistantChat({ lang: "en", history, complete: first.complete, loadCatalog: countingLoader().loadCatalog });
  const firstNotes = first.requests[0]!.messages.filter((message) => message.role === "system").map((message) => message.content);
  assert.equal(firstNotes.some((note) => /do not greet/i.test(note)), false);

  const followUp = scriptedModel([textReply("Then try the shampoo.")]);
  await runAssistantChat({
    lang: "en",
    history: [...history, { role: "assistant", text: "Hi! What does your hair need?" }, { role: "user", text: "Dandruff" }],
    complete: followUp.complete,
    loadCatalog: countingLoader().loadCatalog
  });
  const notes = followUp.requests[0]!.messages.filter((message) => message.role === "system").map((message) => message.content);
  assert.ok(notes.some((note) => /do not greet/i.test(note)));
});

test("a signed-in customer's assistant is offered get_cart and told about it; a guest's is not", async () => {
  const signedIn = scriptedModel([toolReply(call("answer", { reply: "Hi!" }))]);
  await runAssistantChat({ lang: "en", history, complete: signedIn.complete, loadCatalog: countingLoader().loadCatalog, loadCart: async () => [] });
  assert.deepEqual(signedIn.requests[0]!.tools, ["list_categories", "search_catalog", "get_item", "get_cart", "answer"]);
  assert.ok(String(signedIn.requests[0]!.messages[0]!.content).includes("get_cart"));

  const guest = scriptedModel([toolReply(call("answer", { reply: "Hi!" }))]);
  await runAssistantChat({ lang: "en", history, complete: guest.complete, loadCatalog: countingLoader().loadCatalog });
  assert.equal(guest.requests[0]!.tools.includes("get_cart"), false);
  assert.equal(String(guest.requests[0]!.messages[0]!.content).includes("get_cart"), false);
});

test("get_cart reads the bag once, describes it from the live catalog and reports the step", async () => {
  const first = call("get_cart", {});
  const { complete, requests } = scriptedModel([
    toolReply(first, call("get_cart", {})),
    toolReply(call("answer", { reply: "You have two shampoos in your bag." }))
  ]);
  let cartLoads = 0;
  const loadCart = async () => {
    cartLoads += 1;
    return [{ type: "product" as const, productId: 7, variantId: 11, qty: 2 }];
  };
  const steps: unknown[] = [];

  const result = await runAssistantChat({ lang: "en", history, complete, loadCatalog: countingLoader().loadCatalog, loadCart, onProgress: (step) => steps.push(step) });

  assert.equal(result.reply, "You have two shampoos in your bag.");
  assert.equal(cartLoads, 1);
  assert.deepEqual(steps, [{ step: "cart" }, { step: "cart" }]);
  const toolMessage = requests[1]!.messages.find((message) => message.role === "tool" && message.tool_call_id === first.id);
  assert.ok(toolMessage && toolMessage.role === "tool");
  assert.deepEqual(JSON.parse(toolMessage.content), {
    lines: [{ type: "product", slug: "shampoo-anti-dandruff", name: { ar: "شامبو ضد القشرة", en: "Anti-Dandruff Shampoo" }, size: "250ml", qty: 2, price: 200, lineTotal: 400, inStock: true }],
    itemCount: 2,
    total: 400
  });
});

test("a bag that can't be read is an error the model can read, not the end of the chat", async () => {
  const { complete, requests } = scriptedModel([
    toolReply(call("get_cart", {})),
    toolReply(call("answer", { reply: "I couldn't open your bag right now." }))
  ]);

  const result = await runAssistantChat({
    lang: "en", history, complete, loadCatalog: countingLoader().loadCatalog, loadCart: async () => { throw new Error("db down"); }
  });

  assert.equal(result.reply, "I couldn't open your bag right now.");
  const toolMessage = requests[1]!.messages.find((message) => message.role === "tool");
  assert.ok(toolMessage && toolMessage.role === "tool");
  assert.deepEqual(JSON.parse(toolMessage.content), { error: "The bag could not be read right now." });
});
