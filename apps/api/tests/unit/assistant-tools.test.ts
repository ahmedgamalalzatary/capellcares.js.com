import assert from "node:assert/strict";
import test from "node:test";

import { assistantToolDefinitions, cartToolDefinition, runAssistantTool } from "../../src/modules/ai-assistant/assistant-tools.js";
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

test("the provider is offered exactly the three read-only catalog tools, as OpenAI function definitions", () => {
  assert.deepEqual(
    assistantToolDefinitions.map((tool) => tool.function.name),
    ["list_categories", "search_catalog", "get_item"]
  );
  for (const tool of assistantToolDefinitions) {
    assert.equal(tool.type, "function");
    assert.ok(tool.function.description.length > 20, `${tool.function.name} needs a description the model can act on`);
    assert.equal(tool.function.parameters.type, "object");
  }
});

test("search_catalog declares a required query and the allowed kinds", () => {
  const search = assistantToolDefinitions.find((tool) => tool.function.name === "search_catalog")!;
  const parameters = search.function.parameters as {
    required: string[];
    properties: { kind: { enum: string[] } };
  };
  assert.deepEqual(parameters.required, ["query"]);
  assert.deepEqual(parameters.properties.kind.enum, ["product", "offer", "collection", "any"]);
});

test("search_catalog runs with the model's JSON arguments", () => {
  const result = runAssistantTool(catalog, "search_catalog", "{\"query\":\"dandruff\"}");
  assert.equal(result.ok, true);
  assert.deepEqual(result.ok && (result.data as Array<{ slug: string }>).map((row) => row.slug), ["shampoo-anti-dandruff"]);
});

test("kind \"any\" searches every type", () => {
  const result = runAssistantTool(catalog, "search_catalog", "{\"query\":\"dandruff\",\"kind\":\"any\"}");
  assert.equal(result.ok && (result.data as unknown[]).length, 1);
});

test("get_item returns the details, and a slug we don't sell is reported as not found", () => {
  const found = runAssistantTool(catalog, "get_item", "{\"type\":\"product\",\"slug\":\"shampoo-anti-dandruff\"}");
  assert.equal(found.ok, true);
  assert.equal(found.ok && (found.data as { slug: string }).slug, "shampoo-anti-dandruff");

  const missing = runAssistantTool(catalog, "get_item", "{\"type\":\"product\",\"slug\":\"made-up\"}");
  assert.deepEqual(missing, { ok: false, error: "Item not found. Only use slugs returned by search_catalog." });
});

test("list_categories takes no arguments, and empty argument text is accepted", () => {
  for (const args of ["{}", ""]) {
    const result = runAssistantTool(catalog, "list_categories", args);
    assert.deepEqual(result, { ok: true, data: catalog.categories });
  }
});

test("a category id or limit sent as a numeric string is accepted (some models quote numbers)", () => {
  const result = runAssistantTool(catalog, "search_catalog", "{\"query\":\"dandruff\",\"categoryId\":\"1\",\"limit\":\"5\"}");
  assert.equal(result.ok, true);
  assert.equal(result.ok && (result.data as unknown[]).length, 1);
});

test("an unknown tool, broken JSON or invalid arguments come back as errors the model can read, not exceptions", () => {
  assert.deepEqual(runAssistantTool(catalog, "delete_order", "{}"), {
    ok: false,
    error: "Unknown tool: delete_order. The only tools are list_categories, search_catalog, get_item and answer."
  });

  const broken = runAssistantTool(catalog, "search_catalog", "{\"query\":");
  assert.equal(broken.ok, false);
  assert.match(!broken.ok ? broken.error : "", /not valid JSON/);

  for (const args of [
    "{\"query\":\"x\",\"kind\":\"customer\"}",
    "{\"query\":42}",
    "{\"query\":\"x\",\"limit\":0}",
    "{\"query\":\"x\",\"categoryId\":\"abc\"}",
    "{\"type\":\"order\",\"slug\":\"x\"}",
    "[]"
  ]) {
    const tool = args.includes("type") ? "get_item" : "search_catalog";
    const result = runAssistantTool(catalog, tool, args);
    assert.equal(result.ok, false, args);
    assert.match(!result.ok ? result.error : "", /Invalid arguments/, args);
  }
});

test("a query over 200 characters is rejected instead of being searched", () => {
  const result = runAssistantTool(catalog, "search_catalog", JSON.stringify({ query: `dandruff ${"x".repeat(5000)}` }));
  assert.equal(result.ok, false);
  assert.match(!result.ok ? result.error : "", /Invalid arguments/);
});

test("search_catalog takes onSale as a boolean, also when a model quotes it", () => {
  const search = assistantToolDefinitions.find((tool) => tool.function.name === "search_catalog")!;
  const properties = (search.function.parameters as { properties: Record<string, { type?: string }> }).properties;
  assert.equal(properties.onSale?.type, "boolean");

  for (const raw of ["{\"query\":\"\",\"onSale\":true}", "{\"query\":\"\",\"onSale\":\"true\"}"]) {
    const result = runAssistantTool(catalog, "search_catalog", raw);
    assert.equal(result.ok, true, raw);
    assert.deepEqual(result.ok && result.data, [], raw);
  }
  const notOnSale = runAssistantTool(catalog, "search_catalog", "{\"query\":\"dandruff\",\"onSale\":\"false\"}");
  assert.equal(notOnSale.ok && (notOnSale.data as unknown[]).length, 1);
});

test("get_cart is a separate read-only tool with no arguments, only offered to signed-in customers", () => {
  assert.equal(cartToolDefinition.function.name, "get_cart");
  assert.ok(cartToolDefinition.function.description.length > 20);
  assert.deepEqual(Object.keys((cartToolDefinition.function.parameters as { properties: object }).properties), []);
  assert.equal(assistantToolDefinitions.some((tool) => tool.function.name === "get_cart"), false);
});

test("get_cart reads the signed-in customer's bag against the live catalog", () => {
  const result = runAssistantTool(catalog, "get_cart", "{}", { cart: [{ type: "product", productId: 7, variantId: 11, qty: 2 }] });
  assert.ok(result.ok);
  assert.deepEqual(result.data, {
    lines: [{ type: "product", slug: "shampoo-anti-dandruff", name: { ar: "شامبو ضد القشرة", en: "Anti-Dandruff Shampoo" }, size: "250ml", qty: 2, price: 200, lineTotal: 400, inStock: true }],
    itemCount: 2,
    total: 400
  });
});

test("get_cart without a signed-in customer is an error the model can read", () => {
  assert.deepEqual(runAssistantTool(catalog, "get_cart", "{}"), { ok: false, error: "The customer is not signed in, so their bag can't be read." });
});
