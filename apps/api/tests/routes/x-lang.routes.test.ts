import assert from "node:assert/strict";
import test from "node:test";

import { app } from "../../src/app.js";
import { withTestServer } from "../helpers/request.js";

// The categories and products payloads are bilingual by contract: they carry both locales whatever x-lang says.
// These checks pin that contract, so an endpoint that starts returning only the requested language fails them.
test("the categories payload carries both locales for every x-lang", async () => {
  await withTestServer(app, async (request) => {
    const english = await request("/api/v1/categories", { headers: { "x-lang": "en" } });
    const arabic = await request("/api/v1/categories", { headers: { "x-lang": "ar" } });
    const fallback = await request("/api/v1/categories");

    for (const response of [english, arabic, fallback]) {
      assert.equal(response.status, 200);
      const category = response.json.items[0];
      assert.ok(category.name?.en, "English name should be present");
      assert.ok(category.name?.ar, "Arabic name should be present");
    }

    assert.deepEqual(english.json.items[0].name, arabic.json.items[0].name);
    assert.deepEqual(fallback.json.items[0].name, english.json.items[0].name);
  });
});

test("the products payload carries both locales for every x-lang", async () => {
  await withTestServer(app, async (request) => {
    const english = await request("/api/v1/products", { headers: { "x-lang": "en" } });
    const arabic = await request("/api/v1/products", { headers: { "x-lang": "ar" } });

    assert.equal(english.status, 200);
    assert.equal(arabic.status, 200);

    for (const response of [english, arabic]) {
      const product = response.json.items[0];
      assert.ok(product.name?.en, "English product name should be present");
      assert.ok(product.name?.ar, "Arabic product name should be present");
    }

    assert.deepEqual(english.json.items[0].name, arabic.json.items[0].name);
    assert.deepEqual(english.json.items[0].description, arabic.json.items[0].description);
  });
});
