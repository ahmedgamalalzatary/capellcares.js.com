import test from "node:test";
import assert from "node:assert/strict";
import { orderedStock, retryStockTransaction } from "../../src/modules/checkout/stock-transaction.js";

test("bundles and products share a numeric lock order without changing cart order", () => {
  const cart = [{ variantId: 12, qty: 1 }, { variantId: 2, qty: 3 }, { variantId: 12, qty: 4 }];
  assert.deepEqual(orderedStock(cart), [{ variantId: 2, qty: 3 }, { variantId: 12, qty: 5 }]);
  assert.equal(cart[0].variantId, 12);
});

test("only a rolled back transaction can be retried", async () => {
  let attempts = 0;
  assert.equal(await retryStockTransaction(async () => {
    if (++attempts === 1) throw { code: "ER_LOCK_DEADLOCK" };
    return 42;
  }), 42);
  await assert.rejects(retryStockTransaction(async () => {
    attempts++;
    throw new Error("connection lost");
  }), /connection lost/);
  assert.equal(attempts, 3);
});
