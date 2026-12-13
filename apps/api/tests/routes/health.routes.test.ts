import assert from "node:assert/strict";
import test from "node:test";
import { mysqlPool } from "@capella/database/src/db";
import { app } from "../../src/app.js";
import { withTestServer } from "../helpers/request.js";

test("health becomes unavailable when the database cannot answer", async (t) => {
  t.mock.method(mysqlPool, "query", async () => { throw new Error("Database unavailable"); });
  await withTestServer(app, async (request) => {
    const response = await request("/health");
    assert.equal(response.status, 503);
    assert.deepEqual(response.json, { ok: false });
  });
});

test("health checks the database before reporting readiness", async (t) => {
  const query = t.mock.method(mysqlPool, "query", async () => [[], []]);
  await withTestServer(app, async (request) => {
    const response = await request("/health");
    assert.equal(response.status, 200);
    assert.deepEqual(response.json, { ok: true });

    // A bounded probe: the SQL itself is an implementation detail, but it must be a real statement and must time out.
    const probe = query.mock.calls[0]?.arguments[0] as { sql?: unknown; timeout?: unknown } | undefined;
    assert.equal(typeof probe?.sql, "string");
    assert.ok((probe?.sql as string).trim().length > 0);
    assert.equal(probe?.timeout, 3000);
  });
});
