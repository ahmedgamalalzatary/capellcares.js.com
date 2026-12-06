import { z } from "zod";
import type { StoredCartLine } from "@capella/database/drizzle/schema";
import type { AiToolDefinition } from "./ai-provider.js";
import { describeCart } from "./assistant-cart.js";
import type { AssistantCatalog } from "./assistant-catalog.types.js";
import { getCatalogItem, listCatalogCategories, searchCatalog } from "./assistant-search.js";

/** The model only asks; these run here, read-only, over the buyable catalog. Nothing changes carts, orders or customers. */
export const assistantToolDefinitions: AiToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "list_categories",
      description: "List the shop's categories as a tree (id, parentId, Arabic and English name). Use it to map a customer's need, such as hair fall or dry skin, to a category id for search_catalog.",
      parameters: { type: "object", properties: {}, additionalProperties: false }
    }
  },
  {
    type: "function",
    function: {
      name: "search_catalog",
      description: "Search the products, offers and collections the shop sells right now, by words in their names, keywords, categories, descriptions and ingredients. Product data is mixed Arabic and English, so try words in both languages. Returns short rows with type, slug, name, category, price (EGP), originalPrice (the price before the discount, only when on sale) and stock.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Words to look for, for example \"dandruff shampoo\" or \"قشرة\". May be empty when categoryId is given." },
          kind: { type: "string", enum: ["product", "offer", "collection", "any"], description: "Which type of item to return. Defaults to any." },
          categoryId: { type: "integer", description: "Only items in this category or below it (ids from list_categories)." },
          onSale: { type: "boolean", description: "Only items on sale. Use it, even with an empty query, when the customer asks for deals or discounts." },
          limit: { type: "integer", minimum: 1, maximum: 20, description: "Most rows to return. Defaults to 8." }
        },
        required: ["query"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_item",
      description: "Get everything about one item. A product: description, ingredients, howToUse, precautions, every size with its price and stock, saving while on sale, isNew, isBestseller, and includedIn (the offers and collections that contain it). An offer or collection: description, price, saving against its items bought separately, and items (each product inside it with its slug, size, quantity, own price, description, ingredients, howToUse and precautions). Use a type and slug returned by search_catalog.",
      parameters: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["product", "offer", "collection"] },
          slug: { type: "string" }
        },
        required: ["type", "slug"],
        additionalProperties: false
      }
    }
  }
];

/** Offered only when a signed-in customer is asking: their saved bag, read-only. */
export const cartToolDefinition: AiToolDefinition = {
  type: "function",
  function: {
    name: "get_cart",
    description: "Read the customer's shopping bag: each line's type, slug, name, size, quantity, price now, lineTotal and whether the stock covers it (lines the shop no longer sells are marked unavailable), plus itemCount and total in EGP before shipping and promo codes. Read-only: you cannot change the bag.",
    parameters: { type: "object", properties: {}, additionalProperties: false }
  }
};

const searchArgs = z.object({
  query: z.string().max(200),
  kind: z.enum(["product", "offer", "collection", "any"]).optional(),
  // Coerced: some models quote numbers ("categoryId": "26").
  categoryId: z.coerce.number().int().positive().optional(),
  // Not z.coerce: Boolean("false") is true.
  onSale: z.union([z.boolean(), z.enum(["true", "false"]).transform((value) => value === "true")]).optional(),
  limit: z.coerce.number().int().min(1).optional()
});

const getItemArgs = z.object({
  type: z.enum(["product", "offer", "collection"]),
  slug: z.string().trim().min(1).max(191)
});

const listCategoriesArgs = z.object({});
const getCartArgs = z.object({});

/** What a tool may read besides the catalog: the signed-in customer's saved bag (undefined for a guest). */
export type AssistantToolContext = { cart?: StoredCartLine[] };

export type AssistantToolResult = { ok: true; data: unknown } | { ok: false; error: string };

function parseArguments<S extends z.ZodTypeAny>(schema: S, rawArguments: string): { ok: true; value: z.output<S> } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = rawArguments.trim() === "" ? {} : JSON.parse(rawArguments);
  } catch {
    return { ok: false, error: "Arguments are not valid JSON." };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "arguments"}: ${issue.message}`).join("; ");
    return { ok: false, error: `Invalid arguments: ${issues}` };
  }
  return { ok: true, value: parsed.data };
}

/** Runs one tool call from the model. Every failure comes back as an error result the model can read and correct, never as an exception that would end the chat. */
export function runAssistantTool(catalog: AssistantCatalog, name: string, rawArguments: string, context: AssistantToolContext = {}): AssistantToolResult {
  switch (name) {
    case "get_cart": {
      if (!context.cart) return { ok: false, error: "The customer is not signed in, so their bag can't be read." };
      const args = parseArguments(getCartArgs, rawArguments);
      return args.ok ? { ok: true, data: describeCart(catalog, context.cart) } : args;
    }
    case "list_categories": {
      const args = parseArguments(listCategoriesArgs, rawArguments);
      return args.ok ? { ok: true, data: listCatalogCategories(catalog) } : args;
    }
    case "search_catalog": {
      const args = parseArguments(searchArgs, rawArguments);
      return args.ok ? { ok: true, data: searchCatalog(catalog, args.value) } : args;
    }
    case "get_item": {
      const args = parseArguments(getItemArgs, rawArguments);
      if (!args.ok) return args;
      const item = getCatalogItem(catalog, args.value);
      return item
        ? { ok: true, data: item }
        : { ok: false, error: "Item not found. Only use slugs returned by search_catalog." };
    }
    default:
      // Some models invent tools (MiMo called a "search" it was never offered); naming the real ones lets it correct itself.
      return { ok: false, error: `Unknown tool: ${name}. The only tools are list_categories, search_catalog, get_item and answer.` };
  }
}
