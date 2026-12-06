import assert from "node:assert/strict";
import test from "node:test";
import { getDict } from "@capella/shared";

import { ANSWER_NOW_INSTRUCTION, CARDS_AS_JSON_INSTRUCTION, answerToolDefinition, buildSystemPrompt } from "../../src/modules/ai-assistant/assistant-prompt.js";
import { assistantToolDefinitions, cartToolDefinition } from "../../src/modules/ai-assistant/assistant-tools.js";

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
    for (const field of ["reply", "products", "offers", "collections", "followUps", "customerService"]) {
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

test("the instructions allow a light touch of humour, but never rude words, unsafe advice or leaving the shop's topic", () => {
  const prompt = buildSystemPrompt("en");
  assert.match(prompt, /light touch of humour/i);
  assert.match(prompt, /never .*rude|never .*offensive/i);
  assert.match(prompt, /never joke about health/i);
  assert.match(prompt, /steer the chat back/i);
});

test("the instructions tell the model to read an item with get_item before answering about it, and what each field means", () => {
  const prompt = buildSystemPrompt("en");
  assert.match(prompt, /always call get_item/i);
  for (const fieldName of ["howToUse", "ingredients", "precautions", "sizes", "includedIn", "saving", "items", "isBestseller"]) {
    assert.ok(prompt.includes(fieldName), `${fieldName} is explained`);
  }
});

test("the instructions put offers and collections first when they cover the need", () => {
  assert.match(buildSystemPrompt("en"), /offers and collections first/i);
});

test("a signed-in customer's instructions describe get_cart; a guest's never mention it", () => {
  const signedIn = buildSystemPrompt("en", { signedIn: true });
  assert.ok(signedIn.includes(cartToolDefinition.function.name));
  assert.match(signedIn, /bag/i);
  assert.equal(buildSystemPrompt("en").includes("get_cart"), false);
  assert.equal(buildSystemPrompt("en", { signedIn: false }).includes("get_cart"), false);
});

test("the instructions never let the model guess how to use an item", () => {
  const prompt = buildSystemPrompt("en");
  assert.match(prompt, /never guess how to use/i);
  assert.match(prompt, /howToUse is empty/i);
});

test("precautions are always called precautions (احتياطات), never warnings, and none listed means safe to use", () => {
  const prompt = buildSystemPrompt("en");
  assert.match(prompt, /احتياطات/);
  assert.match(prompt, /never call them "warnings"/i);
  assert.match(prompt, /never say "تحذيرات"/);
  assert.match(prompt, /precautions is empty.*safe to use/i);
});

test("for customer service the model sets customerService, and the chat shows the footer's two links by their names", () => {
  const ar = buildSystemPrompt("ar");
  const footer = getDict("ar").footer;
  assert.match(ar, /customer service/i);
  assert.match(ar, /customerService to true/);
  assert.ok(ar.includes(footer.connectWhatsapp));
  assert.ok(ar.includes(footer.helpcenter));
  // The model never writes the links itself: a small model gets a path wrong (it wrote /ar/chat for /ar/contact).
  assert.match(ar, /never write links/i);
  const answerProperties = (answerToolDefinition.function.parameters as { properties: Record<string, { type: string }> }).properties;
  assert.equal(answerProperties.customerService?.type, "boolean");
});
