import assert from "node:assert/strict";
import test from "node:test";

import {
  AiProviderError,
  createChatCompletion,
  readAiProviderConfig,
  type AiProviderConfig
} from "../../src/modules/ai-assistant/ai-provider.js";

const config: AiProviderConfig = {
  baseUrl: "https://ai.example.test/v1",
  apiKey: "sk-test-key",
  model: "test-model",
  timeoutMs: 5_000
};

const okBody = (message: Record<string, unknown>, finishReason = "stop") => ({
  id: "cmpl-1",
  choices: [{ index: 0, message: { role: "assistant", ...message }, finish_reason: finishReason }]
});

function captureFetch(body: unknown, status = 200) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, fetchImpl };
}

test("the provider is off until both the base URL and the model are set", () => {
  assert.equal(readAiProviderConfig({}), null);
  assert.equal(readAiProviderConfig({ AI_BASE_URL: "https://ai.example.test/v1" }), null);
  assert.equal(readAiProviderConfig({ AI_MODEL: "test-model" }), null);
  assert.equal(readAiProviderConfig({ AI_BASE_URL: "  ", AI_MODEL: "test-model" }), null);
});

test("a base URL that is not http(s) leaves the provider off instead of calling something unexpected", () => {
  assert.equal(readAiProviderConfig({ AI_BASE_URL: "file:///etc/passwd", AI_MODEL: "m" }), null);
  assert.equal(readAiProviderConfig({ AI_BASE_URL: "not a url", AI_MODEL: "m" }), null);
});

test("the config trims a trailing slash, treats an empty key as none and defaults the timeout", () => {
  assert.deepEqual(
    readAiProviderConfig({ AI_BASE_URL: "https://ai.example.test/v1/", AI_MODEL: " test-model ", AI_API_KEY: "" }),
    { baseUrl: "https://ai.example.test/v1", apiKey: null, model: "test-model", timeoutMs: 30_000 }
  );
});

test("the config reads a positive timeout and ignores a malformed one", () => {
  const base = { AI_BASE_URL: "http://localhost:11434/v1", AI_MODEL: "m", AI_API_KEY: "k" };
  assert.equal(readAiProviderConfig({ ...base, AI_TIMEOUT_MS: "12000" })?.timeoutMs, 12_000);
  assert.equal(readAiProviderConfig({ ...base, AI_TIMEOUT_MS: "-5" })?.timeoutMs, 30_000);
  assert.equal(readAiProviderConfig({ ...base, AI_TIMEOUT_MS: "soon" })?.timeoutMs, 30_000);
});

test("AI_THINKING turns a thinking model's reasoning on or off; anything else leaves it to the provider", () => {
  const base = { AI_BASE_URL: "https://api.xiaomimimo.com/v1", AI_MODEL: "mimo-v2.6-flash" };
  assert.equal(readAiProviderConfig({ ...base, AI_THINKING: "disabled" })?.thinking, "disabled");
  assert.equal(readAiProviderConfig({ ...base, AI_THINKING: " Enabled " })?.thinking, "enabled");
  assert.equal(readAiProviderConfig({ ...base, AI_THINKING: "maybe" })?.thinking, undefined);
  assert.equal(readAiProviderConfig(base)?.thinking, undefined);
});

test("the thinking setting is sent as thinking.type only when configured", async () => {
  const off = captureFetch(okBody({ content: "ok" }));
  await createChatCompletion({ config: { ...config, thinking: "disabled" }, fetchImpl: off.fetchImpl, messages: [{ role: "user", content: "hi" }] });
  assert.deepEqual(JSON.parse(String(off.calls[0]!.init?.body)).thinking, { type: "disabled" });

  const unset = captureFetch(okBody({ content: "ok" }));
  await createChatCompletion({ config, fetchImpl: unset.fetchImpl, messages: [{ role: "user", content: "hi" }] });
  assert.equal("thinking" in JSON.parse(String(unset.calls[0]!.init?.body)), false);
});

