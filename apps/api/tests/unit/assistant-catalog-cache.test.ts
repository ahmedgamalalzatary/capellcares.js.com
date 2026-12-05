import assert from "node:assert/strict";
import test from "node:test";

import { createCatalogCache } from "../../src/modules/ai-assistant/assistant-catalog.cache.js";

function countingLoad<T>(values: T[]) {
  const loads = { count: 0 };
  const load = async () => {
    const value = values[Math.min(loads.count, values.length - 1)]!;
    loads.count += 1;
    return value;
  };
  return { loads, load };
}

test("the catalog is loaded once and reused while it is fresh", async () => {
  let clock = 0;
  const { loads, load } = countingLoad(["first", "second"]);
  const cache = createCatalogCache({ load, ttlMs: 60_000, now: () => clock });

  assert.equal(await cache.get(), "first");
  clock = 59_000;
  assert.equal(await cache.get(), "first");
  assert.equal(loads.count, 1);
});

test("an old catalog is loaded again", async () => {
  let clock = 0;
  const { loads, load } = countingLoad(["first", "second"]);
  const cache = createCatalogCache({ load, ttlMs: 60_000, now: () => clock });

  await cache.get();
  clock = 60_001;
  assert.equal(await cache.get(), "second");
  assert.equal(loads.count, 2);
});

test("clearing the cache makes the next question load the catalog again", async () => {
  const { loads, load } = countingLoad(["first", "second"]);
  const cache = createCatalogCache({ load, ttlMs: 60_000, now: () => 0 });

  await cache.get();
  cache.clear();
  assert.equal(await cache.get(), "second");
  assert.equal(loads.count, 2);
});

test("questions arriving together share one load", async () => {
  const { loads, load } = countingLoad(["first"]);
  const cache = createCatalogCache({ load, ttlMs: 60_000, now: () => 0 });

  const results = await Promise.all([cache.get(), cache.get(), cache.get()]);

  assert.deepEqual(results, ["first", "first", "first"]);
  assert.equal(loads.count, 1);
});

test("a failed load is not kept, so the next question tries again", async () => {
  let fail = true;
  const cache = createCatalogCache({
    load: async () => {
      if (fail) throw new Error("db down");
      return "loaded";
    },
    ttlMs: 60_000,
    now: () => 0
  });

  await assert.rejects(cache.get(), /db down/);
  fail = false;
  assert.equal(await cache.get(), "loaded");
});

test("a load that was running when the cache was cleared is not kept", async () => {
  let release: (value: string) => void = () => {};
  let calls = 0;
  const cache = createCatalogCache({
    load: () => {
      calls += 1;
      return calls === 1 ? new Promise<string>((resolve) => { release = resolve; }) : Promise.resolve("fresh");
    },
    ttlMs: 60_000,
    now: () => 0
  });

  const first = cache.get();
  cache.clear();
  release("stale");

  assert.equal(await first, "stale");
  assert.equal(await cache.get(), "fresh");
});
