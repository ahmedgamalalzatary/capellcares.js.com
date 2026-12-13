import assert from "node:assert/strict";
import test from "node:test";
import { createConcurrencyLimit } from "../../src/services/concurrency-limit.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("runs at most the allowed number of tasks at once, in arrival order", async () => {
  const limit = createConcurrencyLimit(1);
  let running = 0;
  let peak = 0;
  const order: number[] = [];
  const task = (id: number) => limit(async () => {
    running++;
    peak = Math.max(peak, running);
    await tick();
    order.push(id);
    running--;
    return id * 10;
  });

  const results = await Promise.all([task(1), task(2), task(3)]);

  assert.deepEqual(results, [10, 20, 30]);
  assert.deepEqual(order, [1, 2, 3]);
  assert.equal(peak, 1);
});

test("frees the slot when a task fails, so later tasks still run", async () => {
  const limit = createConcurrencyLimit(1);
  const failing = limit(async () => {
    throw new Error("boom");
  });
  const next = limit(async () => "ran");

  await assert.rejects(failing, /boom/);
  assert.equal(await next, "ran");
});

test("lets two tasks overlap when the limit is two", async () => {
  const limit = createConcurrencyLimit(2);
  let running = 0;
  let peak = 0;
  await Promise.all([1, 2, 3, 4].map(() => limit(async () => {
    running++;
    peak = Math.max(peak, running);
    await tick();
    running--;
  })));
  assert.equal(peak, 2);
});