test("a tool call written as text in MiMo's XML format becomes a real tool call", async () => {
  const content = "<tool_call><function=answer><parameter=reply>Try the serum.</parameter><parameter=products>[\"growth-serum\", \"tonic\"]</parameter></function></tool_call>";
  const { fetchImpl } = captureFetch(okBody({ content }));

  const completion = await createChatCompletion({ config, fetchImpl, messages: [{ role: "user", content: "hi" }] });

  assert.equal(completion.content, null);
  assert.equal(completion.toolCalls.length, 1);
  assert.equal(completion.toolCalls[0]!.type, "function");
  assert.equal(completion.toolCalls[0]!.function.name, "answer");
  assert.deepEqual(JSON.parse(completion.toolCalls[0]!.function.arguments), { reply: "Try the serum.", products: ["growth-serum", "tonic"] });
});

test("several text tool calls each get their own id, and plain values stay strings", async () => {
  const content = "Let me look.<tool_call><function=search_catalog><parameter=kind>any</parameter><parameter=limit>20</parameter><parameter=query>shampoo</parameter></function></tool_call>\n<tool_call><function=search_catalog><parameter=query>شامبو</parameter></function></tool_call>";
  const { fetchImpl } = captureFetch(okBody({ content }));

  const completion = await createChatCompletion({ config, fetchImpl, messages: [{ role: "user", content: "hi" }] });

  assert.equal(completion.content, "Let me look.");
  assert.deepEqual(completion.toolCalls.map((call) => JSON.parse(call.function.arguments)), [
    { kind: "any", limit: "20", query: "shampoo" },
    { query: "شامبو" }
  ]);
  assert.notEqual(completion.toolCalls[0]!.id, completion.toolCalls[1]!.id);
});

test("real structured tool calls win over anything written in the text", async () => {
  const toolCalls = [{ id: "call_1", type: "function", function: { name: "list_categories", arguments: "{}" } }];
  const { fetchImpl } = captureFetch(okBody({ content: "<tool_call><function=answer><parameter=reply>x</parameter></function></tool_call>", tool_calls: toolCalls }));

  const completion = await createChatCompletion({ config, fetchImpl, messages: [{ role: "user", content: "hi" }] });

  assert.deepEqual(completion.toolCalls, toolCalls);
});

test("JSON mode sends response_format json_object only when asked", async () => {
  const json = captureFetch(okBody({ content: "{}" }));
  await createChatCompletion({ config, fetchImpl: json.fetchImpl, json: true, messages: [{ role: "user", content: "hi" }] });
  assert.deepEqual(JSON.parse(String(json.calls[0]!.init?.body)).response_format, { type: "json_object" });

  const plain = captureFetch(okBody({ content: "hi" }));
  await createChatCompletion({ config, fetchImpl: plain.fetchImpl, messages: [{ role: "user", content: "hi" }] });
  assert.equal("response_format" in JSON.parse(String(plain.calls[0]!.init?.body)), false);
});

test("statuses a retry cannot fix carry a plain reason for the logs", async () => {
  const reasons: Array<[number, RegExp]> = [
    [401, /key was rejected/],
    [402, /no credit/],
    [403, /blocked/],
    [404, /address or model was not found/],
    [421, /content filter/]
  ];
  for (const [status, reason] of reasons) {
    const { fetchImpl } = captureFetch({}, status);
    await assert.rejects(
      createChatCompletion({ config, fetchImpl, messages: [{ role: "user", content: "hi" }] }),
      (error: unknown) => error instanceof AiProviderError && error.status === status && reason.test(error.message),
      String(status)
    );
  }
});

test("a completion is an OpenAI-compatible POST with the bearer key, model, messages and tools", async () => {
  const { calls, fetchImpl } = captureFetch(okBody({ content: "Hello" }));
  const tools = [{
    type: "function" as const,
    function: { name: "search_catalog", description: "Search", parameters: { type: "object", properties: {} } }
  }];

  await createChatCompletion({ config, fetchImpl, tools, messages: [{ role: "user", content: "hi" }] });

  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, "https://ai.example.test/v1/chat/completions");
  assert.equal(calls[0]!.init?.method, "POST");
  const headers = new Headers(calls[0]!.init?.headers as HeadersInit);
  assert.equal(headers.get("authorization"), "Bearer sk-test-key");
  assert.equal(headers.get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(String(calls[0]!.init?.body)), {
    model: "test-model",
    messages: [{ role: "user", content: "hi" }],
    tools,
    tool_choice: "auto"
  });
});

