import assert from "node:assert/strict";
import test from "node:test";
import type { Response } from "express";
import { mysqlPool } from "@capella/database/src/db";
import { requireErpPermission } from "../../src/middlewares/erp-permissions.middleware.js";
import type { ErpAuthenticatedRequest } from "../../src/middlewares/admin-auth.middleware.js";

test("a staff permission lookup that fails forwards the error instead of rejecting unhandled", async t => {
  const failure = new Error("test permission lookup failure");
  t.mock.method(mysqlPool, "query", async () => { throw failure; });
  t.mock.method(mysqlPool, "execute", async () => { throw failure; });
  const req = { adminUser: { id: 1, role: "staff", email: "staff@capella.test" } } as ErpAuthenticatedRequest;

  const nextCalls: unknown[] = [];
  await new Promise<void>((resolve) => {
    requireErpPermission("advices.read")(req, {} as Response, (error?: unknown) => {
      nextCalls.push(error);
      resolve();
    });
  });

  assert.equal(nextCalls.length, 1, "the middleware must settle exactly once");
  const forwarded = nextCalls[0] as (Error & { cause?: unknown }) | undefined;
  assert.ok(forwarded instanceof Error, "access must not be granted when the lookup fails");
  assert.ok(
    forwarded === failure || forwarded.cause === failure,
    "the injected lookup failure, or the provider error wrapping it, must be forwarded"
  );
});
