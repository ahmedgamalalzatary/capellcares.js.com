import assert from "node:assert/strict";
import test from "node:test";

import { ANSWER_NOW_INSTRUCTION, CARDS_AS_JSON_INSTRUCTION, answerToolDefinition, buildSystemPrompt } from "../../src/modules/ai-assistant/assistant-prompt.js";
import { assistantToolDefinitions } from "../../src/modules/ai-assistant/assistant-tools.js";

const allTools = [...assistantToolDefinitions, answerToolDefinition];

test("the instructions spell out every real tool with its arguments, since some models ignore the tools list", () => {
  const prompt = buildSystemPrompt("en");
  for (const tool of allTools) {
    assert.ok(prompt.includes(tool.function.name), `${tool.function.name} is described`);
    const properties = Object.keys((tool.function.parameters as { properties?: Record<string, unknown> }).properties ?? {});
    for (const property of properties) {
      assert.ok(prompt.includes(property), `${tool.function.name}.${property} is described`);
    }
  }
  assert.match(prompt, /only these tools exist/i);
});

test("the instructions set the reply language from the customer's latest message, the page language only as a fallback", () => {
  assert.match(buildSystemPrompt("en"), /language of the customer's latest message/i);
  assert.match(buildSystemPrompt("ar"), /Arabic/);
  assert.match(buildSystemPrompt("en"), /English/);
});

test("the instructions ask for plain text, since the chat does not render Markdown", () => {
  assert.match(buildSystemPrompt("en"), /plain text/i);
  assert.match(buildSystemPrompt("en"), /no Markdown/i);
});

test("the last-turn and cards instructions ask for a JSON object with the answer fields", () => {
  for (const instruction of [ANSWER_NOW_INSTRUCTION, CARDS_AS_JSON_INSTRUCTION]) {
    for (const field of ["reply", "products", "offers", "collections", "followUps"]) {
      assert.ok(instruction.includes(`"${field}"`), field);
    }
    assert.match(instruction, /JSON/);
  }
});

test("for painful or lasting symptoms the instructions send the customer to a dermatologist without suggesting products for it", () => {
  assert.match(buildSystemPrompt("en"), /do not suggest products for that symptom/i);
});

test("the instructions explain sale prices and how to find deals", () => {
  const prompt = buildSystemPrompt("en");
  assert.match(prompt, /originalPrice/);
  assert.match(prompt, /onSale/);
});

test("the instructions keep greetings to the first reply only", () => {
  assert.match(buildSystemPrompt("en"), /greet only in your first reply/i);
});