test("a keyless provider (self-hosted) gets no authorization header, and no tools means no tool fields", async () => {
  const { calls, fetchImpl } = captureFetch(okBody({ content: "ok" }));

  await createChatCompletion({ config: { ...config, apiKey: null }, fetchImpl, messages: [{ role: "user", content: "hi" }] });

  const headers = new Headers(calls[0]!.init?.headers as HeadersInit);
  assert.equal(headers.has("authorization"), false);
  const body = JSON.parse(String(calls[0]!.init?.body));
  assert.equal("tools" in body, false);
  assert.equal("tool_choice" in body, false);
});

test("a text reply comes back as content with no tool calls", async () => {
  const { fetchImpl } = captureFetch(okBody({ content: "Try the anti-dandruff shampoo." }));

  const completion = await createChatCompletion({ config, fetchImpl, messages: [{ role: "user", content: "hi" }] });

  assert.deepEqual(completion, { content: "Try the anti-dandruff shampoo.", toolCalls: [], finishReason: "stop" });
});

test("tool calls come back unchanged, so the loop can echo them to the provider", async () => {
  const toolCalls = [{ id: "call_1", type: "function", function: { name: "search_catalog", arguments: "{\"query\":\"hair\"}" } }];
  const { fetchImpl } = captureFetch(okBody({ content: null, tool_calls: toolCalls }, "tool_calls"));

  const completion = await createChatCompletion({ config, fetchImpl, messages: [{ role: "user", content: "hi" }] });

  assert.deepEqual(completion, { content: null, toolCalls, finishReason: "tool_calls" });
});

test("a failed HTTP status is a provider error carrying the status, never the key", async () => {
  const { fetchImpl } = captureFetch({ error: { message: "bad key sk-test-key" } }, 401);

  await assert.rejects(
    createChatCompletion({ config, fetchImpl, messages: [{ role: "user", content: "hi" }] }),
    (error: unknown) => {
      assert.ok(error instanceof AiProviderError);
      assert.equal(error.status, 401);
      assert.equal(error.message.includes("sk-test-key"), false);
      return true;
    }
  );
});

test("a network failure is a provider error", async () => {
  const fetchImpl: typeof fetch = async () => {
    throw new TypeError("fetch failed");
  };

  await assert.rejects(
    createChatCompletion({ config, fetchImpl, messages: [{ role: "user", content: "hi" }] }),
    (error: unknown) => error instanceof AiProviderError && /failed/i.test(error.message)
  );
});

test("a call's own time limit wins when it is shorter than the configured one", async () => {
  const fetchImpl: typeof fetch = (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

  await assert.rejects(
    createChatCompletion({ config: { ...config, timeoutMs: 30_000 }, timeoutMs: 20, fetchImpl, messages: [{ role: "user", content: "hi" }] }),
    (error: unknown) => error instanceof AiProviderError && /timed out/i.test(error.message)
  );
});

test("a provider that does not answer in time is aborted with a timeout error", async () => {
  const fetchImpl: typeof fetch = (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

  await assert.rejects(
    createChatCompletion({ config: { ...config, timeoutMs: 20 }, fetchImpl, messages: [{ role: "user", content: "hi" }] }),
    (error: unknown) => error instanceof AiProviderError && /timed out/i.test(error.message)
  );
});

test("a reply that is not the expected shape is rejected rather than guessed", async () => {
  const badBodies: unknown[] = [
    "not json at all",
    {},
    { choices: [] },
    { choices: [{ message: { role: "assistant", content: 42 } }] },
    { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "c", type: "function", function: { name: "x" } }] } }] },
    { choices: [{ message: { role: "assistant", content: null, tool_calls: "nope" } }] }
  ];

  for (const body of badBodies) {
    const fetchImpl: typeof fetch = async () =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 });
    await assert.rejects(
      createChatCompletion({ config, fetchImpl, messages: [{ role: "user", content: "hi" }] }),
      (error: unknown) => error instanceof AiProviderError && /invalid response/i.test(error.message),
      JSON.stringify(body)
    );
  }
});
